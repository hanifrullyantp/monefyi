import type { WorkspaceJsonTwinV1, WorkspaceViewerRole } from './schema.ts';

const ROLE_LEVEL: Record<WorkspaceViewerRole, number> = {
  worker: 1,
  manager: 2,
  owner: 3,
};

export function hasMinimumWorkspaceRole(
  viewerRole: WorkspaceViewerRole,
  requiredRole: WorkspaceViewerRole,
): boolean {
  return ROLE_LEVEL[viewerRole] >= ROLE_LEVEL[requiredRole];
}

export function encodePointerSegment(segment: string): string {
  return String(segment).replace(/~/g, '~0').replace(/\//g, '~1');
}

export function decodePointerSegment(segment: string): string {
  return String(segment).replace(/~1/g, '/').replace(/~0/g, '~');
}

export function parseJsonPointer(pointer: string): string[] | null {
  const trimmed = String(pointer ?? '').trim();
  if (trimmed === '' || trimmed === '/') return [];
  if (!trimmed.startsWith('/')) return null;
  return trimmed
    .slice(1)
    .split('/')
    .map((seg) => decodePointerSegment(seg));
}

export function formatJsonPointer(segments: readonly string[]): string {
  if (segments.length === 0) return '/';
  return `/${segments.map((s) => encodePointerSegment(s)).join('/')}`;
}

export type WritableTargetDomain =
  | 'estimation_items_append'
  | 'estimation_item_mutate'
  | 'estimation_doc_append'
  | 'estimation_header_fields'
  | 'project_doc_append'
  | 'project_fields'
  | 'project_progress_leaf'
  | 'project_rap_items_append'
  | 'project_rap_item_mutate'
  | 'project_work_items_append'
  | 'project_work_item_mutate'
  | 'project_incomes_append'
  | 'finance_realizations_append'
  | 'finance_payables_append'
  | 'finance_receivables_append'
  | 'pricelist_items_append'
  | 'pricelist_item_mutate'
  | 'todos_append'
  | 'todo_mutate'
  | 'ui_navigation';

export interface ClassifiedWorkspaceAddress {
  normalizedPath: string;
  segments: string[];
  access: 'READ_ONLY' | 'WRITABLE' | 'UNKNOWN';
  domain?: WritableTargetDomain;
  allowedOps: ReadonlyArray<'append_item' | 'update_fields' | 'soft_remove_item' | 'navigate'>;
  minRole: WorkspaceViewerRole;
  entityIds: {
    projectId?: string;
    workItemId?: string;
    rapItemId?: string;
    estimationId?: string;
    estimationItemId?: string;
    pricelistItemId?: string;
    todoId?: string;
  };
  readOnlyReason?: string;
}

const KNOWN_READ_ONLY_ROOTS = new Set([
  'schemaVersion',
  'meta',
  'addressDirectory',
  'routes',
  'aliases',
  'hr',
]);

/**
 * Mengklasifikasikan alamat JSON Pointer menjadi WRITABLE, READ_ONLY, atau UNKNOWN
 * sesuai 8 Aturan Tulis Ketat Anti-Rusak.
 */
export function classifyWorkspaceAddress(rawPointer: string): ClassifiedWorkspaceAddress {
  const segments = parseJsonPointer(rawPointer);
  if (!segments || segments.length === 0) {
    return {
      normalizedPath: '/',
      segments: [],
      access: 'READ_ONLY',
      allowedOps: [],
      minRole: 'owner',
      entityIds: {},
      readOnlyReason: 'Penimpaan root dokumen Workspace JSON dilarang mutlak (Anti-Full-Overwrite).',
    };
  }

  const normalizedPath = formatJsonPointer(segments);
  const [root, s1, s2, s3] = segments;

  // 1. Navigasi UI: /ui/navigation
  if (root === 'ui' && s1 === 'navigation' && segments.length === 2) {
    return {
      normalizedPath,
      segments,
      access: 'WRITABLE',
      domain: 'ui_navigation',
      allowedOps: ['navigate'],
      minRole: 'worker',
      entityIds: {},
    };
  }

  // 2. Estimator: /estimations/-, /estimations/<estId>/items/-, /estimations/<estId>/items/<itemId>
  if (root === 'estimations') {
    if (segments.length === 1) {
      return {
        normalizedPath,
        segments,
        access: 'READ_ONLY',
        allowedOps: [],
        minRole: 'manager',
        entityIds: {},
        readOnlyReason: 'Dilarang menimpa koleksi /estimations secara utuh; gunakan /estimations/<id>/items/- atau /estimations/-.',
      };
    }
    if (s1 === '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'estimation_doc_append',
        allowedOps: ['append_item'],
        minRole: 'manager',
        entityIds: {},
      };
    }
    if (s1 && s1 !== '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'estimation_header_fields',
        allowedOps: ['update_fields'],
        minRole: 'manager',
        entityIds: { estimationId: s1 },
      };
    }
    if (s1 && s1 !== '-' && s2 === 'items') {
      if (segments.length === 3) {
        return {
          normalizedPath,
          segments,
          access: 'READ_ONLY',
          allowedOps: [],
          minRole: 'manager',
          entityIds: { estimationId: s1 },
          readOnlyReason: 'Dilarang mengganti seluruh array items sekaligus (mencegah item terhapus). Gunakan /items/- atau /items/<itemId>.',
        };
      }
      if (s3 === '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'estimation_items_append',
          allowedOps: ['append_item'],
          minRole: 'manager',
          entityIds: { estimationId: s1 },
        };
      }
      if (s3 && s3 !== '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'estimation_item_mutate',
          allowedOps: ['update_fields', 'soft_remove_item'],
          minRole: 'manager',
          entityIds: { estimationId: s1, estimationItemId: s3 },
        };
      }
    }
    return {
      normalizedPath,
      segments,
      access: 'READ_ONLY',
      allowedOps: [],
      minRole: 'manager',
      entityIds: s1 ? { estimationId: s1 } : {},
      readOnlyReason: `Field "${s2 ?? root}" pada Estimator bersifat hasil kalkulasi otomatis (READ_ONLY).`,
    };
  }

  // 3. Proyek: /projects/-, /projects/<projectId>, /projects/<projectId>/rap_items/*, /work_items/*, /incomes/-
  if (root === 'projects') {
    if (segments.length === 1) {
      return {
        normalizedPath,
        segments,
        access: 'READ_ONLY',
        allowedOps: [],
        minRole: 'manager',
        entityIds: {},
        readOnlyReason: 'Dilarang menimpa seluruh koleksi /projects.',
      };
    }
    if (s1 === '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'project_doc_append',
        allowedOps: ['append_item'],
        minRole: 'manager',
        entityIds: {},
      };
    }
    if (s1 && s1 !== '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'project_fields',
        allowedOps: ['update_fields'],
        minRole: 'manager',
        entityIds: { projectId: s1 },
      };
    }
    if (s1 && s1 !== '-' && s2 === 'progress_pct' && segments.length === 3) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'project_progress_leaf',
        allowedOps: ['update_fields'],
        minRole: 'manager',
        entityIds: { projectId: s1 },
      };
    }
    if (s1 && s1 !== '-' && s2 === 'rap_items') {
      if (segments.length === 3) {
        return {
          normalizedPath,
          segments,
          access: 'READ_ONLY',
          allowedOps: [],
          minRole: 'manager',
          entityIds: { projectId: s1 },
          readOnlyReason: 'Dilarang menimpa seluruh rap_items sekaligus; gunakan /rap_items/- atau /rap_items/<id>.',
        };
      }
      if (s3 === '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'project_rap_items_append',
          allowedOps: ['append_item'],
          minRole: 'manager',
          entityIds: { projectId: s1 },
        };
      }
      if (s3 && s3 !== '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'project_rap_item_mutate',
          allowedOps: ['update_fields', 'soft_remove_item'],
          minRole: 'manager',
          entityIds: { projectId: s1, rapItemId: s3 },
        };
      }
    }
    if (s1 && s1 !== '-' && s2 === 'work_items') {
      if (segments.length === 3) {
        return {
          normalizedPath,
          segments,
          access: 'READ_ONLY',
          allowedOps: [],
          minRole: 'manager',
          entityIds: { projectId: s1 },
          readOnlyReason: 'Dilarang menimpa seluruh work_items; gunakan /work_items/- atau /work_items/<id>.',
        };
      }
      if (s3 === '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'project_work_items_append',
          allowedOps: ['append_item'],
          minRole: 'manager',
          entityIds: { projectId: s1 },
        };
      }
      if (s3 && s3 !== '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'project_work_item_mutate',
          allowedOps: ['update_fields', 'soft_remove_item'],
          minRole: 'worker',
          entityIds: { projectId: s1, workItemId: s3 },
        };
      }
    }
    if (s1 && s1 !== '-' && s2 === 'incomes') {
      if (s3 === '-' && segments.length === 4) {
        return {
          normalizedPath,
          segments,
          access: 'WRITABLE',
          domain: 'project_incomes_append',
          allowedOps: ['append_item'],
          minRole: 'manager',
          entityIds: { projectId: s1 },
        };
      }
      return {
        normalizedPath,
        segments,
        access: 'READ_ONLY',
        allowedOps: [],
        minRole: 'manager',
        entityIds: { projectId: s1 },
        readOnlyReason: 'Pemasukan proyek hanya boleh ditambah lewat /projects/<id>/incomes/- dan dibatalkan lewat Undo resmi.',
      };
    }
    return {
      normalizedPath,
      segments,
      access: 'READ_ONLY',
      allowedOps: [],
      minRole: 'manager',
      entityIds: s1 ? { projectId: s1 } : {},
      readOnlyReason: `Field proyek "${s2 ?? root}" berasal dari buku besar / sistem (READ_ONLY).`,
    };
  }

  // 4. Keuangan: /finance/realizations/-, /finance/payables/-, /finance/receivables/-; saldo kas READ_ONLY
  if (root === 'finance') {
    if (s1 === 'realizations' && s2 === '-' && segments.length === 3) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'finance_realizations_append',
        allowedOps: ['append_item'],
        minRole: 'worker',
        entityIds: {},
      };
    }
    if (s1 === 'payables' && s2 === '-' && segments.length === 3) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'finance_payables_append',
        allowedOps: ['append_item'],
        minRole: 'manager',
        entityIds: {},
      };
    }
    if (s1 === 'receivables' && s2 === '-' && segments.length === 3) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'finance_receivables_append',
        allowedOps: ['append_item'],
        minRole: 'manager',
        entityIds: {},
      };
    }
    return {
      normalizedPath,
      segments,
      access: 'READ_ONLY',
      allowedOps: [],
      minRole: 'manager',
      entityIds: {},
      readOnlyReason: 'Saldo kas dan buku besar keuangan dikunci READ_ONLY; perubahan kas hanya sah lewat transaksi realisasi/jurnal resmi.',
    };
  }

  // 4b. Pricelist Master (Aturan Besi #4: perubahan data master/harga wajib persetujuan Owner)
  if (root === 'pricelist') {
    if (segments.length === 1) {
      return {
        normalizedPath,
        segments,
        access: 'READ_ONLY',
        allowedOps: [],
        minRole: 'owner',
        entityIds: {},
        readOnlyReason: 'Dilarang menimpa seluruh katalog /pricelist sekaligus.',
      };
    }
    if (s1 === '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'pricelist_items_append',
        allowedOps: ['append_item'],
        minRole: 'owner',
        entityIds: {},
      };
    }
    if (s1 && s1 !== '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'pricelist_item_mutate',
        allowedOps: ['update_fields', 'soft_remove_item'],
        minRole: 'owner',
        entityIds: { pricelistItemId: s1 },
      };
    }
  }

  // 5. Todos: /todos/- atau /todos/<todoId>
  if (root === 'todos') {
    if (segments.length === 1) {
      return {
        normalizedPath,
        segments,
        access: 'READ_ONLY',
        allowedOps: [],
        minRole: 'worker',
        entityIds: {},
        readOnlyReason: 'Dilarang menimpa seluruh koleksi /todos; gunakan /todos/- atau /todos/<todoId>.',
      };
    }
    if (s1 === '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'todos_append',
        allowedOps: ['append_item'],
        minRole: 'worker',
        entityIds: {},
      };
    }
    if (s1 && s1 !== '-' && segments.length === 2) {
      return {
        normalizedPath,
        segments,
        access: 'WRITABLE',
        domain: 'todo_mutate',
        allowedOps: ['update_fields', 'soft_remove_item'],
        minRole: 'worker',
        entityIds: { todoId: s1 },
      };
    }
  }

  // 6. Cabang sistem / baca-saja lainnya
  if (KNOWN_READ_ONLY_ROOTS.has(root)) {
    return {
      normalizedPath,
      segments,
      access: 'READ_ONLY',
      allowedOps: [],
      minRole: 'worker',
      entityIds: {},
      readOnlyReason: `Cabang "/${root}" bersifat metadata atau referensi baca-saja (READ_ONLY).`,
    };
  }

  return {
    normalizedPath,
    segments,
    access: 'UNKNOWN',
    allowedOps: [],
    minRole: 'owner',
    entityIds: {},
  };
}

