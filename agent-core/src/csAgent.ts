import { toRupiah } from '../../packages/domain/src/journal.ts';
import {
  decideActionStatus,
  type ActionStatus,
  type Autonomy,
} from './runtime.ts';

function uniqueStrings(items: Array<string | null | undefined>): string[] {
  return Array.from(new Set(items.filter((x): x is string => Boolean(x && x.trim()))));
}

export type CsQuestionDomain =
  | 'project_progress'
  | 'project_cash'
  | 'receivables_ar'
  | 'payables_ap'
  | 'team_attendance'
  | 'open_tickets_or_anomalies';

export interface CsProjectRecord {
  id: string;
  orgId: string;
  name: string;
  clientName?: string | null;
  status: string;
  progressPct?: number | null;
}

export interface CsWorkItemRecord {
  id: string;
  orgId: string;
  projectId: string;
  name: string;
  status: string;
  progressPct?: number | null;
  updatedAt?: string;
}

export interface CsProjectCashRecord {
  id: string;
  orgId: string;
  projectId: string;
  cashBalanceRupiah: number;
  inflowRupiah: number;
  outflowRupiah: number;
}

export interface CsReceivableRecord {
  id: string;
  orgId: string;
  projectId?: string | null;
  partyName: string;
  amountRupiah: number;
  paidRupiah: number;
  status: string;
  dueDate?: string | null;
}

export interface CsPayableRecord {
  id: string;
  orgId: string;
  projectId?: string | null;
  creditorName: string;
  amountRupiah: number;
  paidRupiah: number;
  status: string;
  dueDate?: string | null;
}

export interface CsAttendanceRecord {
  id: string;
  orgId: string;
  projectId?: string | null;
  workerId: string;
  workerName?: string | null;
  workDate: string;
  type: 'check_in' | 'check_out';
  geofenceStatus?: string | null;
}

export interface CsTicketRecord {
  id: string;
  orgId: string;
  projectId?: string | null;
  estimationId?: string | null;
  ticketNumber: string;
  channel: CsAllowedChannel;
  category: 'complaint' | 'status_inquiry' | 'lead_estimator' | 'revision_request' | 'billing_question';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'awaiting_owner_approval' | 'resolved' | 'closed';
  clientName?: string | null;
  subject: string;
  description?: string | null;
  createdAt?: string;
}

export interface CsAnomalyRecord {
  id: string;
  orgId: string;
  projectId?: string | null;
  sourceTable: 'planner_field_anomalies' | 'planner_hr_anomalies';
  title: string;
  severity: string;
  status: string;
}

export interface CsOrgSnapshot {
  projects?: CsProjectRecord[];
  workItems?: CsWorkItemRecord[];
  cashBalances?: CsProjectCashRecord[];
  receivables?: CsReceivableRecord[];
  payables?: CsPayableRecord[];
  attendanceRecords?: CsAttendanceRecord[];
  tickets?: CsTicketRecord[];
  anomalies?: CsAnomalyRecord[];
}

export interface CsStatusFact {
  label: string;
  value: number | string;
  unit?: string;
  evidenceRefs: string[];
}

export type AnswerInternalStatusResult =
  | {
      ok: false;
      status: 'perlu_data';
      domain: CsQuestionDomain;
      answerText: string;
      facts: [];
      evidenceRefs: [];
      crossOrgBlockedCount: number;
    }
  | {
      ok: true;
      status: 'answered';
      domain: CsQuestionDomain;
      answerText: string;
      facts: CsStatusFact[];
      evidenceRefs: string[];
      crossOrgBlockedCount: number;
    };

