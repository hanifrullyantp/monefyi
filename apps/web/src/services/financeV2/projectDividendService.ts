import { supabase } from '../../lib/supabase';
import { extraPiutangBeyondContract } from '../../lib/projects/cashIdentity';
import {
  dividendPool,
  emptyDividendConfig,
  parseDividendConfig,
  previewDividend,
  type DividendConfig,
  type DividendPayout,
  type DividendPreviewLine,
} from '../../lib/projects/dividend';
import { toRupiah } from '@domain/journal';
import { orgToday } from '@domain/dates';
import { normalizePartyKey } from '../../lib/financeV2/partyLedger';
import { loadReceivablesByProject, recordReceivablePayment } from './receivableService';
import { loadPayablesByProject } from './payableService';
import { postProjectDividendJournal } from './projectJournalBridge';

export async function loadProjectDividendConfig(projectId: string): Promise<DividendConfig> {
  const { data, error } = await supabase
    .from('planner_projects')
    .select('settings')
    .eq('id', projectId)
    .single();
  if (error) throw new Error(error.message);
  const settings = (data?.settings || {}) as Record<string, unknown>;
  return parseDividendConfig(settings.dividend);
}

export async function saveProjectDividendConfig(
  projectId: string,
  config: DividendConfig,
): Promise<DividendConfig> {
  const { data, error } = await supabase
    .from('planner_projects')
    .select('settings')
    .eq('id', projectId)
    .single();
  if (error) throw new Error(error.message);
  const settings = { ...((data?.settings || {}) as Record<string, unknown>), dividend: config };
  const { error: updErr } = await supabase
    .from('planner_projects')
    .update({ settings })
    .eq('id', projectId);
  if (updErr) throw new Error(updErr.message);
  return config;
}

export async function buildProjectDividendPreview(input: {
  orgId: string;
  projectId: string;
  received: number;
  spent: number;
  contractValue: number;
  config?: DividendConfig;
}): Promise<{
  config: DividendConfig;
  pool: number;
  ownerPiutang: number;
  extraPiutang: number;
  lines: DividendPreviewLine[];
  pctTotal: number;
  cashOut: number;
}> {
  const config = input.config ?? await loadProjectDividendConfig(input.projectId);
  const [recs, pays] = await Promise.all([
    loadReceivablesByProject(input.orgId, input.projectId),
    loadPayablesByProject(input.orgId, input.projectId),
  ]);
  const reservedLiabilities = pays.reduce((s, p) => s + Math.max(0, p.amount - p.paid_amount), 0);
  const totalPiutang = recs.reduce((s, r) => s + Math.max(0, r.amount - r.paid_amount), 0);
  const ownerKeys = new Set(
    config.parties.filter(p => p.isOwner).map(p => normalizePartyKey(p.name)),
  );
  const ownerPiutangByParty: Record<string, number> = {};
  let ownerPiutang = 0;
  for (const rec of recs) {
    const key = normalizePartyKey(rec.debtor_name);
    if (!ownerKeys.has(key)) continue;
    const outstanding = Math.max(0, rec.amount - rec.paid_amount);
    ownerPiutangByParty[key] = (ownerPiutangByParty[key] || 0) + outstanding;
    ownerPiutang += outstanding;
  }
  const extraPiutang = extraPiutangBeyondContract(totalPiutang, input.contractValue, input.received);
  const alreadyPaidCash = config.payouts.reduce((s, p) => s + p.cashPaid, 0);
  const pool = dividendPool({
    received: input.received,
    spent: input.spent,
    totalPiutang,
    ownerPiutang,
    contractValue: input.contractValue,
    alreadyPaidCash,
    reservedLiabilities,
  });
  const preview = previewDividend({
    pool: pool + alreadyPaidCash,
    parties: config.parties,
    ownerPiutangByParty,
    payouts: config.payouts,
  });
  return {
    config,
    pool: pool + alreadyPaidCash,
    ownerPiutang,
    extraPiutang,
    ...preview,
  };
}

export async function recordDividendPayouts(input: {
  orgId: string;
  projectId: string;
  userId: string;
  received: number;
  spent: number;
  contractValue: number;
}): Promise<DividendConfig> {
  const preview = await buildProjectDividendPreview(input);
  if (preview.pctTotal <= 0) throw new Error('Atur persentase pihak dividen terlebih dahulu.');
  if (Math.abs(preview.pctTotal - 100) > 0.05) {
    throw new Error(`Total persentase harus 100% (sekarang ${preview.pctTotal}%).`);
  }

  const recs = await loadReceivablesByProject(input.orgId, input.projectId);
  const today = orgToday();
  const newPayouts: DividendPayout[] = [...preview.config.payouts];

  const totalPlannedCash = preview.lines.reduce((s, l) => s + toRupiah(l.remainingCash), 0);
  if (totalPlannedCash > toRupiah(preview.pool)) {
    throw new Error('Kas proyek tersedia tidak mencukupi untuk pembayaran dividen.');
  }

  for (const line of preview.lines) {
    const cashAmount = toRupiah(line.remainingCash);
    const offsetAmount = toRupiah(line.offsetPiutang);
    if (cashAmount <= 0 && offsetAmount <= 0) continue;
    if (line.alreadyPaid > 0 && cashAmount <= 0) continue;

    let offsetLeft = offsetAmount;
    if (offsetLeft > 0) {
      const ownerRecs = recs.filter(
        r => normalizePartyKey(r.debtor_name) === normalizePartyKey(line.party.name)
          && r.amount > r.paid_amount,
      );
      for (const rec of ownerRecs) {
        if (offsetLeft <= 0) break;
        const take = Math.min(offsetLeft, rec.amount - rec.paid_amount);
        await recordReceivablePayment({
          orgId: input.orgId,
          receivableId: rec.id,
          amount: take,
          notes: `Offset dividen proyek`,
          createdBy: input.userId,
          withJournal: false,
        });
        offsetLeft -= take;
      }
    }

    const payoutId = `pay-${Date.now()}-${line.party.id}`;
    const { cashJournalId, offsetJournalId } = await postProjectDividendJournal({
      orgId: input.orgId,
      projectId: input.projectId,
      partyName: line.party.name,
      cashAmount,
      offsetAmount: offsetAmount > 0 && line.alreadyPaid === 0 ? offsetAmount : 0,
      entryDate: today,
      createdBy: input.userId,
    });

    newPayouts.push({
      id: payoutId,
      partyId: line.party.id,
      partyName: line.party.name,
      shareAmount: toRupiah(line.shareAmount),
      offsetPiutang: offsetAmount,
      cashPaid: cashAmount,
      date: today,
      note: offsetAmount > 0 ? 'Termasuk offset piutang owner' : undefined,
      journalEntryId: cashJournalId ?? undefined,
      offsetJournalEntryId: offsetJournalId ?? undefined,
    });
  }

  return saveProjectDividendConfig(input.projectId, {
    parties: preview.config.parties,
    payouts: newPayouts,
  });
}

export function suggestDefaultParties(names: string[]): DividendConfig {
  const unique = [...new Set(names.map(n => n.trim()).filter(Boolean))];
  if (unique.length === 0) return emptyDividendConfig();
  const sharePct = Math.round((100 / unique.length) * 100) / 100;
  return {
    parties: unique.map((name, i) => ({
      id: `party-${i + 1}`,
      name,
      sharePct: i === unique.length - 1
        ? Math.round((100 - sharePct * (unique.length - 1)) * 100) / 100
        : sharePct,
      isOwner: true,
    })),
    payouts: [],
  };
}
