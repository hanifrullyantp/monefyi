import type { CreditAccount, RenderQuality } from './types';

export function creditsFor(quality: RenderQuality): number {
  return quality === 'preview' ? 1 : 4;
}

export function spendCredit(account: CreditAccount, quality: RenderQuality, day: string): { ok: true; account: CreditAccount; cost: number } | { ok: false; error: string } {
  const usedToday = account.day === day ? account.usedToday : 0;
  const cost = creditsFor(quality);
  if (usedToday + 1 > account.dailyLimit) return { ok: false, error: 'Batas render harian habis.' };
  if (account.balance < cost) return { ok: false, error: 'Kredit tidak cukup.' };
  return { ok: true, cost, account: { ...account, day, usedToday: usedToday + 1, balance: account.balance - cost } };
}

export function refundCredit(account: CreditAccount, cost: number): CreditAccount {
  return { ...account, balance: account.balance + cost, usedToday: Math.max(0, account.usedToday - 1) };
}