/** Klasifikasi domain pertanyaan status internal dari Bahasa Indonesia secara deterministik. */
export function classifyInternalStatusDomain(question: string): CsQuestionDomain {
  const q = question.toLowerCase();
  if (/(piutang|tagihan klien|termin klien|\bar\b|invoice klien|belum dibayar klien)/.test(q)) {
    return 'receivables_ar';
  }
  if (/(\bhutang\b|\butang\b|\bap\b|tagihan vendor|supplier|pembayaran vendor)/.test(q)) {
    return 'payables_ap';
  }
  if (/(\bkas\b|\bsaldo\b|\buang\b|dompet|\bdana\b|\bcash\b|likuiditas|outflow|inflow|pemasukan|pengeluaran)/.test(q)) {
    return 'project_cash';
  }
  if (/(absen|hadir|\btukang\b|\bpekerja\b|\bmandor\b|masuk kerja|offsite|lembur|check[- ]?in)/.test(q)) {
    return 'team_attendance';
  }
  if (/(tiket|komplain|keluhan|\blead\b|estimator|revisi|anomali|kendala|masalah)/.test(q)) {
    return 'open_tickets_or_anomalies';
  }
  return 'project_progress';
}

/** Menjawab pertanyaan status internal berbasis snapshot nyata ber-evidence_refs dengan isolasi org ketat. */
export function answerInternalStatusQuestion(input: {
  orgId: string;
  question: string;
  projectId?: string | null;
  snapshot: CsOrgSnapshot;
}): AnswerInternalStatusResult {
  const domain = classifyInternalStatusDomain(input.question);
  let crossOrgBlockedCount = 0;

  function scopeByOrg<T extends { orgId: string }>(rows: T[] | undefined): T[] {
    if (!rows || rows.length === 0) return [];
    const kept = rows.filter((r) => r.orgId === input.orgId);
    crossOrgBlockedCount += rows.length - kept.length;
    return kept;
  }

  const projects = scopeByOrg(input.snapshot.projects);
  const workItems = scopeByOrg(input.snapshot.workItems);
  const cashBalances = scopeByOrg(input.snapshot.cashBalances);
  const receivables = scopeByOrg(input.snapshot.receivables);
  const payables = scopeByOrg(input.snapshot.payables);
  const attendanceRecords = scopeByOrg(input.snapshot.attendanceRecords);
  const tickets = scopeByOrg(input.snapshot.tickets);
  const anomalies = scopeByOrg(input.snapshot.anomalies);

  const qLower = input.question.toLowerCase();
  const matchedProject =
    (input.projectId ? projects.find((p) => p.id === input.projectId) : null) ??
    projects.find((p) => p.name && qLower.includes(p.name.toLowerCase())) ??
    null;
  const filterProjectId = input.projectId ?? matchedProject?.id ?? null;

  function buildPerluData(reason: string): AnswerInternalStatusResult {
    return {
      ok: false,
      status: 'perlu_data',
      domain,
      answerText: reason,
      facts: [],
      evidenceRefs: [],
      crossOrgBlockedCount,
    };
  }

  const facts: CsStatusFact[] = [];

  if (domain === 'project_progress') {
    const targetProjects = filterProjectId
      ? projects.filter((p) => p.id === filterProjectId)
      : projects;
    const targetItems = filterProjectId
      ? workItems.filter((w) => w.projectId === filterProjectId)
      : workItems;

    if (targetProjects.length === 0 && targetItems.length === 0) {
      return buildPerluData('Belum ada data proyek atau item pekerjaan yang cocok untuk organisasi ini.');
    }

    const avgProgress =
      targetItems.length > 0
        ? Math.round(
            targetItems.reduce((s, w) => s + Number(w.progressPct ?? 0), 0) / targetItems.length,
          )
        : targetProjects[0]?.progressPct != null
          ? Math.round(
              targetProjects.reduce((s, p) => s + Number(p.progressPct ?? 0), 0) /
                targetProjects.length,
            )
          : null;

    const projRefs = targetProjects.map((p) => `planner_projects:${p.id}`);
    const itemRefs = targetItems.map((w) => `planner_work_items:${w.id}`);
    const combinedRefs = uniqueStrings([...projRefs, ...itemRefs]);

    if (avgProgress == null || combinedRefs.length === 0) {
      return buildPerluData('Progres pekerjaan proyek belum terisi pada basis data.');
    }

    const completedCount = targetItems.filter(
      (w) => w.status === 'done' || w.status === 'completed' || Number(w.progressPct ?? 0) >= 100,
    ).length;

    facts.push({
      label: 'Rata-rata Progres',
      value: avgProgress,
      unit: '%',
      evidenceRefs: combinedRefs,
    });
    if (targetItems.length > 0) {
      facts.push({
        label: 'Pekerjaan Selesai / Total',
        value: `${completedCount}/${targetItems.length}`,
        evidenceRefs: itemRefs,
      });
    } else {
      facts.push({
        label: 'Proyek Aktif Tercatat',
        value: targetProjects.length,
        unit: 'proyek',
        evidenceRefs: projRefs,
      });
    }

    const label = matchedProject ? matchedProject.name : `${targetProjects.length || 1} proyek`;
    return {
      ok: true,
      status: 'answered',
      domain,
      answerText: `Progres ${label} saat ini rata-rata ${avgProgress}% (${targetItems.length > 0 ? `${completedCount}/${targetItems.length} item selesai` : `${targetProjects.length} proyek`}).`,
      facts,
      evidenceRefs: combinedRefs,
      crossOrgBlockedCount,
    };
  }

  if (domain === 'project_cash') {
    const scoped = filterProjectId
      ? cashBalances.filter((c) => c.projectId === filterProjectId)
      : cashBalances;
    if (scoped.length === 0) {
      return buildPerluData('Belum ada catatan saldo kas proyek untuk query ini.');
    }
    const totalCash = scoped.reduce((s, c) => s + toRupiah(c.cashBalanceRupiah), 0);
    const totalOut = scoped.reduce((s, c) => s + toRupiah(c.outflowRupiah), 0);
    const refs = scoped.map((c) => `planner_v_project_cash:${c.id}`);
    facts.push(
      { label: 'Total Saldo Kas', value: totalCash, unit: 'IDR', evidenceRefs: refs },
      { label: 'Total Pengeluaran Tercatat', value: totalOut, unit: 'IDR', evidenceRefs: refs },
    );
    return {
      ok: true,
      status: 'answered',
      domain,
      answerText: `Saldo kas tercatat Rp ${totalCash.toLocaleString('id-ID')} dengan akumulasi pengeluaran Rp ${totalOut.toLocaleString('id-ID')}.`,
      facts,
      evidenceRefs: refs,
      crossOrgBlockedCount,
    };
  }

  if (domain === 'receivables_ar') {
    const scoped = filterProjectId
      ? receivables.filter((r) => r.projectId === filterProjectId)
      : receivables;
    if (scoped.length === 0) {
      return buildPerluData('Belum ada data piutang klien untuk organisasi/proyek ini.');
    }
    const openRows = scoped.filter((r) => r.status !== 'paid' && r.status !== 'lunas');
    const outstanding = openRows.reduce(
      (s, r) => s + Math.max(0, toRupiah(r.amountRupiah) - toRupiah(r.paidRupiah)),
      0,
    );
    const refs = scoped.map((r) => `planner_receivables:${r.id}`);
    facts.push(
      { label: 'Total Piutang Belum Lunas', value: outstanding, unit: 'IDR', evidenceRefs: refs },
      { label: 'Jumlah Tagihan Terbuka', value: openRows.length, unit: 'invoice', evidenceRefs: refs },
    );
    return {
      ok: true,
      status: 'answered',
      domain,
      answerText: `Terdapat ${openRows.length} tagihan piutang terbuka senilai total Rp ${outstanding.toLocaleString('id-ID')}.`,
      facts,
      evidenceRefs: refs,
      crossOrgBlockedCount,
    };
  }

  if (domain === 'payables_ap') {
    const scoped = filterProjectId
      ? payables.filter((p) => p.projectId === filterProjectId)
      : payables;
    if (scoped.length === 0) {
      return buildPerluData('Belum ada data hutang vendor untuk organisasi/proyek ini.');
    }
    const openRows = scoped.filter((p) => p.status !== 'paid' && p.status !== 'lunas');
    const outstanding = openRows.reduce(
      (s, p) => s + Math.max(0, toRupiah(p.amountRupiah) - toRupiah(p.paidRupiah)),
      0,
    );
    const refs = scoped.map((p) => `planner_payables:${p.id}`);
    facts.push(
      { label: 'Total Hutang Vendor Terbuka', value: outstanding, unit: 'IDR', evidenceRefs: refs },
      { label: 'Jumlah Hutang Aktif', value: openRows.length, unit: 'tagihan', evidenceRefs: refs },
    );
    return {
      ok: true,
      status: 'answered',
      domain,
      answerText: `Terdapat ${openRows.length} hutang vendor aktif sebesar Rp ${outstanding.toLocaleString('id-ID')}.`,
      facts,
      evidenceRefs: refs,
      crossOrgBlockedCount,
    };
  }

  if (domain === 'team_attendance') {
    const scoped = filterProjectId
      ? attendanceRecords.filter((a) => a.projectId === filterProjectId)
      : attendanceRecords;
    if (scoped.length === 0) {
      return buildPerluData('Belum ada log absensi pekerja pada periode/proyek ini.');
    }
    const checkIns = scoped.filter((a) => a.type === 'check_in');
    const uniqueWorkers = new Set(checkIns.map((a) => a.workerId)).size;
    const offsiteCount = checkIns.filter((a) => a.geofenceStatus === 'offsite').length;
    const refs = scoped.map((a) => `planner_attendance_records:${a.id}`);
    facts.push(
      { label: 'Pekerja Check-In', value: uniqueWorkers, unit: 'orang', evidenceRefs: refs },
      { label: 'Catatan Di Luar Geofence', value: offsiteCount, unit: 'kejadian', evidenceRefs: refs },
    );
    return {
      ok: true,
      status: 'answered',
      domain,
      answerText: `Tercatat ${uniqueWorkers} pekerja melakukan check-in (${offsiteCount} berada di luar geofence).`,
      facts,
      evidenceRefs: refs,
      crossOrgBlockedCount,
    };
  }

  // open_tickets_or_anomalies
  const scopedTickets = filterProjectId
    ? tickets.filter((t) => t.projectId === filterProjectId)
    : tickets;
  const scopedAnomalies = filterProjectId
    ? anomalies.filter((a) => a.projectId === filterProjectId)
    : anomalies;

  if (scopedTickets.length === 0 && scopedAnomalies.length === 0) {
    return buildPerluData('Belum ada tiket CS atau anomali yang tercatat pada lingkup ini.');
  }

  const openTickets = scopedTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed');
  const openAnomalies = scopedAnomalies.filter((a) => a.status === 'open');
  const refs = uniqueStrings([
    ...scopedTickets.map((t) => `planner_cs_tickets:${t.id}`),
    ...scopedAnomalies.map((a) => `${a.sourceTable}:${a.id}`),
  ]);

  facts.push(
    { label: 'Tiket CS Terbuka', value: openTickets.length, unit: 'tiket', evidenceRefs: refs },
    { label: 'Anomali Terbuka', value: openAnomalies.length, unit: 'item', evidenceRefs: refs },
  );

  return {
    ok: true,
    status: 'answered',
    domain,
    answerText: `Saat ini ada ${openTickets.length} tiket CS terbuka dan ${openAnomalies.length} anomali operasional aktif.`,
    facts,
    evidenceRefs: refs,
    crossOrgBlockedCount,
  };
}

