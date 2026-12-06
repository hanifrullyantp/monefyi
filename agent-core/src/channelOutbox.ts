import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';
import type { OutboundMessage, ParsedUpdate } from './channelProvider.ts';
import { parseTelegramUpdate } from './channelProvider.ts';

export type ChannelKind = 'telegram' | 'whatsapp_cloud' | 'in_app_push';

export type ProactiveBudgetPolicy = {
  maxQuestionsPerPersonPerDay: number;
  quietStartHour: number;
  quietEndHour: number;
  killSwitchEnabled: boolean;
  timezone: string;
};

export type OutboxStatus =
  | 'pending'
  | 'deferred_quiet_hours'
  | 'queued_adapter_unconfigured'
  | 'sent'
  | 'failed'
  | 'cancelled';

export type OutboxDecision =
  | { status: 'send_now' }
  | { status: 'defer_quiet_hours'; deferUntilIso: string; reason: string }
  | { status: 'queued_adapter_unconfigured'; reason: string }
  | { status: 'blocked'; error: StructuredError };

function localHourInZone(now: Date, timeZone: string): number {
  try {
    const part = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .find((item) => item.type === 'hour')?.value;
    const parsed = Number(part ?? '0');
    return Number.isFinite(parsed) ? parsed % 24 : 0;
  } catch {
    return localHourInZone(now, 'Asia/Jakarta');
  }
}

export function isInQuietHours(localHour: number, quietStartHour: number, quietEndHour: number): boolean {
  const hour = ((Math.trunc(localHour) % 24) + 24) % 24;
  const start = ((Math.trunc(quietStartHour) % 24) + 24) % 24;
  const end = ((Math.trunc(quietEndHour) % 24) + 24) % 24;
  if (start === end) return false;
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

export function nextNonQuietIso(
  now: Date,
  timeZone: string,
  quietStartHour: number,
  quietEndHour: number,
): string {
  const tz = timeZone || 'Asia/Jakarta';
  if (!isInQuietHours(localHourInZone(now, tz), quietStartHour, quietEndHour)) {
    return now.toISOString();
  }
  // Langkah per 1 jam penuh berikutnya sampai keluar dari jam tenang
  const topOfNextHour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  for (let offset = 0; offset < 25; offset += 1) {
    const candidate = new Date(topOfNextHour.getTime() + offset * 3_600_000);
    if (!isInQuietHours(localHourInZone(candidate, tz), quietStartHour, quietEndHour)) {
      return candidate.toISOString();
    }
  }
  return new Date(now.getTime() + 12 * 3_600_000).toISOString();
}

export function evaluateOutboxDispatch(input: {
  channel: ChannelKind;
  recipientId: string;
  sentTodayToRecipient: number;
  budget: ProactiveBudgetPolicy;
  now: Date;
  isOfficialWhatsAppApproved?: boolean;
}): OutboxDecision {
  if (input.budget.killSwitchEnabled) {
    return {
      status: 'blocked',
      error: structuredError('kill_switch', 'Agen organisasi ini dimatikan pemilik.', []),
    };
  }
  if (!input.recipientId.trim()) {
    return {
      status: 'blocked',
      error: structuredError('penerima_kosong', 'Id penerima pesan proaktif kosong.', []),
    };
  }
  const maxPerDay = Math.max(0, Math.trunc(input.budget.maxQuestionsPerPersonPerDay));
  if (input.sentTodayToRecipient >= maxPerDay) {
    return {
      status: 'blocked',
      error: structuredError(
        'batas_pertanyaan_harian',
        `Batas ${maxPerDay} pertanyaan proaktif hari ini untuk penerima sudah tercapai.`,
        [],
      ),
    };
  }
  if (input.channel === 'whatsapp_cloud' && !input.isOfficialWhatsAppApproved) {
    return {
      status: 'queued_adapter_unconfigured',
      reason: 'WhatsApp resmi belum diaktifkan oleh pemilik; masuk antrean adapter keluar.',
    };
  }
  if (input.channel === 'in_app_push') {
    return {
      status: 'queued_adapter_unconfigured',
      reason: 'Adapter push in-app siap antrean.',
    };
  }
  const hour = localHourInZone(input.now, input.budget.timezone);
  if (isInQuietHours(hour, input.budget.quietStartHour, input.budget.quietEndHour)) {
    return {
      status: 'defer_quiet_hours',
      deferUntilIso: nextNonQuietIso(
        input.now,
        input.budget.timezone,
        input.budget.quietStartHour,
        input.budget.quietEndHour,
      ),
      reason: 'Di dalam jam tenang organisasi.',
    };
  }
  return { status: 'send_now' };
}

export type StubChannelProvider = {
  id: 'whatsapp_cloud' | 'in_app_push';
  send(message: OutboundMessage): Promise<{ ok: true; queued: true }>;
  parseUpdate(body: unknown): ParsedUpdate | null;
  status(): { provider: 'whatsapp_cloud' | 'in_app_push'; configured: false; outboxCount: number };
};

export function createStubChannelProvider(
  kind: 'whatsapp_cloud' | 'in_app_push',
  queue: OutboundMessage[] = [],
): StubChannelProvider {
  return {
    id: kind,
    async send(message) {
      queue.push(message);
      return { ok: true, queued: true };
    },
    parseUpdate: parseTelegramUpdate,
    status: () => ({ provider: kind, configured: false, outboxCount: queue.length }),
  };
}
