import type { AnswerResult, StatusEvent } from '@agent-core/answer/types';
import { config } from '../lib/config';
import { supabase } from '../lib/supabase';

export type AskAnswerInput = {
  message: string;
  orgId?: string | null;
  sessionId?: string | null;
  page?: {
    route?: string;
    domain?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    entityLabel?: string | null;
  } | null;
  refs?: Array<{ tipe: string; id: string; nama: string }>;
  historySummary?: string | null;
  recentHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  aiLessons?: Array<{ kind: string; rule: string }>;
  clarificationAnswered?: boolean;
  readOnly?: boolean;
};

export type AskAnswerResponse =
  | { ok: true; result: AnswerResult; traceId: string | null; code?: string }
  | { ok: false; error: string };

function parseSseChunks(
  rawBuffer: string,
  onEvent: (event: string, data: string) => void,
): string {
  const parts = rawBuffer.split(/\r?\n\r?\n/);
  const remainder = parts.pop() ?? '';
  for (const chunk of parts) {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of chunk.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) {
      onEvent(eventName, dataLines.join('\n'));
    }
  }
  return remainder;
}

export async function askAnswerEngine(
  input: AskAnswerInput,
  onStatus?: (ev: StatusEvent) => void,
): Promise<AskAnswerResponse> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess?.session?.access_token;
  if (!token) {
    return { ok: false, error: 'Sesi login belum aktif.' };
  }

  const endpoint = `${config.supabaseUrl.replace(/\/+$/, '')}/functions/v1/planner-ai-answer`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 32_000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: config.supabaseAnonKey,
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        message: input.message,
        org_id: input.orgId || undefined,
        session_id: input.sessionId || undefined,
        page: input.page || undefined,
        refs: input.refs || [],
        history_summary: input.historySummary || undefined,
        recent_history: input.recentHistory?.length ? input.recentHistory.slice(-8) : undefined,
        ai_lessons: input.aiLessons?.length ? input.aiLessons.slice(0, 8) : undefined,
        clarification_answered: Boolean(input.clarificationAnswered),
        read_only: Boolean(input.readOnly),
        stream: true,
      }),
    });

    if (!resp.ok) {
      const payload = (await resp.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: payload.error || `Gagal menghubungi mesin jawab (HTTP ${resp.status}).` };
    }

    const ct = resp.headers.get('content-type') ?? '';
    if (!ct.includes('text/event-stream') || !resp.body) {
      const payload = (await resp.json().catch(() => null)) as (AnswerResult & { trace_id?: string | null; code?: string }) | null;
      if (!payload) return { ok: false, error: 'Respons mesin jawab tidak lengkap.' };
      return { ok: true, result: payload, traceId: payload.trace_id ?? null, code: payload.code };
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const holder: { payload: (AnswerResult & { trace_id?: string | null; code?: string }) | null } = {
      payload: null,
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = parseSseChunks(buffer, (evName, dataStr) => {
        try {
          const parsed = JSON.parse(dataStr);
          if (evName === 'status') {
            onStatus?.(parsed as StatusEvent);
          } else if (evName === 'hasil') {
            holder.payload = parsed as AnswerResult & { trace_id?: string | null; code?: string };
          }
        } catch {
          // Abaikan potongan rusak
        }
      });
    }

    if (buffer.trim()) {
      parseSseChunks(buffer + '\n\n', (evName, dataStr) => {
        try {
          const parsed = JSON.parse(dataStr);
          if (evName === 'hasil') holder.payload = parsed as AnswerResult & { trace_id?: string | null; code?: string };
        } catch {
          // noop
        }
      });
    }

    const finalPayload = holder.payload;
    if (!finalPayload) {
      return { ok: false, error: 'Aliran respons mesin jawab terputus.' };
    }

    return {
      ok: true,
      result: finalPayload,
      traceId: finalPayload.trace_id ?? null,
      code: finalPayload.code,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Koneksi ke mesin jawab terganggu.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendAnswerFeedback(traceId: string, rating: 'up' | 'down'): Promise<void> {
  if (!traceId) return;
  try {
    await supabase
      .from('planner_ai_answer_traces')
      .update({ feedback: rating })
      .eq('id', traceId);
  } catch {
    // Best-effort feedback sync
  }
}
