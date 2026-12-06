import { describe, expect, it } from 'vitest';
import {
  answerInternalStatusQuestion,
  buildReadOnlyClientPortalSnapshot,
  draftClientOutboundMessage,
  triageClientTicketAndEstimatorLead,
  type CsOrgSnapshot,
  type CsQuestionDomain,
} from '@agent-core/csAgent';

const ORG_A = 'org-a8-alpha';
const ORG_B = 'org-a8-beta';
const PROJ_KEMANG = 'proj-kemang-1';
const PROJ_BSD = 'proj-bsd-2';

const RICH_SNAPSHOT: CsOrgSnapshot = {
  projects: [
    { id: PROJ_KEMANG, orgId: ORG_A, name: 'Villa Kemang', clientName: 'Ibu Rina', status: 'active', progressPct: 65 },
    { id: PROJ_BSD, orgId: ORG_A, name: 'Ruko BSD', clientName: 'Pak Budi', status: 'active', progressPct: 40 },
    { id: 'proj-b-secret', orgId: ORG_B, name: 'Proyek Rahasia Org B', clientName: 'Klien B', status: 'active', progressPct: 99 },
  ],
  workItems: [
    { id: 'wi-1', orgId: ORG_A, projectId: PROJ_KEMANG, name: 'Pondasi', status: 'done', progressPct: 100 },
    { id: 'wi-2', orgId: ORG_A, projectId: PROJ_KEMANG, name: 'Struktur Lantai 2', status: 'in_progress', progressPct: 30 },
    { id: 'wi-3', orgId: ORG_A, projectId: PROJ_BSD, name: 'Pekerjaan Tanah', status: 'in_progress', progressPct: 40 },
    { id: 'wi-b-secret', orgId: ORG_B, projectId: 'proj-b-secret', name: 'Rahasia B', status: 'done', progressPct: 100 },
  ],
  cashBalances: [
    { id: 'cash-1', orgId: ORG_A, projectId: PROJ_KEMANG, cashBalanceRupiah: 85_000_000, inflowRupiah: 200_000_000, outflowRupiah: 115_000_000 },
    { id: 'cash-2', orgId: ORG_A, projectId: PROJ_BSD, cashBalanceRupiah: 35_000_000, inflowRupiah: 100_000_000, outflowRupiah: 65_000_000 },
    { id: 'cash-b', orgId: ORG_B, projectId: 'proj-b-secret', cashBalanceRupiah: 999_000_000, inflowRupiah: 999_000_000, outflowRupiah: 0 },
  ],
  receivables: [
    { id: 'ar-1', orgId: ORG_A, projectId: PROJ_KEMANG, partyName: 'Ibu Rina', amountRupiah: 150_000_000, paidRupiah: 100_000_000, status: 'partial' },
    { id: 'ar-2', orgId: ORG_A, projectId: PROJ_BSD, partyName: 'Pak Budi', amountRupiah: 80_000_000, paidRupiah: 0, status: 'unpaid' },
    { id: 'ar-b', orgId: ORG_B, projectId: 'proj-b-secret', partyName: 'Secret', amountRupiah: 500_000_000, paidRupiah: 0, status: 'unpaid' },
  ],
  payables: [
    { id: 'ap-1', orgId: ORG_A, projectId: PROJ_KEMANG, creditorName: 'TB Maju', amountRupiah: 40_000_000, paidRupiah: 15_000_000, status: 'partial' },
    { id: 'ap-2', orgId: ORG_A, projectId: PROJ_BSD, creditorName: 'CV Baja', amountRupiah: 20_000_000, paidRupiah: 0, status: 'unpaid' },
    { id: 'ap-b', orgId: ORG_B, projectId: 'proj-b-secret', creditorName: 'Vendor B', amountRupiah: 700_000_000, paidRupiah: 0, status: 'unpaid' },
  ],
  attendanceRecords: [
    { id: 'att-1', orgId: ORG_A, projectId: PROJ_KEMANG, workerId: 'w-1', workDate: '2026-12-06', type: 'check_in', geofenceStatus: 'inside' },
    { id: 'att-2', orgId: ORG_A, projectId: PROJ_KEMANG, workerId: 'w-2', workDate: '2026-12-06', type: 'check_in', geofenceStatus: 'offsite' },
    { id: 'att-3', orgId: ORG_A, projectId: PROJ_BSD, workerId: 'w-3', workDate: '2026-12-06', type: 'check_in', geofenceStatus: 'inside' },
    { id: 'att-b', orgId: ORG_B, projectId: 'proj-b-secret', workerId: 'w-b', workDate: '2026-12-06', type: 'check_in', geofenceStatus: 'inside' },
  ],
  tickets: [
    {
      id: 'tkt-1',
      orgId: ORG_A,
      projectId: PROJ_KEMANG,
      ticketNumber: 'TKT-001',
      channel: 'portal_web',
      category: 'complaint',
      priority: 'high',
      status: 'open',
      clientName: 'Ibu Rina',
      subject: 'Dinding teras rembes saat hujan',
    },
    {
      id: 'tkt-b',
      orgId: ORG_B,
      projectId: 'proj-b-secret',
      ticketNumber: 'TKT-B-1',
      channel: 'email',
      category: 'complaint',
      priority: 'urgent',
      status: 'open',
      clientName: 'Secret B',
      subject: 'Confidential Org B',
    },
  ],
  anomalies: [
    {
      id: 'anom-1',
      orgId: ORG_A,
      projectId: PROJ_KEMANG,
      sourceTable: 'planner_field_anomalies',
      title: 'Klaim selesai tanpa foto bukti',
      severity: 'high',
      status: 'open',
    },
  ],
};