export interface WorkspaceReadResult {
  ok: boolean;
  resolvedPath: string;
  value: unknown;
  errorCode?: 'INVALID_POINTER' | 'FORBIDDEN_ROLE' | 'PATH_NOT_FOUND';
  errorMessage?: string;
}

/**
 * Membaca nilai di alamat JSON Pointer tertentu pada WorkspaceJsonTwinV1
 * (mendukung resolusi otomatis `@verita` atau `/aliases/<kata>` serta pengecekan izin peran).
 */
export function readWorkspacePath(
  twin: WorkspaceJsonTwinV1,
  rawPathOrAlias: string,
): WorkspaceReadResult {
  const clean = String(rawPathOrAlias ?? '').trim();
  if (!clean) {
    return {
      ok: false,
      resolvedPath: '',
      value: null,
      errorCode: 'INVALID_POINTER',
      errorMessage: 'Alamat baca JSON kosong.',
    };
  }

  // Dukungan shorthand "@verita" -> "/aliases/verita"
  let pointer = clean;
  if (clean.startsWith('@')) {
    const slug = clean
      .slice(1)
      .toLowerCase()
      .replace(/\b(pak|bapak|bu|ibu|bpk)\b\.?/gi, ' ')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    pointer = `/aliases/${slug}`;
  }

  const segments = parseJsonPointer(pointer);
  if (!segments) {
    return {
      ok: false,
      resolvedPath: pointer,
      value: null,
      errorCode: 'INVALID_POINTER',
      errorMessage: `Format JSON Pointer "${pointer}" tidak valid (wajib diawali "/").`,
    };
  }

  // Guard izin peran untuk cabang sensitif
  if (
    twin.meta.viewerRole === 'worker' &&
    ((segments[0] === 'finance' && segments[1] !== 'realizations_recent') ||
      segments[0] === 'estimations' ||
      segments[0] === 'pricelist' ||
      (segments[0] === 'projects' && (segments[2] === 'rap_items' || segments[2] === 'incomes')))
  ) {
    return {
      ok: false,
      resolvedPath: formatJsonPointer(segments),
      value: null,
      errorCode: 'FORBIDDEN_ROLE',
      errorMessage: `Peran "${twin.meta.viewerRole}" tidak memiliki izin membaca cabang "/${segments[0]}".`,
    };
  }

  // Bila membaca /aliases/<key>, kembalikan juga data ringkas entitas yang ditunjuk
  if (segments[0] === 'aliases' && segments.length === 2) {
    const slug = segments[1]
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const exact =
      twin.aliases[slug] ??
      Object.values(twin.aliases).find(
        (a) => a.alias.includes(slug) || slug.includes(a.alias),
      );
    if (!exact) {
      return {
        ok: false,
        resolvedPath: `/aliases/${slug}`,
        value: null,
        errorCode: 'PATH_NOT_FOUND',
        errorMessage: `Alias "${segments[1]}" tidak ditemukan di Workspace JSON.`,
      };
    }
    const projectVal = exact.project_path
      ? readWorkspacePath(twin, exact.project_path).value
      : null;
    const estimationVal =
      exact.estimation_path && twin.meta.viewerRole !== 'worker'
        ? readWorkspacePath(twin, exact.estimation_path).value
        : null;
    return {
      ok: true,
      resolvedPath: `/aliases/${exact.alias}`,
      value: {
        ...exact,
        project: projectVal,
        estimation: estimationVal,
      },
    };
  }

  let cursor: unknown = twin;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return {
        ok: false,
        resolvedPath: formatJsonPointer(segments),
        value: null,
        errorCode: 'PATH_NOT_FOUND',
        errorMessage: `Alamat "${formatJsonPointer(segments)}" tidak ditemukan pada segmen "${seg}".`,
      };
    }
    if (Array.isArray(cursor)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        return {
          ok: false,
          resolvedPath: formatJsonPointer(segments),
          value: null,
          errorCode: 'PATH_NOT_FOUND',
          errorMessage: `Indeks array "${seg}" di luar batas pada "${formatJsonPointer(segments)}".`,
        };
      }
      cursor = cursor[idx];
    } else {
      const rec = cursor as Record<string, unknown>;
      if (!(seg in rec)) {
        return {
          ok: false,
          resolvedPath: formatJsonPointer(segments),
          value: null,
          errorCode: 'PATH_NOT_FOUND',
          errorMessage: `Properti "${seg}" tidak ditemukan pada "${formatJsonPointer(segments)}".`,
        };
      }
      cursor = rec[seg];
    }
  }

  return {
    ok: true,
    resolvedPath: formatJsonPointer(segments),
    value: cursor,
  };
}