export interface ClientPortalTokenRecord {
  id: string;
  orgId: string;
  projectId: string;
  clientName: string;
  tokenHash: string;
  allowedSections: string[];
  expiresAt: string;
  revokedAt?: string | null;
}

export interface ClientPortalSnapshotSuccess {
  ok: true;
  readOnly: true;
  orgId: string;
  projectId: string;
  projectName: string;
  clientName: string;
  status: string;
  progressPct: number;
  milestones: Array<{ id: string; name: string; status: string; progressPct: number }>;
  approvedPhotoRefs: string[];
  allowedSections: string[];
  evidenceRefs: string[];
}

export type ClientPortalSnapshotResult =
  | { ok: false; reason: 'token_not_found' | 'token_revoked' | 'token_expired' | 'token_scope_mismatch' }
  | ClientPortalSnapshotSuccess;

/** Menyusun tampilan portal klien baca-saja tanpa membocorkan biaya internal, RAP, gaji, maupun margin. */
export function buildReadOnlyClientPortalSnapshot(input: {
  tokenHash: string;
  tokenRecord?: ClientPortalTokenRecord | null;
  project?: CsProjectRecord | null;
  workItems?: CsWorkItemRecord[];
  approvedPhotoRefs?: string[];
  nowIso?: string;
}): ClientPortalSnapshotResult {
  const token = input.tokenRecord;
  if (!token || token.tokenHash !== input.tokenHash) {
    return { ok: false, reason: 'token_not_found' };
  }
  if (token.revokedAt) {
    return { ok: false, reason: 'token_revoked' };
  }
  const nowMs = Date.parse(input.nowIso ?? new Date().toISOString());
  const expMs = Date.parse(token.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { ok: false, reason: 'token_expired' };
  }
  const proj = input.project;
  if (!proj || proj.orgId !== token.orgId || proj.id !== token.projectId) {
    return { ok: false, reason: 'token_scope_mismatch' };
  }

  const scopedItems = (input.workItems ?? []).filter(
    (w) => w.orgId === token.orgId && w.projectId === proj.id,
  );
  const progressPct =
    scopedItems.length > 0
      ? Math.round(scopedItems.reduce((s, w) => s + Number(w.progressPct ?? 0), 0) / scopedItems.length)
      : Math.round(Number(proj.progressPct ?? 0));

  const milestones = scopedItems.map((w) => ({
    id: w.id,
    name: w.name,
    status: w.status,
    progressPct: Math.round(Number(w.progressPct ?? 0)),
  }));

  const evidenceRefs = uniqueStrings([
    `planner_client_portal_tokens:${token.id}`,
    `planner_projects:${proj.id}`,
    ...scopedItems.map((w) => `planner_work_items:${w.id}`),
  ]);

  return {
    ok: true,
    readOnly: true,
    orgId: token.orgId,
    projectId: proj.id,
    projectName: proj.name,
    clientName: token.clientName,
    status: proj.status,
    progressPct,
    milestones,
    approvedPhotoRefs: uniqueStrings(input.approvedPhotoRefs ?? []),
    allowedSections: token.allowedSections,
    evidenceRefs,
  };
}

