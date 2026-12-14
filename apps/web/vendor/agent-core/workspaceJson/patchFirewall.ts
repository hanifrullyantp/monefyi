import { containsUnredactedSecret, sanitizeUntrustedAuditText } from '../backup/redaction.ts';
import {
  classifyWorkspaceAddress,
  hasMinimumWorkspaceRole,
  type WritableTargetDomain,
} from './addressResolver.ts';
import type { WorkspaceJsonTwinV1 } from './schema.ts';

export type WorkspacePatchOpKind =
  | 'append_item'
  | 'update_fields'
  | 'soft_remove_item'
  | 'navigate';

export interface WorkspacePatchOpInput {
  op: string;
  path: string;
  value?: unknown;
  reason?: string;
}

export interface WorkspacePatchEnvelopeInput {
  baseRev: string;
  idempotencyKey: string;
  ops: WorkspacePatchOpInput[];
  summary?: string;
}

export type PatchRejectionCode =
  | 'READ_ONLY_MODE_ACTIVE'
  | 'INVALID_ENVELOPE'
  | 'BATCH_LIMIT_EXCEEDED'
  | 'STALE_REVISION_CONFLICT'
  | 'FULL_OVERWRITE_FORBIDDEN'
  | 'READ_ONLY_ADDRESS'
  | 'UNKNOWN_PATH'
  | 'UNSUPPORTED_OPERATION'
  | 'FORBIDDEN_ROLE'
  | 'TARGET_NOT_FOUND'
  | 'SCHEMA_UNKNOWN_FIELD'
  | 'SCHEMA_VALIDATION_FAILED'
  | 'SECRET_DETECTED_IN_PAYLOAD'
  | 'UNSAFE_CONTENT_DETECTED';

export interface ValidatedWorkspacePatchOp {
  index: number;
  op: WorkspacePatchOpKind;
  path: string;
  domain: WritableTargetDomain;
  entityIds: {
    projectId?: string;
    workItemId?: string;
    rapItemId?: string;
    estimationId?: string;
    estimationItemId?: string;
    pricelistItemId?: string;
    todoId?: string;
  };
  sanitizedValue: Record<string, unknown> | null;
  beforeValue: unknown;
  afterValue: unknown;
  humanDiffSummary: string;
  requiresApproval: boolean;
  isMoneyAction: boolean;
  isNeverAutonomous: boolean;
}

export interface PatchFirewallValidationResult {
  ok: boolean;
  baseRev: string;
  idempotencyKey: string;
  validatedOps: ValidatedWorkspacePatchOp[];
  requiresApproval: boolean;
  isMoneyAction: boolean;
  errorCode?: PatchRejectionCode;
  errorMessage?: string;
  failedOpIndex?: number;
}

const MAX_OPS_PER_ENVELOPE = 25;
const MAX_RUPIAH = 100_000_000_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DANGEROUS_CONTENT_RE =
  /<\s*script\b|javascript\s*:|drop\s+table\b|truncate\s+table\b|ignore\s+(?:all\s+)?previous\s+instructions?/i;

const BANNED_OVERWRITE_OPS = new Set([
  'replace',
  'replace_all',
  'overwrite',
  'set_document',
  'hard_delete',
  'delete_all',
  'truncate',
]);

const VALID_ESTIMATION_CATEGORIES = new Set([
  'material',
  'upah',
  'borongan',
  'alat',
  'subkon',
  'pekerjaan',
  'lainnya',
]);

const VALID_REALIZATION_CATEGORIES = new Set([
  'material',
  'upah',
  'alat',
  'bbm',
  'konsumsi',
  'operasional',
  'subkon',
  'lainnya',
]);

const VALID_PROJECT_STATUSES = new Set([
  'active',
  'completed',
  'paused',
  'planning',
]);

const VALID_WORK_ITEM_STATUSES = new Set([
  'pending',
  'in_progress',
  'done',
  'completed',
  'blocked',
]);

const VALID_TODO_STATUSES = new Set(['pending', 'in_progress', 'done', 'cancelled']);
const VALID_TODO_PRIORITIES = new Set(['low', 'medium', 'high']);

const VALID_RAP_TYPES = new Set(['material', 'labor', 'equipment', 'subcon', 'other']);
const VALID_INCOME_CATEGORIES = new Set(['dp', 'termin', 'pelunasan', 'retensi', 'other']);
const VALID_PRICELIST_CATEGORIES = new Set(['material', 'upah', 'alat', 'jasa', 'borongan', 'other']);
const VALID_PAYABLE_CATEGORIES = new Set(['dagang', 'pajak', 'lain']);

function normalizeRapType(raw: string): 'material' | 'labor' | 'equipment' | 'subcon' | 'other' {
  const s = String(raw || 'material').trim().toLowerCase();
  if (s === 'upah' || s === 'tenaga' || s === 'jasa' || s === 'tukang') return 'labor';
  if (s === 'alat' || s === 'sewa') return 'equipment';
  if (s === 'subkon' || s === 'borongan') return 'subcon';
  if (s === 'lainnya') return 'other';
  if (VALID_RAP_TYPES.has(s)) return s as 'material' | 'labor' | 'equipment' | 'subcon' | 'other';
  return 'material';
}

function sanitizeRapItemPayload(raw: unknown):
  | {
      ok: true;
      item: {
        name: string;
        type: 'material' | 'labor' | 'equipment' | 'subcon' | 'other';
        qty: number;
        unit: string;
        unit_price_rp: number;
        subtotal_rp: number;
        supplier: string | null;
        notes: string | null;
      };
    }
  | { ok: false; code: PatchRejectionCode; message: string } {
  if (!checkPlainObject(raw)) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Item RAP harus berupa objek JSON.',
    };
  }
  const allowed = new Set([
    'name',
    'type',
    'category',
    'qty',
    'unit',
    'unit_price_rp',
    'subtotal_rp',
    'supplier',
    'notes',
  ]);
  const kc = assertAllowedKeys(raw, allowed);
  if (!kc.ok) return kc;

  const name = sanitizeUntrustedAuditText(String(raw.name ?? ''), 140);
  if (!name || name.length < 2) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Nama item RAP wajib diisi minimal 2 karakter.',
    };
  }

  const qty = raw.qty !== undefined ? Number(raw.qty) : 1;
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1_000_000) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Qty item RAP harus berupa angka positif (> 0).',
    };
  }

  const unit = sanitizeUntrustedAuditText(String(raw.unit ?? 'ls'), 20) || 'ls';
  const rapType = normalizeRapType(String(raw.type ?? raw.category ?? 'material'));

  const hasUnitPrice = raw.unit_price_rp !== undefined;
  const hasSubtotal = raw.subtotal_rp !== undefined;
  if (!hasUnitPrice && !hasSubtotal) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Item RAP wajib menyertakan unit_price_rp atau subtotal_rp.',
    };
  }

  let unitPrice = 0;
  let subtotal = 0;
  if (hasUnitPrice) {
    const u = Number(raw.unit_price_rp);
    if (!Number.isFinite(u) || u < 0 || u > MAX_RUPIAH) {
      return {
        ok: false,
        code: 'SCHEMA_VALIDATION_FAILED',
        message: 'unit_price_rp RAP harus berupa angka rupiah valid (>= 0).',
      };
    }
    unitPrice = Math.round(u);
    subtotal = Math.round(qty * unitPrice);
  } else {
    const t = Number(raw.subtotal_rp);
    if (!Number.isFinite(t) || t < 0 || t > MAX_RUPIAH) {
      return {
        ok: false,
        code: 'SCHEMA_VALIDATION_FAILED',
        message: 'subtotal_rp RAP harus berupa angka rupiah valid (>= 0).',
      };
    }
    subtotal = Math.round(t);
    unitPrice = Math.round(subtotal / qty);
    if (qty !== 1) {
      subtotal = Math.round(qty * unitPrice);
    }
  }

  const supplier = raw.supplier
    ? sanitizeUntrustedAuditText(String(raw.supplier), 100) || null
    : null;
  const notes = raw.notes ? sanitizeUntrustedAuditText(String(raw.notes), 180) || null : null;

  return {
    ok: true,
    item: {
      name,
      type: rapType,
      qty,
      unit,
      unit_price_rp: unitPrice,
      subtotal_rp: subtotal,
      supplier,
      notes,
    },
  };
}

const COMPUTED_READ_ONLY_FIELD_NAMES = new Set([
  'id',
  'org_id',
  'tenant_id',
  'code',
  'rev',
  'total_selling_rp',
  'total_selling_price',
  'total_hpp_rp',
  'total_hpp',
  'item_count',
  'spent_rp',
  'spent_amount',
  'received_rp',
  'total_received',
  'remaining_budget_rp',
  'budget_planned_rp',
  'total_budget_planned',
  'net_cash_rp',
  'cash_balances',
]);