describe('csAgent: 30 internal status questions with strict evidence_refs & org isolation', () => {
  const queries30: Array<{ question: string; expectedDomain: CsQuestionDomain; projectId?: string }> = [
    // 5 project_progress
    { question: 'Bagaimana progres proyek Villa Kemang hari ini?', expectedDomain: 'project_progress' },
    { question: 'Berapa persen pencapaian Ruko BSD sekarang?', expectedDomain: 'project_progress' },
    { question: 'Status item pekerjaan pondasi dan struktur saat ini?', expectedDomain: 'project_progress', projectId: PROJ_KEMANG },
    { question: 'Cek progress keseluruhan seluruh proyek aktif kita.', expectedDomain: 'project_progress' },
    { question: 'Apakah pekerjaan di Ruko BSD sudah ada yang selesai?', expectedDomain: 'project_progress' },
    // 5 project_cash
    { question: 'Berapa saldo kas proyek Villa Kemang saat ini?', expectedDomain: 'project_cash' },
    { question: 'Cek posisi kas dan pengeluaran Ruko BSD.', expectedDomain: 'project_cash' },
    { question: 'Total uang kas organisasi kita ada berapa?', expectedDomain: 'project_cash' },
    { question: 'Ringkasan dompet proyek untuk Villa Kemang dong.', expectedDomain: 'project_cash' },
    { question: 'Berapa outflow kas yang sudah tercatat?', expectedDomain: 'project_cash' },
    // 5 receivables_ar
    { question: 'Berapa piutang klien Ibu Rina di Villa Kemang?', expectedDomain: 'receivables_ar' },
    { question: 'Tagihan klien mana saja yang belum lunas?', expectedDomain: 'receivables_ar' },
    { question: 'Total invoice klien yang masih terbuka untuk Ruko BSD?', expectedDomain: 'receivables_ar' },
    { question: 'Cek piutang AR semua proyek aktif.', expectedDomain: 'receivables_ar' },
    { question: 'Berapa termin klien yang belum dibayar klien?', expectedDomain: 'receivables_ar' },
    // 5 payables_ap
    { question: 'Berapa hutang vendor untuk Villa Kemang?', expectedDomain: 'payables_ap' },
    { question: 'Daftar utang supplier yang masih aktif berapa totalnya?', expectedDomain: 'payables_ap' },
    { question: 'Cek tagihan vendor proyek Ruko BSD.', expectedDomain: 'payables_ap' },
    { question: 'Total pembayaran vendor AP yang belum beres?', expectedDomain: 'payables_ap' },
    { question: 'Ada berapa hutang supplier kita sekarang?', expectedDomain: 'payables_ap' },
    // 5 team_attendance
    { question: 'Berapa pekerja hadir hari ini di Villa Kemang?', expectedDomain: 'team_attendance' },
    { question: 'Ada tukang yang check-in di luar geofence atau offsite?', expectedDomain: 'team_attendance' },
    { question: 'Cek absen tim lapangan di Ruko BSD.', expectedDomain: 'team_attendance' },
    { question: 'Berapa total pekerja yang sudah absen masuk kerja hari ini?', expectedDomain: 'team_attendance' },
    { question: 'Rekap mandor dan pekerja yang check-in di Villa Kemang?', expectedDomain: 'team_attendance' },
    // 5 open_tickets_or_anomalies
    { question: 'Ada berapa tiket komplain klien yang masih terbuka?', expectedDomain: 'open_tickets_or_anomalies' },
    { question: 'Cek anomali dan kendala operasional di Villa Kemang.', expectedDomain: 'open_tickets_or_anomalies' },
    { question: 'Apakah ada keluhan atau revisi klien yang belum selesai?', expectedDomain: 'open_tickets_or_anomalies' },
    { question: 'Berapa lead estimator maupun tiket aktif saat ini?', expectedDomain: 'open_tickets_or_anomalies' },
    { question: 'Tolong cek masalah dan anomali di semua proyek.', expectedDomain: 'open_tickets_or_anomalies' },
  ];

  it('answers all 30 Indonesian queries accurately with >=1 evidence_refs per fact and blocks Org B data', () => {
    expect(queries30).toHaveLength(30);

    for (const q of queries30) {
      const res = answerInternalStatusQuestion({
        orgId: ORG_A,
        question: q.question,
        projectId: q.projectId,
        snapshot: RICH_SNAPSHOT,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error(`Expected answered for: ${q.question}`);
      expect(res.domain).toBe(q.expectedDomain);
      expect(res.evidenceRefs.length).toBeGreaterThanOrEqual(1);
      expect(res.facts.length).toBeGreaterThanOrEqual(1);
      for (const fact of res.facts) {
        expect(fact.evidenceRefs.length).toBeGreaterThanOrEqual(1);
      }
      // Org B isolation check: none of Org B IDs may ever leak
      expect(JSON.stringify(res)).not.toContain('proj-b-secret');
      expect(JSON.stringify(res)).not.toContain('999,000,000');
      expect(JSON.stringify(res)).not.toContain('999000000');
      expect(res.crossOrgBlockedCount).toBeGreaterThan(0);
    }
  });

  it('returns perlu_data with zero guessed numbers when queried org has no matching data', () => {
    const res = answerInternalStatusQuestion({
      orgId: 'org-empty',
      question: 'Berapa saldo kas proyek kami?',
      snapshot: RICH_SNAPSHOT,
    });

    expect(res.ok).toBe(false);
    expect(res.status).toBe('perlu_data');
    expect(res.facts).toHaveLength(0);
    expect(res.evidenceRefs).toHaveLength(0);
    expect(res.crossOrgBlockedCount).toBeGreaterThan(0);
  });
});

describe('csAgent: read-only client portal, outbound draft safety & triage', () => {
  it('enforces valid/non-revoked/non-expired token and strips all internal financial fields', () => {
    const valid = buildReadOnlyClientPortalSnapshot({
      tokenHash: 'hash-valid',
      nowIso: '2026-12-06T12:00:00Z',
      tokenRecord: {
        id: 'tok-1',
        orgId: ORG_A,
        projectId: PROJ_KEMANG,
        clientName: 'Ibu Rina',
        tokenHash: 'hash-valid',
        allowedSections: ['progress', 'milestones', 'photos'],
        expiresAt: '2026-12-20T00:00:00Z',
      },
      project: RICH_SNAPSHOT.projects![0],
      workItems: RICH_SNAPSHOT.workItems,
      approvedPhotoRefs: ['photos/kemang/week2.jpg'],
    });
    expect(valid.ok).toBe(true);
    if (!valid.ok) throw new Error('expected ok=true');
    expect(valid.readOnly).toBe(true);
    expect(valid.progressPct).toBe(65); // (100+30)/2
    expect(valid.milestones).toHaveLength(2);
    const serialized = JSON.stringify(valid).toLowerCase();
    expect(serialized).not.toContain('rap');
    expect(serialized).not.toContain('margin');
    expect(serialized).not.toContain('kasbon');

    const expired = buildReadOnlyClientPortalSnapshot({
      tokenHash: 'hash-exp',
      nowIso: '2026-12-06T12:00:00Z',
      tokenRecord: {
        id: 'tok-2',
        orgId: ORG_A,
        projectId: PROJ_KEMANG,
        clientName: 'Ibu Rina',
        tokenHash: 'hash-exp',
        allowedSections: ['progress'],
        expiresAt: '2026-12-01T00:00:00Z',
      },
      project: RICH_SNAPSHOT.projects![0],
    });
    expect(expired).toEqual({ ok: false, reason: 'token_expired' });

    const revoked = buildReadOnlyClientPortalSnapshot({
      tokenHash: 'hash-rev',
      nowIso: '2026-12-06T12:00:00Z',
      tokenRecord: {
        id: 'tok-3',
        orgId: ORG_A,
        projectId: PROJ_KEMANG,
        clientName: 'Ibu Rina',
        tokenHash: 'hash-rev',
        allowedSections: ['progress'],
        expiresAt: '2026-12-20T00:00:00Z',
        revokedAt: '2026-12-05T10:00:00Z',
      },
      project: RICH_SNAPSHOT.projects![0],
    });
    expect(revoked).toEqual({ ok: false, reason: 'token_revoked' });

    const wrongOrg = buildReadOnlyClientPortalSnapshot({
      tokenHash: 'hash-orgb',
      nowIso: '2026-12-06T12:00:00Z',
      tokenRecord: {
        id: 'tok-4',
        orgId: ORG_B,
        projectId: PROJ_KEMANG,
        clientName: 'Penyusup',
        tokenHash: 'hash-orgb',
        allowedSections: ['progress'],
        expiresAt: '2026-12-20T00:00:00Z',
      },
      project: RICH_SNAPSHOT.projects![0],
    });
    expect(wrongOrg).toEqual({ ok: false, reason: 'token_scope_mismatch' });
  });

  it('keeps ALL client outbound messages draft even at L3, blocks whatsapp_unofficial, and requires evidenceRefs', () => {
    const quoteL3 = draftClientOutboundMessage({
      orgId: ORG_A,
      channel: 'email',
      recipientLabel: 'rina@client.test',
      draftKind: 'kirim_penawaran_klien',
      bodyText: 'Berikut penawaran renovasi total Rp 250.000.000.',
      amountRupiah: 250_000_000,
      evidenceRefs: ['planner_estimations:est-1'],
      autonomy: 'L3',
      approvalLimitRupiah: 1_000_000_000,
    });
    expect(quoteL3.ok).toBe(true);
    if (!quoteL3.ok) throw new Error('expected ok=true');
    expect(quoteL3.actionStatus).toBe('draft');
    expect(quoteL3.requiresOwnerApproval).toBe(true);
    expect(quoteL3.containsPriceOrQuote).toBe(true);

    const statusUpdateL3 = draftClientOutboundMessage({
      orgId: ORG_A,
      channel: 'portal_web',
      recipientLabel: 'Ibu Rina',
      draftKind: 'status_update',
      bodyText: 'Progres struktur lantai 2 mencapai 30%.',
      evidenceRefs: ['planner_projects:proj-kemang-1'],
      autonomy: 'L3',
      approvalLimitRupiah: 1_000_000_000,
    });
    expect(statusUpdateL3.ok).toBe(true);
    if (!statusUpdateL3.ok) throw new Error('expected ok=true');
    expect(statusUpdateL3.actionStatus).toBe('draft');

    const unofficialWa = draftClientOutboundMessage({
      orgId: ORG_A,
      channel: 'whatsapp_unofficial',
      recipientLabel: '0812xxx',
      draftKind: 'lead_followup',
      bodyText: 'Halo pak',
      evidenceRefs: ['planner_cs_tickets:tkt-1'],
    });
    expect(unofficialWa.ok).toBe(false);
    if (unofficialWa.ok) throw new Error('expected ok=false');
    expect(unofficialWa.errorCode).toBe('kanal_tidak_resmi_dilarang');

    const noEvidence = draftClientOutboundMessage({
      orgId: ORG_A,
      channel: 'email',
      recipientLabel: 'client@test.id',
      draftKind: 'complaint_reply',
      bodyText: 'Kami tindak lanjuti.',
      evidenceRefs: [],
    });
    expect(noEvidence.ok).toBe(false);
    if (noEvidence.ok) throw new Error('expected ok=false');
    expect(noEvidence.errorCode).toBe('perlu_data');
  });

  it('triages urgent complaints and estimator leads with SLA & evidence-grounded draft replies', () => {
    const urgentComplaint = triageClientTicketAndEstimatorLead({
      orgId: ORG_A,
      ticket: {
        id: 'tkt-urg',
        orgId: ORG_A,
        projectId: PROJ_KEMANG,
        ticketNumber: 'TKT-100',
        channel: 'portal_web',
        category: 'status_inquiry',
        priority: 'low',
        status: 'open',
        clientName: 'Ibu Rina',
        subject: 'Atap bocor parah dan pekerjaan harus stop sementara',
      },
      evidenceRefs: ['planner_projects:proj-kemang-1'],
    });
    expect(urgentComplaint.category).toBe('complaint');
    expect(urgentComplaint.priority).toBe('urgent');
    expect(urgentComplaint.slaHours).toBe(2);
    expect(urgentComplaint.suggestedDraftStatus).toBe('draft');

    const lead = triageClientTicketAndEstimatorLead({
      orgId: ORG_A,
      ticket: {
        id: 'tkt-lead',
        orgId: ORG_A,
        ticketNumber: 'TKT-101',
        channel: 'email',
        category: 'status_inquiry',
        priority: 'low',
        status: 'open',
        clientName: 'Pak Hendra',
        subject: 'Minta penawaran RAB bangun rumah 2 lantai',
      },
      evidenceRefs: ['planner_estimations:est-new'],
    });
    expect(lead.category).toBe('lead_estimator');
    expect(lead.priority).toBe('high');
    expect(lead.slaHours).toBe(6);
    expect(lead.evidenceRefs).toContain('planner_cs_tickets:tkt-lead');
  });
});