export type CsAllowedChannel = 'portal_web' | 'email' | 'in_app' | 'telegram' | 'whatsapp_official';
export type CsOutboundChannelInput = CsAllowedChannel | 'whatsapp_unofficial';
export type CsDraftKind =
  | 'status_update'
  | 'complaint_reply'
  | 'lead_followup'
  | 'kirim_harga_klien'
  | 'kirim_penawaran_klien';

export type DraftClientOutboundResult =
  | {
      ok: false;
      errorCode: 'kanal_tidak_resmi_dilarang' | 'perlu_data';
      actionStatus: 'rejected' | 'draft';
      reason: string;
    }
  | {
      ok: true;
      actionKey: 'kirim_penawaran_klien' | 'kirim_harga_klien' | 'cs_outbound_draft';
      actionStatus: ActionStatus;
      requiresOwnerApproval: true;
      containsPriceOrQuote: boolean;
      channel: CsAllowedChannel;
      draftKind: CsDraftKind;
      bodyText: string;
      evidenceRefs: string[];
    };

const PRICE_OR_QUOTE_PATTERN = /\b(rp\s*[\d.,]+|harga|penawaran|quotation|rab|nominal|biaya|diskon|termin)\b/i;

/** Menyusun draft pesan keluar klien; menolak WhatsApp tidak resmi dan mengunci seluruh output sebagai 'draft' hingga L3. */
export function draftClientOutboundMessage(input: {
  orgId: string;
  channel: CsOutboundChannelInput;
  recipientLabel: string;
  draftKind: CsDraftKind;
  bodyText: string;
  containsPriceOrQuote?: boolean;
  amountRupiah?: number | null;
  evidenceRefs: string[];
  autonomy?: Autonomy;
  approvalLimitRupiah?: number;
}): DraftClientOutboundResult {
  if (input.channel === 'whatsapp_unofficial') {
    return {
      ok: false,
      errorCode: 'kanal_tidak_resmi_dilarang',
      actionStatus: 'rejected',
      reason: 'WhatsApp tidak resmi dilarang keras (Aturan Besi #10). Gunakan portal web, email, atau WA resmi.',
    };
  }

  const evidenceRefs = uniqueStrings(input.evidenceRefs);
  if (evidenceRefs.length === 0) {
    return {
      ok: false,
      errorCode: 'perlu_data',
      actionStatus: 'draft',
      reason: 'Draft pesan keluar klien wajib menyertakan minimal 1 evidence_refs.',
    };
  }

  const containsPriceOrQuote =
    Boolean(input.containsPriceOrQuote) ||
    input.draftKind === 'kirim_harga_klien' ||
    input.draftKind === 'kirim_penawaran_klien' ||
    PRICE_OR_QUOTE_PATTERN.test(input.bodyText);

  const actionKey =
    input.draftKind === 'kirim_penawaran_klien'
      ? 'kirim_penawaran_klien'
      : containsPriceOrQuote || input.draftKind === 'kirim_harga_klien'
        ? 'kirim_harga_klien'
        : 'cs_outbound_draft';

  const autonomy: Autonomy = input.autonomy ?? 'L1';
  const approvalLimit = input.approvalLimitRupiah ?? 0;

  // Aturan A8 + Besi #4: seluruh pesan keluar klien SELALU draft & membutuhkan persetujuan pemilik.
  const actionStatus = decideActionStatus(
    autonomy,
    'critical',
    input.amountRupiah ?? 0,
    approvalLimit,
    false,
    { actionKey },
  );

  return {
    ok: true,
    actionKey,
    actionStatus,
    requiresOwnerApproval: true,
    containsPriceOrQuote,
    channel: input.channel,
    draftKind: input.draftKind,
    bodyText: input.bodyText.trim(),
    evidenceRefs,
  };
}