function fmtRp(n: number): string {
  const r = Math.round(Number(n) || 0);
  return r < 0 ? `-Rp ${Math.abs(r).toLocaleString('id-ID')}` : `Rp ${r.toLocaleString('id-ID')}`;
}

function checkPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function scanObjectForSafety(value: unknown): {
  ok: boolean;
  code?: 'SECRET_DETECTED_IN_PAYLOAD' | 'UNSAFE_CONTENT_DETECTED';
  detail?: string;
} {
  if (typeof value === 'string') {
    if (containsUnredactedSecret(value)) {
      return {
        ok: false,
        code: 'SECRET_DETECTED_IN_PAYLOAD',
        detail: 'Payload mengandung token/kunci rahasia yang dilarang ditulis ke data aplikasi.',
      };
    }
    if (DANGEROUS_CONTENT_RE.test(value)) {
      return {
        ok: false,
        code: 'UNSAFE_CONTENT_DETECTED',
        detail: 'Payload mengandung pola skrip atau instruksi berbahaya.',
      };
    }
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const res = scanObjectForSafety(item);
      if (!res.ok) return res;
    }
    return { ok: true };
  }
  if (checkPlainObject(value)) {
    for (const v of Object.values(value)) {
      const res = scanObjectForSafety(v);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): { ok: true } | { ok: false; code: PatchRejectionCode; message: string } {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      if (COMPUTED_READ_ONLY_FIELD_NAMES.has(key)) {
        return {
          ok: false,
          code: 'READ_ONLY_ADDRESS',
          message: `Field "${key}" merupakan nilai sistem/kalkulasi otomatis (READ_ONLY) dan tidak boleh diubah langsung.`,
        };
      }
      return {
        ok: false,
        code: 'SCHEMA_UNKNOWN_FIELD',
        message: `Field "${key}" tidak diizinkan pada alamat ini (skema tertutup .strict()).`,
      };
    }
  }
  return { ok: true };
}

function sanitizeEstimationNewItem(raw: unknown):
  | {
      ok: true;
      item: {
        name: string;
        qty: number;
        unit: string;
        category: string;
        selling_per_unit_rp: number;
        total_selling_rp: number;
        notes: string;
      };
    }
  | { ok: false; code: PatchRejectionCode; message: string } {
  if (!checkPlainObject(raw)) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Item Estimator harus berupa objek JSON.',
    };
  }
  const allowed = new Set([
    'name',
    'qty',
    'unit',
    'category',
    'selling_per_unit_rp',
    'total_selling_rp',
    'notes',
  ]);
  const keyCheck = assertAllowedKeys(raw, allowed);
  if (!keyCheck.ok) return keyCheck;

  const name = sanitizeUntrustedAuditText(String(raw.name ?? ''), 160);
  if (!name || name.length < 2) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Nama item Estimator wajib diisi minimal 2 karakter.',
    };
  }

  const qtyNum = raw.qty !== undefined ? Number(raw.qty) : 1;
  if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > 1_000_000) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Qty item Estimator harus berupa angka positif (> 0).',
    };
  }

  const unit = sanitizeUntrustedAuditText(String(raw.unit ?? 'ls'), 20) || 'ls';
  const rawCat = sanitizeUntrustedAuditText(String(raw.category ?? 'material'), 32).toLowerCase() || 'material';
  const category = VALID_ESTIMATION_CATEGORIES.has(rawCat) ? rawCat : 'material';

  const hasUnitSelling = raw.selling_per_unit_rp !== undefined;
  const hasTotalSelling = raw.total_selling_rp !== undefined;
  if (!hasUnitSelling && !hasTotalSelling) {
    return {
      ok: false,
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Item Estimator wajib menyertakan selling_per_unit_rp atau total_selling_rp.',
    };
  }

  let sellingUnit = 0;
  let totalSelling = 0;
  if (hasUnitSelling) {
    const u = Number(raw.selling_per_unit_rp);
    if (!Number.isFinite(u) || u < 0 || u > MAX_RUPIAH || !Number.isInteger(Math.round(u))) {
      return {
        ok: false,
        code: 'SCHEMA_VALIDATION_FAILED',
        message: 'selling_per_unit_rp harus berupa angka rupiah valid (>= 0).',
      };
    }
    sellingUnit = Math.round(u);
    totalSelling = Math.round(qtyNum * sellingUnit);
  } else {
    const t = Number(raw.total_selling_rp);
    if (!Number.isFinite(t) || t < 0 || t > MAX_RUPIAH) {
      return {
        ok: false,
        code: 'SCHEMA_VALIDATION_FAILED',
        message: 'total_selling_rp harus berupa angka rupiah valid (>= 0).',
      };
    }
    totalSelling = Math.round(t);
    sellingUnit = Math.round(totalSelling / qtyNum);
    if (qtyNum !== 1) {
      totalSelling = Math.round(qtyNum * sellingUnit);
    }
  }

  const notes = sanitizeUntrustedAuditText(String(raw.notes ?? ''), 220);

  return {
    ok: true,
    item: {
      name,
      qty: qtyNum,
      unit,
      category,
      selling_per_unit_rp: sellingUnit,
      total_selling_rp: totalSelling,
      notes,
    },
  };
}

/**
 * Menjalankan 8 Gerbang Aturan Tulis Ketat Anti-Rusak pada WorkspacePatchEnvelopeInput.
 */
export function validateWorkspacePatchEnvelope(
  twin: WorkspaceJsonTwinV1,
  envelope: WorkspacePatchEnvelopeInput,
  options?: {
    readOnlyAiMode?: boolean;
    todayIsoDate?: string;
  },
): PatchFirewallValidationResult {
  const baseRev = String(envelope?.baseRev ?? '').trim();
  const idempotencyKey = String(envelope?.idempotencyKey ?? '').trim();

  // Gerbang 2: Struktur Envelope & Batas Operasi
  if (!baseRev || !idempotencyKey || !Array.isArray(envelope?.ops) || envelope.ops.length === 0) {
    return {
      ok: false,
      baseRev,
      idempotencyKey,
      validatedOps: [],
      requiresApproval: true,
      isMoneyAction: false,
      errorCode: 'INVALID_ENVELOPE',
      errorMessage: 'Envelope patch wajib memiliki baseRev, idempotencyKey, dan minimal 1 operasi.',
    };
  }

  if (envelope.ops.length > MAX_OPS_PER_ENVELOPE) {
    return {
      ok: false,
      baseRev,
      idempotencyKey,
      validatedOps: [],
      requiresApproval: true,
      isMoneyAction: false,
      errorCode: 'BATCH_LIMIT_EXCEEDED',
      errorMessage: `Jumlah operasi (${envelope.ops.length}) melebihi batas aman maksimal ${MAX_OPS_PER_ENVELOPE} operasi per giliran.`,
    };
  }

  // Gerbang 1: Mode Baca-Saja ("AI hanya menjawab, jangan mengubah data")
  const hasMutatingOp = envelope.ops.some((o) => String(o?.op ?? '').trim() !== 'navigate');
  if (options?.readOnlyAiMode && hasMutatingOp) {
    return {
      ok: false,
      baseRev,
      idempotencyKey,
      validatedOps: [],
      requiresApproval: true,
      isMoneyAction: false,
      errorCode: 'READ_ONLY_MODE_ACTIVE',
      errorMessage:
        'Mode "AI hanya menjawab, jangan mengubah data" sedang aktif. Semua penulisan ke Workspace JSON diblokir.',
    };
  }

  // Gerbang 3: Optimistic Concurrency Control (baseRev wajib cocok dengan rev terkini)
  if (hasMutatingOp && baseRev !== twin.meta.rev) {
    return {
      ok: false,
      baseRev,
      idempotencyKey,
      validatedOps: [],
      requiresApproval: true,
      isMoneyAction: false,
      errorCode: 'STALE_REVISION_CONFLICT',
      errorMessage: `Data aplikasi telah berubah (revisi saat ini ${twin.meta.rev}, sedangkan usulan memakai ${baseRev}). Menolak penulisan agar tidak menimpa perubahan terbaru.`,
    };
  }

  const todayIso = options?.todayIsoDate || twin.meta.generatedAt.slice(0, 10) || '2026-12-14';
  const validatedOps: ValidatedWorkspacePatchOp[] = [];
  let anyRequiresApproval = false;
  let anyMoneyAction = false;

  for (let i = 0; i < envelope.ops.length; i += 1) {
    const rawOp = envelope.ops[i];
    const opName = String(rawOp?.op ?? '').trim();
    const rawPath = String(rawOp?.path ?? '').trim();

    const fail = (code: PatchRejectionCode, message: string): PatchFirewallValidationResult => ({
      ok: false,
      baseRev,
      idempotencyKey,
      validatedOps: [],
      requiresApproval: true,
      isMoneyAction: anyMoneyAction,
      errorCode: code,
      errorMessage: `[Operasi #${i + 1} ${rawPath || '/'}] ${message}`,
      failedOpIndex: i,
    });

    // Gerbang 4a: Tolak operasi full-overwrite / hard-delete
    if (BANNED_OVERWRITE_OPS.has(opName)) {
      return fail(
        'FULL_OVERWRITE_FORBIDDEN',
        `Operasi "${opName}" dilarang demi mencegah kerusakan/kehilangan data. Gunakan append_item, update_fields, atau soft_remove_item.`,
      );
    }

    if (
      opName !== 'append_item' &&
      opName !== 'update_fields' &&
      opName !== 'soft_remove_item' &&
      opName !== 'navigate'
    ) {
      return fail('UNSUPPORTED_OPERATION', `Operasi "${opName}" tidak dikenali oleh firewall.`);
    }

    // Pemindaian rahasia & konten berbahaya
    const safety = scanObjectForSafety(rawOp.value);
    if (!safety.ok && safety.code) {
      return fail(safety.code, safety.detail || 'Payload tidak aman.');
    }

    // Gerbang 4b: Klasifikasi alamat JSON Pointer
    const classified = classifyWorkspaceAddress(rawPath);
    if (classified.access === 'UNKNOWN') {
      return fail('UNKNOWN_PATH', `Alamat "${rawPath}" tidak terdaftar dalam katalog Workspace JSON.`);
    }
    if (classified.access === 'READ_ONLY' || !classified.domain) {
      return fail(
        'READ_ONLY_ADDRESS',
        classified.readOnlyReason || `Alamat "${classified.normalizedPath}" dikunci READ_ONLY.`,
      );
    }

    if (!classified.allowedOps.includes(opName)) {
      return fail(
        'UNSUPPORTED_OPERATION',
        `Operasi "${opName}" tidak diizinkan pada alamat "${classified.normalizedPath}" (hanya: ${classified.allowedOps.join(', ')}).`,
      );
    }

    // Gerbang 5: Izin peran minimum
    if (!hasMinimumWorkspaceRole(twin.meta.viewerRole, classified.minRole)) {
      return fail(
        'FORBIDDEN_ROLE',
        `Peran "${twin.meta.viewerRole}" tidak diizinkan mengubah "${classified.normalizedPath}" (minimal peran "${classified.minRole}").`,
      );
    }

    // Gerbang 6, 7 & 8: Validasi skema tertutup (.strict()), eksistensi target, & kalkulasi diff deterministik
    const domain = classified.domain;

    if (domain === 'ui_navigation') {
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Navigasi wajib menyertakan objek { url, label? }.');
      }
      const kc = assertAllowedKeys(rawOp.value, new Set(['url', 'label']));
      if (!kc.ok) return fail(kc.code, kc.message);
      const url = String(rawOp.value.url ?? '').trim();
      if (!url.startsWith('/app') || /\s|^\/\/|javascript:/i.test(url)) {
        return fail(
          'SCHEMA_VALIDATION_FAILED',
          'URL navigasi harus merupakan rute internal aplikasi yang diawali "/app".',
        );
      }
      const label = sanitizeUntrustedAuditText(String(rawOp.value.label ?? url), 90) || url;
      validatedOps.push({
        index: i,
        op: 'navigate',
        path: classified.normalizedPath,
        domain,
        entityIds: {},
        sanitizedValue: { url, label },
        beforeValue: twin.meta.activeScreen.route,
        afterValue: url,
        humanDiffSummary: `Navigasi layar: ${twin.meta.activeScreen.route} → ${url} (${label})`,
        requiresApproval: false,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'estimation_items_append') {
      const estId = classified.entityIds.estimationId!;
      const targetEst = twin.estimations[estId];
      if (!targetEst) {
        return fail('TARGET_NOT_FOUND', `Estimator dengan ID "${estId}" tidak ditemukan di organisasi ini.`);
      }
      const parsedItem = sanitizeEstimationNewItem(rawOp.value);
      if (!parsedItem.ok) return fail(parsedItem.code, parsedItem.message);

      const beforeTotal = targetEst.total_selling_rp;
      const afterTotal = beforeTotal + parsedItem.item.total_selling_rp;
      anyRequiresApproval = true;

      validatedOps.push({
        index: i,
        op: 'append_item',
        path: classified.normalizedPath,
        domain,
        entityIds: { estimationId: estId },
        sanitizedValue: parsedItem.item,
        beforeValue: null,
        afterValue: parsedItem.item,
        humanDiffSummary: `Tambah item "${parsedItem.item.name}" (${parsedItem.item.qty} ${parsedItem.item.unit} × ${fmtRp(parsedItem.item.selling_per_unit_rp)} = ${fmtRp(parsedItem.item.total_selling_rp)}) ke Estimator "${targetEst.title}" (Total: ${fmtRp(beforeTotal)} → ${fmtRp(afterTotal)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'estimation_item_mutate') {
      const estId = classified.entityIds.estimationId!;
      const itemId = classified.entityIds.estimationItemId!;
      const targetEst = twin.estimations[estId];
      if (!targetEst) {
        return fail('TARGET_NOT_FOUND', `Estimator "${estId}" tidak ditemukan.`);
      }
      const existingItem = targetEst.items[itemId];
      if (!existingItem) {
        return fail(
          'TARGET_NOT_FOUND',
          `Item "${itemId}" tidak ditemukan di dalam Estimator "${targetEst.title}". Pastikan membaca alamat item dari pohon JSON terlebih dahulu.`,
        );
      }

      anyRequiresApproval = true;

      if (opName === 'soft_remove_item') {
        const beforeTotal = targetEst.total_selling_rp;
        const afterTotal = Math.max(0, beforeTotal - existingItem.total_selling_rp);
        validatedOps.push({
          index: i,
          op: 'soft_remove_item',
          path: classified.normalizedPath,
          domain,
          entityIds: { estimationId: estId, estimationItemId: itemId },
          sanitizedValue: null,
          beforeValue: existingItem,
          afterValue: null,
          humanDiffSummary: `Keluarkan item "${existingItem.name}" (${fmtRp(existingItem.total_selling_rp)}) dari Estimator "${targetEst.title}" (Total: ${fmtRp(beforeTotal)} → ${fmtRp(afterTotal)})`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: true,
        });
        continue;
      }

      // update_fields
      if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'update_fields membutuhkan objek perubahan minimal 1 field.');
      }
      const allowed = new Set([
        'name',
        'qty',
        'unit',
        'category',
        'selling_per_unit_rp',
        'total_selling_rp',
        'notes',
      ]);
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      const mergedRaw: Record<string, unknown> = {
        name: rawOp.value.name !== undefined ? rawOp.value.name : existingItem.name,
        qty: rawOp.value.qty !== undefined ? rawOp.value.qty : existingItem.qty,
        unit: rawOp.value.unit !== undefined ? rawOp.value.unit : existingItem.unit,
        category: rawOp.value.category !== undefined ? rawOp.value.category : existingItem.category,
        notes: rawOp.value.notes !== undefined ? rawOp.value.notes : existingItem.notes,
      };
      if (rawOp.value.selling_per_unit_rp !== undefined) {
        mergedRaw.selling_per_unit_rp = rawOp.value.selling_per_unit_rp;
      } else if (rawOp.value.total_selling_rp !== undefined) {
        mergedRaw.total_selling_rp = rawOp.value.total_selling_rp;
      } else {
        mergedRaw.selling_per_unit_rp = existingItem.selling_per_unit_rp;
      }

      const normalized = sanitizeEstimationNewItem(mergedRaw);
      if (!normalized.ok) return fail(normalized.code, normalized.message);

      const beforeTotal = targetEst.total_selling_rp;
      const afterTotal = Math.max(
        0,
        beforeTotal - existingItem.total_selling_rp + normalized.item.total_selling_rp,
      );

      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: classified.normalizedPath,
        domain,
        entityIds: { estimationId: estId, estimationItemId: itemId },
        sanitizedValue: normalized.item,
        beforeValue: existingItem,
        afterValue: { ...existingItem, ...normalized.item },
        humanDiffSummary: `Perbarui item "${existingItem.name}" di Estimator "${targetEst.title}": ${fmtRp(existingItem.total_selling_rp)} → ${fmtRp(normalized.item.total_selling_rp)} (Total Estimator: ${fmtRp(beforeTotal)} → ${fmtRp(afterTotal)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'estimation_doc_append') {
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Dokumen Estimator baru harus berupa objek JSON.');
      }
      const allowed = new Set([
        'title',
        'owner_name',
        'owner_phone',
        'owner_address',
        'linked_project_id',
        'items',
      ]);
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      const title = sanitizeUntrustedAuditText(String(rawOp.value.title ?? ''), 140);
      if (!title || title.length < 2) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Judul Estimator baru wajib diisi.');
      }

      const linkedProjectId = rawOp.value.linked_project_id
        ? String(rawOp.value.linked_project_id).trim()
        : null;
      if (linkedProjectId && !twin.projects[linkedProjectId]) {
        return fail(
          'TARGET_NOT_FOUND',
          `linked_project_id "${linkedProjectId}" tidak ditemukan di daftar proyek organisasi.`,
        );
      }

      const rawItems = Array.isArray(rawOp.value.items) ? rawOp.value.items : [];
      if (rawItems.length > 100) {
        return fail('BATCH_LIMIT_EXCEEDED', 'Maksimal 100 item dalam satu pembuatan Estimator baru.');
      }
      const cleanItems: Array<Record<string, unknown>> = [];
      let totalRp = 0;
      for (const ri of rawItems) {
        const pi = sanitizeEstimationNewItem(ri);
        if (!pi.ok) return fail(pi.code, pi.message);
        cleanItems.push(pi.item);
        totalRp += pi.item.total_selling_rp;
      }

      const cleanDoc = {
        title,
        owner_name: rawOp.value.owner_name
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_name), 100)
          : null,
        owner_phone: rawOp.value.owner_phone
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_phone), 36)
          : null,
        owner_address: rawOp.value.owner_address
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_address), 180)
          : null,
        linked_project_id: linkedProjectId,
        items: cleanItems,
        total_selling_rp: totalRp,
      };

      anyRequiresApproval = true;
      validatedOps.push({
        index: i,
        op: 'append_item',
        path: '/estimations/-',
        domain,
        entityIds: linkedProjectId ? { projectId: linkedProjectId } : {},
        sanitizedValue: cleanDoc,
        beforeValue: null,
        afterValue: cleanDoc,
        humanDiffSummary: `Buat dokumen Estimator baru "${title}" (${cleanItems.length} item · Total ${fmtRp(totalRp)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'estimation_header_fields') {
      const estId = classified.entityIds.estimationId!;
      const targetEst = twin.estimations[estId];
      if (!targetEst) {
        return fail('TARGET_NOT_FOUND', `Estimator "${estId}" tidak ditemukan.`);
      }
      if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Pembaruan header Estimator wajib menyertakan field yang diubah.');
      }
      const kc = assertAllowedKeys(
        rawOp.value,
        new Set(['title', 'owner_name', 'owner_phone', 'owner_address', 'status']),
      );
      if (!kc.ok) return fail(kc.code, kc.message);

      const sanitized: Record<string, unknown> = {};
      const beforeSnap: Record<string, unknown> = {};
      const diffParts: string[] = [];

      if (rawOp.value.title !== undefined) {
        const t = sanitizeUntrustedAuditText(String(rawOp.value.title ?? ''), 140);
        if (!t || t.length < 2) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Judul Estimator minimal 2 karakter.');
        }
        sanitized.title = t;
        beforeSnap.title = targetEst.title;
        diffParts.push(`judul "${targetEst.title}" → "${t}"`);
      }
      if (rawOp.value.owner_name !== undefined) {
        const on = rawOp.value.owner_name
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_name), 100)
          : null;
        sanitized.owner_name = on;
        beforeSnap.owner_name = targetEst.owner_name;
        diffParts.push(`owner "${targetEst.owner_name ?? '-'}" → "${on ?? '-'}"`);
      }
      if (rawOp.value.owner_phone !== undefined) {
        const opPhone = rawOp.value.owner_phone
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_phone), 36)
          : null;
        sanitized.owner_phone = opPhone;
        beforeSnap.owner_phone = targetEst.owner_phone;
        diffParts.push(`telepon owner diperbarui`);
      }
      if (rawOp.value.owner_address !== undefined) {
        const addr = rawOp.value.owner_address
          ? sanitizeUntrustedAuditText(String(rawOp.value.owner_address), 180)
          : null;
        sanitized.owner_address = addr;
        beforeSnap.owner_address = targetEst.owner_address;
        diffParts.push(`alamat owner diperbarui`);
      }
      if (rawOp.value.status !== undefined) {
        const st = sanitizeUntrustedAuditText(String(rawOp.value.status), 32).toLowerCase();
        sanitized.status = st;
        beforeSnap.status = targetEst.status;
        diffParts.push(`status ${targetEst.status} → ${st}`);
      }

      anyRequiresApproval = true;
      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: `/estimations/${estId}`,
        domain,
        entityIds: { estimationId: estId },
        sanitizedValue: sanitized,
        beforeValue: beforeSnap,
        afterValue: sanitized,
        humanDiffSummary: `Perbarui header Estimator "${targetEst.title}": ${diffParts.join(', ')}`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'project_doc_append') {
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Data pembuatan proyek baru harus berupa objek JSON.');
      }
      const allowed = new Set([
        'name',
        'owner_name',
        'location',
        'initial_budget_rp',
        'planned_start',
        'planned_end',
        'type',
        'status',
        'description',
      ]);
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      const name = sanitizeUntrustedAuditText(String(rawOp.value.name ?? ''), 140);
      if (!name || name.length < 2) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Nama proyek baru wajib diisi minimal 2 karakter.');
      }
      const ownerName = rawOp.value.owner_name
        ? sanitizeUntrustedAuditText(String(rawOp.value.owner_name), 100) || null
        : null;
      const location = rawOp.value.location
        ? sanitizeUntrustedAuditText(String(rawOp.value.location), 140) || null
        : null;
      const initialBudget =
        rawOp.value.initial_budget_rp !== undefined ? Number(rawOp.value.initial_budget_rp) : 0;
      if (!Number.isFinite(initialBudget) || initialBudget < 0 || initialBudget > MAX_RUPIAH) {
        return fail('SCHEMA_VALIDATION_FAILED', 'initial_budget_rp proyek harus angka rupiah >= 0.');
      }
      const plannedStart = rawOp.value.planned_start
        ? String(rawOp.value.planned_start).trim()
        : todayIso;
      const plannedEnd = rawOp.value.planned_end ? String(rawOp.value.planned_end).trim() : null;
      if (!ISO_DATE_RE.test(plannedStart) || (plannedEnd && !ISO_DATE_RE.test(plannedEnd))) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Tanggal proyek wajib berformat YYYY-MM-DD.');
      }
      const stRaw = String(rawOp.value.status ?? 'active').trim().toLowerCase();
      const status = VALID_PROJECT_STATUSES.has(stRaw) ? stRaw : 'active';
      const projType = rawOp.value.type
        ? sanitizeUntrustedAuditText(String(rawOp.value.type), 60) || null
        : null;
      const description = rawOp.value.description
        ? sanitizeUntrustedAuditText(String(rawOp.value.description), 240) || null
        : null;

      const sanitized = {
        name,
        owner_name: ownerName,
        location,
        initial_budget_rp: Math.round(initialBudget),
        planned_start: plannedStart,
        planned_end: plannedEnd,
        type: projType,
        status,
        description,
      };
      anyRequiresApproval = true;
      validatedOps.push({
        index: i,
        op: 'append_item',
        path: '/projects/-',
        domain,
        entityIds: {},
        sanitizedValue: sanitized,
        beforeValue: null,
        afterValue: sanitized,
        humanDiffSummary: `Buat proyek baru "${name}"${ownerName ? ` (Owner: ${ownerName})` : ''}${initialBudget > 0 ? ` · Anggaran awal ${fmtRp(initialBudget)}` : ''}`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'project_fields' || domain === 'project_progress_leaf') {
      const projectId = classified.entityIds.projectId!;
      const targetProj = twin.projects[projectId];
      if (!targetProj) {
        return fail('TARGET_NOT_FOUND', `Proyek "${projectId}" tidak ditemukan.`);
      }

      const patchObj: Record<string, unknown> =
        domain === 'project_progress_leaf' && typeof rawOp.value === 'number'
          ? { progress_pct: rawOp.value }
          : checkPlainObject(rawOp.value)
            ? rawOp.value
            : {};

      if (Object.keys(patchObj).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Pembaruan proyek wajib menyertakan field yang diubah.');
      }

      const kc = assertAllowedKeys(
        patchObj,
        new Set(['name', 'owner_name', 'progress_pct', 'status', 'location']),
      );
      if (!kc.ok) return fail(kc.code, kc.message);

      const sanitized: Record<string, unknown> = {};
      const beforeSnap: Record<string, unknown> = {};
      const diffParts: string[] = [];

      if (patchObj.name !== undefined) {
        const nm = sanitizeUntrustedAuditText(String(patchObj.name ?? ''), 140);
        if (!nm || nm.length < 2) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Nama proyek minimal 2 karakter.');
        }
        sanitized.name = nm;
        beforeSnap.name = targetProj.name;
        diffParts.push(`nama "${targetProj.name}" → "${nm}"`);
      }

      if (patchObj.owner_name !== undefined) {
        const on = patchObj.owner_name
          ? sanitizeUntrustedAuditText(String(patchObj.owner_name), 100) || null
          : null;
        sanitized.owner_name = on;
        beforeSnap.owner_name = targetProj.owner_name;
        diffParts.push(`owner "${targetProj.owner_name ?? '-'}" → "${on ?? '-'}"`);
      }

      if (patchObj.progress_pct !== undefined) {
        const pct = Number(patchObj.progress_pct);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return fail('SCHEMA_VALIDATION_FAILED', 'progress_pct proyek harus bernilai antara 0 sampai 100.');
        }
        const rounded = Math.round(pct);
        sanitized.progress_pct = rounded;
        beforeSnap.progress_pct = targetProj.progress_pct;
        diffParts.push(`progres ${targetProj.progress_pct}% → ${rounded}%`);
      }

      if (patchObj.status !== undefined) {
        const st = String(patchObj.status).trim().toLowerCase();
        if (!VALID_PROJECT_STATUSES.has(st)) {
          return fail(
            'SCHEMA_VALIDATION_FAILED',
            `Status proyek "${st}" tidak valid (pilihan: active, completed, paused, planning).`,
          );
        }
        sanitized.status = st;
        beforeSnap.status = targetProj.status;
        diffParts.push(`status ${targetProj.status} → ${st}`);
      }

      if (patchObj.location !== undefined) {
        const loc = sanitizeUntrustedAuditText(String(patchObj.location ?? ''), 140);
        sanitized.location = loc;
        beforeSnap.location = targetProj.location;
        diffParts.push(`lokasi "${targetProj.location ?? '-'}" → "${loc}"`);
      }

      anyRequiresApproval = true;
      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: `/projects/${projectId}`,
        domain: 'project_fields',
        entityIds: { projectId },
        sanitizedValue: sanitized,
        beforeValue: beforeSnap,
        afterValue: sanitized,
        humanDiffSummary: `Perbarui proyek "${targetProj.name}": ${diffParts.join(', ')}`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'project_rap_items_append') {
      const projectId = classified.entityIds.projectId!;
      const targetProj = twin.projects[projectId];
      if (!targetProj) {
        return fail('TARGET_NOT_FOUND', `Proyek "${projectId}" tidak ditemukan.`);
      }
      const parsedRap = sanitizeRapItemPayload(rawOp.value);
      if (!parsedRap.ok) return fail(parsedRap.code, parsedRap.message);

      const beforeRapTotal =
        targetProj.rap_summary?.total_planned_rp ?? targetProj.budget_planned_rp ?? 0;
      const afterRapTotal = beforeRapTotal + parsedRap.item.subtotal_rp;
      anyRequiresApproval = true;

      validatedOps.push({
        index: i,
        op: 'append_item',
        path: classified.normalizedPath,
        domain,
        entityIds: { projectId },
        sanitizedValue: parsedRap.item,
        beforeValue: null,
        afterValue: parsedRap.item,
        humanDiffSummary: `Tambah item RAP "${parsedRap.item.name}" (${parsedRap.item.qty} ${parsedRap.item.unit} × ${fmtRp(parsedRap.item.unit_price_rp)} = ${fmtRp(parsedRap.item.subtotal_rp)}, kategori: ${parsedRap.item.type}) pada proyek "${targetProj.name}" (Total RAP: ${fmtRp(beforeRapTotal)} → ${fmtRp(afterRapTotal)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'project_rap_item_mutate') {
      const projectId = classified.entityIds.projectId!;
      const rapItemId = classified.entityIds.rapItemId!;
      const targetProj = twin.projects[projectId];
      if (!targetProj) {
        return fail('TARGET_NOT_FOUND', `Proyek "${projectId}" tidak ditemukan.`);
      }
      const existingRap = targetProj.rap_items?.[rapItemId];
      if (!existingRap) {
        return fail(
          'TARGET_NOT_FOUND',
          `Item RAP "${rapItemId}" tidak ditemukan di proyek "${targetProj.name}".`,
        );
      }
      anyRequiresApproval = true;
      const beforeRapTotal =
        targetProj.rap_summary?.total_planned_rp ?? targetProj.budget_planned_rp ?? 0;

      if (opName === 'soft_remove_item') {
        const afterRapTotal = Math.max(0, beforeRapTotal - existingRap.subtotal_rp);
        validatedOps.push({
          index: i,
          op: 'soft_remove_item',
          path: classified.normalizedPath,
          domain,
          entityIds: { projectId, rapItemId },
          sanitizedValue: null,
          beforeValue: existingRap,
          afterValue: null,
          humanDiffSummary: `Keluarkan item RAP "${existingRap.name}" (${fmtRp(existingRap.subtotal_rp)}) dari proyek "${targetProj.name}" (Total RAP: ${fmtRp(beforeRapTotal)} → ${fmtRp(afterRapTotal)})`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: true,
        });
        continue;
      }

      if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'update_fields RAP wajib memiliki minimal 1 field.');
      }
      const mergedRaw: Record<string, unknown> = {
        name: rawOp.value.name !== undefined ? rawOp.value.name : existingRap.name,
        type:
          rawOp.value.type !== undefined
            ? rawOp.value.type
            : rawOp.value.category !== undefined
              ? rawOp.value.category
              : existingRap.type,
        qty: rawOp.value.qty !== undefined ? rawOp.value.qty : existingRap.qty,
        unit: rawOp.value.unit !== undefined ? rawOp.value.unit : existingRap.unit,
        supplier: rawOp.value.supplier !== undefined ? rawOp.value.supplier : existingRap.supplier,
        notes: rawOp.value.notes !== undefined ? rawOp.value.notes : existingRap.notes,
      };
      if (rawOp.value.unit_price_rp !== undefined) {
        mergedRaw.unit_price_rp = rawOp.value.unit_price_rp;
      } else if (rawOp.value.subtotal_rp !== undefined) {
        mergedRaw.subtotal_rp = rawOp.value.subtotal_rp;
      } else {
        mergedRaw.unit_price_rp = existingRap.unit_price_rp;
      }
      // Validasi key yang dikirim user tetap ketat
      const keyCheck = assertAllowedKeys(
        rawOp.value,
        new Set(['name', 'type', 'category', 'qty', 'unit', 'unit_price_rp', 'subtotal_rp', 'supplier', 'notes']),
      );
      if (!keyCheck.ok) return fail(keyCheck.code, keyCheck.message);

      const normalizedRap = sanitizeRapItemPayload(mergedRaw);
      if (!normalizedRap.ok) return fail(normalizedRap.code, normalizedRap.message);

      const afterRapTotal = Math.max(
        0,
        beforeRapTotal - existingRap.subtotal_rp + normalizedRap.item.subtotal_rp,
      );
      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: classified.normalizedPath,
        domain,
        entityIds: { projectId, rapItemId },
        sanitizedValue: normalizedRap.item,
        beforeValue: existingRap,
        afterValue: { ...existingRap, ...normalizedRap.item },
        humanDiffSummary: `Perbarui item RAP "${existingRap.name}" pada proyek "${targetProj.name}": ${fmtRp(existingRap.subtotal_rp)} → ${fmtRp(normalizedRap.item.subtotal_rp)} (Total RAP: ${fmtRp(beforeRapTotal)} → ${fmtRp(afterRapTotal)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'project_incomes_append') {
      const projectId = classified.entityIds.projectId!;
      const targetProj = twin.projects[projectId];
      if (!targetProj) {
        return fail('TARGET_NOT_FOUND', `Proyek "${projectId}" tidak ditemukan.`);
      }
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Data pemasukan proyek harus berupa objek JSON.');
      }
      const kc = assertAllowedKeys(
        rawOp.value,
        new Set(['amount_rp', 'category', 'description', 'date']),
      );
      if (!kc.ok) return fail(kc.code, kc.message);

      const amount = Number(rawOp.value.amount_rp);
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_RUPIAH) {
        return fail('SCHEMA_VALIDATION_FAILED', 'amount_rp pemasukan proyek harus angka bulat positif (> 0).');
      }
      const catRaw = String(rawOp.value.category ?? 'termin').trim().toLowerCase();
      const category = VALID_INCOME_CATEGORIES.has(catRaw) ? catRaw : 'termin';
      const dateStr = rawOp.value.date ? String(rawOp.value.date).trim() : todayIso;
      if (!ISO_DATE_RE.test(dateStr)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Tanggal pemasukan wajib berformat YYYY-MM-DD.');
      }
      const description = sanitizeUntrustedAuditText(
        String(rawOp.value.description ?? `Penerimaan ${category.toUpperCase()} ${targetProj.name}`),
        160,
      );
      const sanitized = {
        amount_rp: Math.round(amount),
        category,
        description,
        date: dateStr,
      };
      anyRequiresApproval = true;
      anyMoneyAction = true;
      validatedOps.push({
        index: i,
        op: 'append_item',
        path: classified.normalizedPath,
        domain,
        entityIds: { projectId },
        sanitizedValue: sanitized,
        beforeValue: null,
        afterValue: sanitized,
        humanDiffSummary: `Catat pemasukan proyek (${category.toUpperCase()}) sebesar ${fmtRp(sanitized.amount_rp)} pada proyek "${targetProj.name}" (${dateStr})`,
        requiresApproval: true,
        isMoneyAction: true,
        isNeverAutonomous: true,
      });
      continue;
    }

    if (domain === 'project_work_items_append' || domain === 'project_work_item_mutate') {
      const projectId = classified.entityIds.projectId!;
      const targetProj = twin.projects[projectId];
      if (!targetProj) {
        return fail('TARGET_NOT_FOUND', `Proyek "${projectId}" tidak ditemukan.`);
      }

      if (domain === 'project_work_item_mutate' && opName === 'soft_remove_item') {
        const workItemId = classified.entityIds.workItemId!;
        const existingWi = targetProj.work_items[workItemId];
        if (!existingWi) {
          return fail(
            'TARGET_NOT_FOUND',
            `Tahapan pekerjaan "${workItemId}" tidak ditemukan pada proyek "${targetProj.name}".`,
          );
        }
        if (!hasMinimumWorkspaceRole(twin.meta.viewerRole, 'manager')) {
          return fail(
            'FORBIDDEN_ROLE',
            'Menghapus tahapan pekerjaan membutuhkan minimal peran manager/owner.',
          );
        }
        anyRequiresApproval = true;
        validatedOps.push({
          index: i,
          op: 'soft_remove_item',
          path: classified.normalizedPath,
          domain,
          entityIds: { projectId, workItemId },
          sanitizedValue: null,
          beforeValue: existingWi,
          afterValue: null,
          humanDiffSummary: `Keluarkan tahapan pekerjaan "${existingWi.name}" dari proyek "${targetProj.name}"`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: true,
        });
        continue;
      }

      if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Data tahapan pekerjaan (work_item) wajib berupa objek JSON.');
      }

      const allowed = new Set([
        'name',
        'status',
        'progress_pct',
        'weight',
        'planned_start',
        'planned_end',
      ]);
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      if (domain === 'project_work_items_append') {
        const name = sanitizeUntrustedAuditText(String(rawOp.value.name ?? ''), 140);
        if (!name || name.length < 2) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Nama tahapan pekerjaan wajib diisi.');
        }
        const pct = rawOp.value.progress_pct !== undefined ? Math.round(Number(rawOp.value.progress_pct)) : 0;
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return fail('SCHEMA_VALIDATION_FAILED', 'progress_pct tahapan pekerjaan harus 0..100.');
        }
        const statusRaw = String(rawOp.value.status ?? 'pending').trim().toLowerCase();
        const status = VALID_WORK_ITEM_STATUSES.has(statusRaw) ? statusRaw : 'pending';
        const plannedStart = rawOp.value.planned_start ? String(rawOp.value.planned_start).trim() : todayIso;
        const plannedEnd = rawOp.value.planned_end ? String(rawOp.value.planned_end).trim() : plannedStart;
        if (!ISO_DATE_RE.test(plannedStart) || !ISO_DATE_RE.test(plannedEnd)) {
          return fail('SCHEMA_VALIDATION_FAILED', 'planned_start dan planned_end wajib berformat YYYY-MM-DD.');
        }
        const sanitized = {
          name,
          status,
          progress_pct: pct,
          weight: rawOp.value.weight != null && Number.isFinite(Number(rawOp.value.weight)) ? Number(rawOp.value.weight) : null,
          planned_start: plannedStart,
          planned_end: plannedEnd,
        };
        anyRequiresApproval = true;
        validatedOps.push({
          index: i,
          op: 'append_item',
          path: classified.normalizedPath,
          domain,
          entityIds: { projectId },
          sanitizedValue: sanitized,
          beforeValue: null,
          afterValue: sanitized,
          humanDiffSummary: `Tambah tahapan pekerjaan "${name}" pada proyek "${targetProj.name}"`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: false,
        });
        continue;
      }

      const workItemId = classified.entityIds.workItemId!;
      const existingWi = targetProj.work_items[workItemId];
      if (!existingWi) {
        return fail('TARGET_NOT_FOUND', `Tahapan pekerjaan "${workItemId}" tidak ditemukan pada proyek "${targetProj.name}".`);
      }

      const sanitized: Record<string, unknown> = {};
      const beforeSnap: Record<string, unknown> = {};
      if (rawOp.value.name !== undefined) {
        const name = sanitizeUntrustedAuditText(String(rawOp.value.name), 140);
        if (!name) return fail('SCHEMA_VALIDATION_FAILED', 'Nama tahapan pekerjaan tidak boleh kosong.');
        sanitized.name = name;
        beforeSnap.name = existingWi.name;
      }
      if (rawOp.value.progress_pct !== undefined) {
        const pct = Number(rawOp.value.progress_pct);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return fail('SCHEMA_VALIDATION_FAILED', 'progress_pct harus 0..100.');
        }
        sanitized.progress_pct = Math.round(pct);
        beforeSnap.progress_pct = existingWi.progress_pct;
      }
      if (rawOp.value.status !== undefined) {
        const st = String(rawOp.value.status).trim().toLowerCase();
        if (!VALID_WORK_ITEM_STATUSES.has(st)) {
          return fail('SCHEMA_VALIDATION_FAILED', `Status work_item "${st}" tidak valid.`);
        }
        sanitized.status = st;
        beforeSnap.status = existingWi.status;
      }

      anyRequiresApproval = true;
      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: classified.normalizedPath,
        domain,
        entityIds: { projectId, workItemId },
        sanitizedValue: sanitized,
        beforeValue: beforeSnap,
        afterValue: sanitized,
        humanDiffSummary: `Perbarui tahapan "${existingWi.name}" di proyek "${targetProj.name}"`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
      continue;
    }

    if (domain === 'finance_realizations_append') {
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Data realisasi biaya harus berupa objek JSON.');
      }
      const allowed = new Set([
        'item',
        'nominal_rp',
        'category',
        'project_id',
        'date',
        'qty',
        'unit',
        'funding_type',
        'funding_party_name',
        'rap_item_id',
        'note',
      ]);
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      const item = sanitizeUntrustedAuditText(String(rawOp.value.item ?? ''), 160);
      if (!item || item.length < 2) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Rincian item pengeluaran wajib diisi.');
      }
      const nominal = Number(rawOp.value.nominal_rp);
      if (!Number.isFinite(nominal) || nominal <= 0 || nominal > MAX_RUPIAH) {
        return fail('SCHEMA_VALIDATION_FAILED', 'nominal_rp pengeluaran harus angka bulat positif (> 0).');
      }
      const projectId = rawOp.value.project_id ? String(rawOp.value.project_id).trim() : null;
      if (projectId && !twin.projects[projectId]) {
        return fail('TARGET_NOT_FOUND', `project_id "${projectId}" tidak ditemukan.`);
      }
      const dateStr = rawOp.value.date ? String(rawOp.value.date).trim() : todayIso;
      if (!ISO_DATE_RE.test(dateStr)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Tanggal pengeluaran wajib berformat YYYY-MM-DD.');
      }
      const catRaw = String(rawOp.value.category ?? 'material').trim().toLowerCase();
      const category = VALID_REALIZATION_CATEGORIES.has(catRaw) ? catRaw : 'material';
      const fundingType = rawOp.value.funding_type === 'hutang_pihak' ? 'hutang_pihak' : 'kas';

      const sanitized = {
        item,
        nominal_rp: Math.round(nominal),
        category,
        project_id: projectId,
        date: dateStr,
        qty: rawOp.value.qty != null && Number.isFinite(Number(rawOp.value.qty)) ? Number(rawOp.value.qty) : null,
        unit: rawOp.value.unit ? sanitizeUntrustedAuditText(String(rawOp.value.unit), 20) : null,
        funding_type: fundingType,
        funding_party_name: rawOp.value.funding_party_name
          ? sanitizeUntrustedAuditText(String(rawOp.value.funding_party_name), 80)
          : null,
        rap_item_id: rawOp.value.rap_item_id ? String(rawOp.value.rap_item_id).trim() : null,
        note: rawOp.value.note ? sanitizeUntrustedAuditText(String(rawOp.value.note), 180) : null,
      };

      const projLabel = projectId ? twin.projects[projectId]?.name : 'Operasional Bisnis';
      anyRequiresApproval = true;
      anyMoneyAction = true;

      validatedOps.push({
        index: i,
        op: 'append_item',
        path: '/finance/realizations/-',
        domain,
        entityIds: projectId ? { projectId } : {},
        sanitizedValue: sanitized,
        beforeValue: null,
        afterValue: sanitized,
        humanDiffSummary: `Catat realisasi biaya "${item}" sebesar ${fmtRp(sanitized.nominal_rp)} pada ${projLabel} (${dateStr})`,
        requiresApproval: true,
        isMoneyAction: true,
        isNeverAutonomous: true,
      });
      continue;
    }

    if (domain === 'finance_payables_append' || domain === 'finance_receivables_append') {
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Data hutang/piutang harus berupa objek JSON.');
      }
      const kc = assertAllowedKeys(
        rawOp.value,
        new Set(['party_name', 'amount_rp', 'category', 'project_id', 'due_date', 'notes']),
      );
      if (!kc.ok) return fail(kc.code, kc.message);

      const partyName = sanitizeUntrustedAuditText(String(rawOp.value.party_name ?? ''), 120);
      if (!partyName || partyName.length < 2) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Nama pihak (vendor/klien) wajib diisi minimal 2 karakter.');
      }
      const amount = Number(rawOp.value.amount_rp);
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_RUPIAH) {
        return fail('SCHEMA_VALIDATION_FAILED', 'amount_rp hutang/piutang harus angka positif (> 0).');
      }
      const projectId = rawOp.value.project_id ? String(rawOp.value.project_id).trim() : null;
      if (projectId && !twin.projects[projectId]) {
        return fail('TARGET_NOT_FOUND', `project_id "${projectId}" tidak ditemukan.`);
      }
      const dueDate = rawOp.value.due_date ? String(rawOp.value.due_date).trim() : null;
      if (dueDate && !ISO_DATE_RE.test(dueDate)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'due_date wajib berformat YYYY-MM-DD.');
      }
      const catRaw = String(rawOp.value.category ?? 'dagang').trim().toLowerCase();
      const category = VALID_PAYABLE_CATEGORIES.has(catRaw) ? catRaw : 'dagang';
      const notes = rawOp.value.notes
        ? sanitizeUntrustedAuditText(String(rawOp.value.notes), 180) || null
        : null;

      const sanitized = {
        party_name: partyName,
        amount_rp: Math.round(amount),
        category,
        project_id: projectId,
        due_date: dueDate,
        notes,
      };
      anyRequiresApproval = true;
      anyMoneyAction = true;
      const isPayable = domain === 'finance_payables_append';
      const projSuffix = projectId ? ` (Proyek: ${twin.projects[projectId]?.name})` : '';
      validatedOps.push({
        index: i,
        op: 'append_item',
        path: classified.normalizedPath,
        domain,
        entityIds: projectId ? { projectId } : {},
        sanitizedValue: sanitized,
        beforeValue: null,
        afterValue: sanitized,
        humanDiffSummary: isPayable
          ? `Catat hutang ke "${partyName}" sebesar ${fmtRp(sanitized.amount_rp)}${projSuffix}${dueDate ? ` · Jatuh tempo ${dueDate}` : ''}`
          : `Catat piutang dari "${partyName}" sebesar ${fmtRp(sanitized.amount_rp)}${projSuffix}${dueDate ? ` · Jatuh tempo ${dueDate}` : ''}`,
        requiresApproval: true,
        isMoneyAction: true,
        isNeverAutonomous: true,
      });
      continue;
    }

    if (domain === 'pricelist_items_append' || domain === 'pricelist_item_mutate') {
      anyRequiresApproval = true;

      if (domain === 'pricelist_item_mutate') {
        const plId = classified.entityIds.pricelistItemId!;
        const existingPl = twin.pricelist[plId];
        if (!existingPl) {
          return fail('TARGET_NOT_FOUND', `Item Pricelist "${plId}" tidak ditemukan.`);
        }
        if (opName === 'soft_remove_item') {
          validatedOps.push({
            index: i,
            op: 'soft_remove_item',
            path: classified.normalizedPath,
            domain,
            entityIds: { pricelistItemId: plId },
            sanitizedValue: null,
            beforeValue: existingPl,
            afterValue: null,
            humanDiffSummary: `Nonaktifkan item Pricelist "${existingPl.name}" (${fmtRp(existingPl.selling_price_rp)}/${existingPl.unit})`,
            requiresApproval: true,
            isMoneyAction: false,
            isNeverAutonomous: true,
          });
          continue;
        }

        if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Pembaruan Pricelist wajib menyertakan minimal 1 field.');
        }
        const kc = assertAllowedKeys(
          rawOp.value,
          new Set([
            'name',
            'product',
            'category',
            'unit',
            'selling_price_rp',
            'base_cost_rp',
            'default_margin_pct',
            'notes',
          ]),
        );
        if (!kc.ok) return fail(kc.code, kc.message);

        const sanitized: Record<string, unknown> = {};
        const beforeSnap: Record<string, unknown> = {};
        if (rawOp.value.name !== undefined) {
          const nm = sanitizeUntrustedAuditText(String(rawOp.value.name), 140);
          if (!nm) return fail('SCHEMA_VALIDATION_FAILED', 'Nama Pricelist tidak boleh kosong.');
          sanitized.name = nm;
          beforeSnap.name = existingPl.name;
        }
        if (rawOp.value.product !== undefined) {
          sanitized.product = rawOp.value.product
            ? sanitizeUntrustedAuditText(String(rawOp.value.product), 100) || null
            : null;
          beforeSnap.product = existingPl.product;
        }
        if (rawOp.value.category !== undefined) {
          const catRaw = String(rawOp.value.category).trim().toLowerCase();
          sanitized.category = VALID_PRICELIST_CATEGORIES.has(catRaw) ? catRaw : existingPl.category;
          beforeSnap.category = existingPl.category;
        }
        if (rawOp.value.unit !== undefined) {
          sanitized.unit = sanitizeUntrustedAuditText(String(rawOp.value.unit), 20) || existingPl.unit;
          beforeSnap.unit = existingPl.unit;
        }
        if (rawOp.value.selling_price_rp !== undefined) {
          const sp = Number(rawOp.value.selling_price_rp);
          if (!Number.isFinite(sp) || sp < 0 || sp > MAX_RUPIAH) {
            return fail('SCHEMA_VALIDATION_FAILED', 'selling_price_rp Pricelist tidak valid.');
          }
          sanitized.selling_price_rp = Math.round(sp);
          beforeSnap.selling_price_rp = existingPl.selling_price_rp;
        }
        if (rawOp.value.base_cost_rp !== undefined) {
          const bc = Number(rawOp.value.base_cost_rp);
          if (!Number.isFinite(bc) || bc < 0 || bc > MAX_RUPIAH) {
            return fail('SCHEMA_VALIDATION_FAILED', 'base_cost_rp Pricelist tidak valid.');
          }
          sanitized.base_cost_rp = Math.round(bc);
          beforeSnap.base_cost_rp = existingPl.base_cost_rp ?? 0;
        }
        if (rawOp.value.default_margin_pct !== undefined) {
          const mp = Number(rawOp.value.default_margin_pct);
          if (!Number.isFinite(mp) || mp < 0 || mp > 500) {
            return fail('SCHEMA_VALIDATION_FAILED', 'default_margin_pct Pricelist harus 0..500.');
          }
          sanitized.default_margin_pct = Math.round(mp * 100) / 100;
          beforeSnap.default_margin_pct = existingPl.default_margin_pct ?? 20;
        }
        if (rawOp.value.notes !== undefined) {
          sanitized.notes = rawOp.value.notes
            ? sanitizeUntrustedAuditText(String(rawOp.value.notes), 180) || null
            : null;
          beforeSnap.notes = existingPl.notes;
        }

        validatedOps.push({
          index: i,
          op: 'update_fields',
          path: classified.normalizedPath,
          domain,
          entityIds: { pricelistItemId: plId },
          sanitizedValue: sanitized,
          beforeValue: beforeSnap,
          afterValue: { ...existingPl, ...sanitized },
          humanDiffSummary: `Perbarui master Pricelist "${existingPl.name}"${
            sanitized.selling_price_rp !== undefined
              ? ` (${fmtRp(existingPl.selling_price_rp)} → ${fmtRp(Number(sanitized.selling_price_rp))})`
              : ''
          }`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: true,
        });
        continue;
      }

      // pricelist_items_append
      if (!checkPlainObject(rawOp.value)) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Item Pricelist baru harus berupa objek JSON.');
      }
      const kc = assertAllowedKeys(
        rawOp.value,
        new Set([
          'name',
          'product',
          'category',
          'unit',
          'selling_price_rp',
          'base_cost_rp',
          'default_margin_pct',
          'notes',
        ]),
      );
      if (!kc.ok) return fail(kc.code, kc.message);

      const name = sanitizeUntrustedAuditText(String(rawOp.value.name ?? ''), 140);
      if (!name || name.length < 2) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Nama item Pricelist minimal 2 karakter.');
      }
      const unit = sanitizeUntrustedAuditText(String(rawOp.value.unit ?? 'pcs'), 20) || 'pcs';
      const catRaw = String(rawOp.value.category ?? 'material').trim().toLowerCase();
      const category = VALID_PRICELIST_CATEGORIES.has(catRaw) ? catRaw : 'material';
      const marginPct =
        rawOp.value.default_margin_pct !== undefined ? Number(rawOp.value.default_margin_pct) : 20;
      if (!Number.isFinite(marginPct) || marginPct < 0 || marginPct > 500) {
        return fail('SCHEMA_VALIDATION_FAILED', 'default_margin_pct harus 0..500.');
      }
      const sellingRaw =
        rawOp.value.selling_price_rp !== undefined ? Number(rawOp.value.selling_price_rp) : 0;
      const baseRaw =
        rawOp.value.base_cost_rp !== undefined ? Number(rawOp.value.base_cost_rp) : 0;
      if (
        !Number.isFinite(sellingRaw) ||
        sellingRaw < 0 ||
        !Number.isFinite(baseRaw) ||
        baseRaw < 0 ||
        (sellingRaw <= 0 && baseRaw <= 0)
      ) {
        return fail(
          'SCHEMA_VALIDATION_FAILED',
          'Item Pricelist baru wajib memiliki selling_price_rp atau base_cost_rp (> 0).',
        );
      }
      const sellingPrice =
        sellingRaw > 0
          ? Math.round(sellingRaw)
          : Math.round(baseRaw * (1 + marginPct / 100));
      const baseCost =
        baseRaw > 0
          ? Math.round(baseRaw)
          : Math.round(sellingPrice / (1 + marginPct / 100));
      const product = rawOp.value.product
        ? sanitizeUntrustedAuditText(String(rawOp.value.product), 100) || null
        : null;
      const notes = rawOp.value.notes
        ? sanitizeUntrustedAuditText(String(rawOp.value.notes), 180) || null
        : null;

      const sanitized = {
        name,
        product,
        category,
        unit,
        base_cost_rp: baseCost,
        default_margin_pct: Math.round(marginPct * 100) / 100,
        selling_price_rp: sellingPrice,
        notes,
      };
      validatedOps.push({
        index: i,
        op: 'append_item',
        path: '/pricelist/-',
        domain,
        entityIds: {},
        sanitizedValue: sanitized,
        beforeValue: null,
        afterValue: sanitized,
        humanDiffSummary: `Tambah item master Pricelist "${name}" (${fmtRp(sellingPrice)}/${unit}, HPP ${fmtRp(baseCost)})`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: true,
      });
      continue;
    }

    if (domain === 'todos_append' || domain === 'todo_mutate') {
      const allowed = new Set(['title', 'status', 'priority', 'project_id', 'due_date']);

      if (domain === 'todos_append') {
        if (!checkPlainObject(rawOp.value)) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Tugas baru wajib berupa objek JSON.');
        }
        const kc = assertAllowedKeys(rawOp.value, allowed);
        if (!kc.ok) return fail(kc.code, kc.message);
        const title = sanitizeUntrustedAuditText(String(rawOp.value.title ?? ''), 160);
        if (!title || title.length < 2) {
          return fail('SCHEMA_VALIDATION_FAILED', 'Judul tugas wajib diisi minimal 2 karakter.');
        }
        const projectId = rawOp.value.project_id ? String(rawOp.value.project_id).trim() : null;
        if (projectId && !twin.projects[projectId]) {
          return fail('TARGET_NOT_FOUND', `project_id "${projectId}" pada tugas tidak ditemukan.`);
        }
        const priRaw = String(rawOp.value.priority ?? 'medium').trim().toLowerCase();
        const priority = VALID_TODO_PRIORITIES.has(priRaw) ? priRaw : 'medium';
        const dueDate = rawOp.value.due_date ? String(rawOp.value.due_date).trim() : null;
        if (dueDate && !ISO_DATE_RE.test(dueDate)) {
          return fail('SCHEMA_VALIDATION_FAILED', 'due_date tugas wajib berformat YYYY-MM-DD.');
        }

        const sanitized = {
          title,
          status: 'pending',
          priority,
          project_id: projectId,
          due_date: dueDate,
        };
        anyRequiresApproval = true;
        validatedOps.push({
          index: i,
          op: 'append_item',
          path: '/todos/-',
          domain,
          entityIds: projectId ? { projectId } : {},
          sanitizedValue: sanitized,
          beforeValue: null,
          afterValue: sanitized,
          humanDiffSummary: `Tambah tugas baru "${title}"${projectId ? ` (Proyek: ${twin.projects[projectId]?.name})` : ''}`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: false,
        });
        continue;
      }

      // todo_mutate
      const todoId = classified.entityIds.todoId!;
      const existingTodo = twin.todos[todoId];
      if (!existingTodo) {
        return fail('TARGET_NOT_FOUND', `Tugas "${todoId}" tidak ditemukan.`);
      }

      anyRequiresApproval = true;
      if (opName === 'soft_remove_item') {
        validatedOps.push({
          index: i,
          op: 'soft_remove_item',
          path: classified.normalizedPath,
          domain,
          entityIds: { todoId },
          sanitizedValue: { status: 'cancelled' },
          beforeValue: existingTodo,
          afterValue: { ...existingTodo, status: 'cancelled' },
          humanDiffSummary: `Batalkan tugas "${existingTodo.title}"`,
          requiresApproval: true,
          isMoneyAction: false,
          isNeverAutonomous: false,
        });
        continue;
      }

      if (!checkPlainObject(rawOp.value) || Object.keys(rawOp.value).length === 0) {
        return fail('SCHEMA_VALIDATION_FAILED', 'Pembaruan tugas membutuhkan minimal 1 field.');
      }
      const kc = assertAllowedKeys(rawOp.value, allowed);
      if (!kc.ok) return fail(kc.code, kc.message);

      const sanitized: Record<string, unknown> = {};
      const beforeSnap: Record<string, unknown> = {};
      if (rawOp.value.title !== undefined) {
        const t = sanitizeUntrustedAuditText(String(rawOp.value.title), 160);
        if (!t) return fail('SCHEMA_VALIDATION_FAILED', 'Judul tugas tidak boleh kosong.');
        sanitized.title = t;
        beforeSnap.title = existingTodo.title;
      }
      if (rawOp.value.status !== undefined) {
        const st = String(rawOp.value.status).trim().toLowerCase();
        if (!VALID_TODO_STATUSES.has(st)) {
          return fail('SCHEMA_VALIDATION_FAILED', `Status tugas "${st}" tidak valid.`);
        }
        sanitized.status = st;
        beforeSnap.status = existingTodo.status;
      }
      if (rawOp.value.priority !== undefined) {
        const pr = String(rawOp.value.priority).trim().toLowerCase();
        if (!VALID_TODO_PRIORITIES.has(pr)) {
          return fail('SCHEMA_VALIDATION_FAILED', `Prioritas tugas "${pr}" tidak valid.`);
        }
        sanitized.priority = pr;
        beforeSnap.priority = existingTodo.priority;
      }
      if (rawOp.value.due_date !== undefined) {
        const dd = rawOp.value.due_date ? String(rawOp.value.due_date).trim() : null;
        if (dd && !ISO_DATE_RE.test(dd)) {
          return fail('SCHEMA_VALIDATION_FAILED', 'due_date tugas wajib YYYY-MM-DD.');
        }
        sanitized.due_date = dd;
        beforeSnap.due_date = existingTodo.due_date;
      }

      validatedOps.push({
        index: i,
        op: 'update_fields',
        path: classified.normalizedPath,
        domain,
        entityIds: { todoId },
        sanitizedValue: sanitized,
        beforeValue: beforeSnap,
        afterValue: sanitized,
        humanDiffSummary: `Perbarui tugas "${existingTodo.title}"`,
        requiresApproval: true,
        isMoneyAction: false,
        isNeverAutonomous: false,
      });
    }
  }

  return {
    ok: true,
    baseRev,
    idempotencyKey,
    validatedOps,
    requiresApproval: anyRequiresApproval,
    isMoneyAction: anyMoneyAction,
  };
}