export interface CsTriageResult {
  ok: true;
  ticketId: string;
  category: CsTicketRecord['category'];
  priority: CsTicketRecord['priority'];
  slaHours: number;
  suggestedDraftStatus: 'draft';
  suggestedReply: string;
  evidenceRefs: string[];
}

/** Triase otomatis tiket komplain & lead Estimator klien beserta SLA dan balasan awal berbukti. */
export function triageClientTicketAndEstimatorLead(input: {
  orgId: string;
  ticket: CsTicketRecord;
  evidenceRefs: string[];
}): CsTriageResult {
  const text = `${input.ticket.subject} ${input.ticket.description ?? ''}`.toLowerCase();
  let category = input.ticket.category;
  let priority: CsTicketRecord['priority'] = input.ticket.priority;

  if (/(bocor|retak|rusak|bahaya|komplain|keluhan|kecewa|terlambat|molor)/.test(text)) {
    category = 'complaint';
    priority = /(bahaya|bocor|stop|kecewa berat)/.test(text) ? 'urgent' : 'high';
  } else if (/(penawaran|estimasi|rab|renovasi baru|minta harga|bangun rumah|lead)/.test(text)) {
    category = 'lead_estimator';
    priority = 'high';
  } else if (/(revisi|ubah desain|ganti spesifikasi)/.test(text)) {
    category = 'revision_request';
    priority = 'medium';
  } else if (/(tagihan|termin|bayar|invoice|transfer)/.test(text)) {
    category = 'billing_question';
    priority = 'medium';
  }

  const slaHours =
    priority === 'urgent' ? 2 : priority === 'high' ? 6 : priority === 'medium' ? 24 : 48;

  const evidenceRefs = uniqueStrings([
    `planner_cs_tickets:${input.ticket.id}`,
    ...input.evidenceRefs,
  ]);

  const suggestedReply =
    category === 'lead_estimator'
      ? `Terima kasih Bapak/Ibu ${input.ticket.clientName ?? ''}. Tim Froyek telah menerima permintaan estimasi (${input.ticket.ticketNumber}) dan sedang menyiapkan rincian untuk ditinjau pemilik.`
      : `Halo Bapak/Ibu ${input.ticket.clientName ?? ''}, laporan ${input.ticket.ticketNumber} (${input.ticket.subject}) sudah kami catat dengan target tindak lanjut ${slaHours} jam.`;

  return {
    ok: true,
    ticketId: input.ticket.id,
    category,
    priority,
    slaHours,
    suggestedDraftStatus: 'draft',
    suggestedReply: suggestedReply.trim(),
    evidenceRefs,
  };
}
