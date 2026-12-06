import { describe, expect, it } from 'vitest';
import {
  createStubChannelProvider,
  evaluateOutboxDispatch,
  isInQuietHours,
  nextNonQuietIso,
  type ProactiveBudgetPolicy,
} from '@agent-core/channelOutbox';
import { detectFieldAnomalies } from '@agent-core/fieldAnomalies';
import {
  applyFieldReply,
  buildVoiceConfirmationCard,
  followUpFor,
  interpretVoiceTranscript,
  shouldAskField,
  type FieldProfile,
  type OpenQuestion,
} from '@agent-core/fieldProgress';
import { commitProgressUpdate, prepareProgressUpdate } from '@agent-core/prepare';
import { parseWhiteboardPhoto } from '@agent-core/whiteboardIntake';

const BUDGET: ProactiveBudgetPolicy = {
  maxQuestionsPerPersonPerDay: 2,
  quietStartHour: 21,
  quietEndHour: 7,
  killSwitchEnabled: false,
  timezone: 'Asia/Jakarta',
};

const FIELD_PROFILE: FieldProfile = {
  timezone: 'Asia/Jakarta',
  policies: [
    { key: 'jam_tanya_progres', domain: 'proyek', value: 16 },
    { key: 'batas_balasan_menit', domain: 'proyek', value: 120 },
  ],
  projectLeads: [{ projectLabel: 'Rumah Pak Budi', personLabel: 'Mandor Agus' }],
};

describe('A4 Agen Proyek & Loop Lapangan Telegram', () => {
  it('simulasi 7 hari x 1 proyek x 3 pekerja: jadwal, wajib foto selesai, pengingat->eskalasi, suara, jam tenang, & batas kuota', () => {
    const projectId = 'proj-a4-1';
    const projectName = 'Rumah Pak Budi';

    // Hari 1 (16:00 WIB = 09:00 UTC): tanya progres diizinkan keluar, klaim selesai tanpa foto ditolak
    const day1AskTime = new Date('2026-12-01T09:00:00.000Z');
    const shouldAsk = shouldAskField(FIELD_PROFILE, projectName, day1AskTime, null);
    expect(shouldAsk.ask).toBe(true);
    const dispatchDay1 = evaluateOutboxDispatch({
      channel: 'telegram',
      recipientId: 'chat-agus',
      sentTodayToRecipient: 0,
      budget: BUDGET,
      now: day1AskTime,
    });
    expect(dispatchDay1.status).toBe('send_now');

    const qAgus: OpenQuestion = {
      projectId,
      projectLabel: projectName,
      stageLabel: 'Pasang bata',
      askedAt: day1AskTime.getTime(),
      reminded: false,
      status: 'menunggu',
      answer: null,
      note: '',
      photoPath: null,
    };
    const noPhotoReply = applyFieldReply(qAgus, 'Selesai', false, false);
    expect(noPhotoReply.next).toBe('minta_foto');
    expect(noPhotoReply.question.status).toBe('perlu_foto');

    const blockedPrep = prepareProgressUpdate({
      projectId,
      workItemId: 'wi-1',
      stage: 'selesai',
      now: day1AskTime.getTime(),
    });
    expect(blockedPrep.ok).toBe(false);

    // Hari 2: kirim foto bukti -> prepare & commit sukses
    const day2ReplyTime = Date.parse('2026-12-02T09:15:00.000Z');
    const qAgusWithPhoto: OpenQuestion = {
      ...noPhotoReply.question,
      photoPath: 'projects/proj-a4-1/2026-12-02/bukti.jpg',
    };
    const withPhotoReply = applyFieldReply(qAgusWithPhoto, 'Selesai', true, false);
    expect(withPhotoReply.next).toBe('prepare');

    const prepOk = prepareProgressUpdate({
      projectId,
      workItemId: 'wi-1',
      stage: 'selesai',
      photoPath: qAgusWithPhoto.photoPath!,
      now: day2ReplyTime,
    });
    expect(prepOk.ok).toBe(true);
    if (prepOk.ok) {
      const committed = commitProgressUpdate({
        prepareToken: prepOk.token,
        idempotencyKey: 'idem-day2-wi1',
        now: day2ReplyTime + 1000,
      });
      expect(committed.ok).toBe(true);
    }

    // Hari 3: Tukang Budi diam melewati batas 120 menit -> pengingat -> eskalasi pemilik
    const qBudiAskAt = Date.parse('2026-12-03T09:00:00.000Z');
    const qBudi: OpenQuestion = {
      projectId,
      projectLabel: projectName,
      stageLabel: 'Plester dinding',
      askedAt: qBudiAskAt,
      reminded: false,
      status: 'menunggu',
      answer: null,
      note: '',
      photoPath: null,
    };
    expect(followUpFor(qBudi, FIELD_PROFILE, qBudiAskAt + 125 * 60_000)).toBe('remind');
    expect(followUpFor({ ...qBudi, reminded: true }, FIELD_PROFILE, qBudiAskAt + 130 * 60_000)).toBe('notify_owner');

    // Hari 4: Tukang Candra kirim voice note -> kartu konfirmasi (tidak auto-commit) & voicePath terpisah dari photoPath
    const voiceParsed = interpretVoiceTranscript('pasang keramik baru 50 persen');
    expect(voiceParsed.stage).toBe('belum');
    expect(voiceParsed.progressPct).toBe(50);

    const cardPartial = buildVoiceConfirmationCard({
      projectId,
      projectLabel: projectName,
      workItemId: 'wi-3',
      stageLabel: 'Pasang keramik',
      voicePath: 'org-1/projects/proj-a4-1/2026-12-04/voice-401',
      photoPath: null,
      transcript: 'pasang keramik baru 50 persen',
    });
    expect(cardPartial.needsConfirmation).toBe(true);
    expect(cardPartial.needsPhoto).toBe(false);
    expect(cardPartial.voicePath).toContain('voice-401');
    expect(cardPartial.photoPath).toBeNull();

    const cardFinishNoPhoto = buildVoiceConfirmationCard({
      projectId,
      projectLabel: projectName,
      workItemId: 'wi-4',
      stageLabel: 'Pengecatan',
      voicePath: 'org-1/projects/proj-a4-1/2026-12-04/voice-402',
      photoPath: null,
      transcript: 'pekerjaan pengecatan sudah selesai',
    });
    expect(cardFinishNoPhoto.stage).toBe('selesai');
    expect(cardFinishNoPhoto.needsPhoto).toBe(true);

    // Hari 5 (22:15 WIB = 15:15 UTC): jam tenang menunda pengiriman
    const quietNow = new Date('2026-12-05T15:15:00.000Z');
    expect(isInQuietHours(22, 21, 7)).toBe(true);
    expect(isInQuietHours(16, 21, 7)).toBe(false);
    const deferred = evaluateOutboxDispatch({
      channel: 'telegram',
      recipientId: 'chat-agus',
      sentTodayToRecipient: 0,
      budget: BUDGET,
      now: quietNow,
    });
    expect(deferred.status).toBe('defer_quiet_hours');
    if (deferred.status === 'defer_quiet_hours') {
      const resumed = new Date(deferred.deferUntilIso);
      expect(resumed.getTime()).toBeGreaterThan(quietNow.getTime());
      expect(nextNonQuietIso(new Date('2026-12-05T09:00:00.000Z'), 'Asia/Jakarta', 21, 7)).toBe(
        '2026-12-05T09:00:00.000Z',
      );
    }

    // Hari 6: batas harian per penerima & kill switch memblokir antrean keluar
    const capBlocked = evaluateOutboxDispatch({
      channel: 'telegram',
      recipientId: 'chat-budi',
      sentTodayToRecipient: 2,
      budget: BUDGET,
      now: new Date('2026-12-06T09:00:00.000Z'),
    });
    expect(capBlocked.status).toBe('blocked');
    if (capBlocked.status === 'blocked') expect(capBlocked.error.code).toBe('batas_pertanyaan_harian');

    const killBlocked = evaluateOutboxDispatch({
      channel: 'telegram',
      recipientId: 'chat-budi',
      sentTodayToRecipient: 0,
      budget: { ...BUDGET, killSwitchEnabled: true },
      now: new Date('2026-12-06T09:00:00.000Z'),
    });
    expect(killBlocked.status).toBe('blocked');
    if (killBlocked.status === 'blocked') expect(killBlocked.error.code).toBe('kill_switch');

    // Hari 7: adapter whatsapp_cloud & in_app_push hanya antre tanpa mengirim WA tidak resmi
    const waDecision = evaluateOutboxDispatch({
      channel: 'whatsapp_cloud',
      recipientId: '628123456789',
      sentTodayToRecipient: 0,
      budget: BUDGET,
      now: new Date('2026-12-07T09:00:00.000Z'),
      isOfficialWhatsAppApproved: false,
    });
    expect(waDecision.status).toBe('queued_adapter_unconfigured');

    const pushDecision = evaluateOutboxDispatch({
      channel: 'in_app_push',
      recipientId: 'user-3',
      sentTodayToRecipient: 0,
      budget: BUDGET,
      now: new Date('2026-12-07T09:00:00.000Z'),
    });
    expect(pushDecision.status).toBe('queued_adapter_unconfigured');

    const stubQueue: Array<{ chatId: string; text: string }> = [];
    const stubWa = createStubChannelProvider('whatsapp_cloud', stubQueue);
    expect(stubWa.status().configured).toBe(false);
  });

  it('papan tulis menerima foto manusia ber-confidence >= 0.6, minta konfirmasi bila buram, & menolak CCTV', () => {
    const clear = parseWhiteboardPhoto({
      source: 'human_photo',
      photoPath: 'projects/proj-1/2026-12-06/papan-pagi.jpg',
      projectId: 'proj-1',
      extractedText: '- Pasang Bata : selesai | Agus\n- Plester Dinding : 50% | Budi',
      ocrConfidence: 0.9,
      submittedBy: 'Mandor Agus',
      submittedAt: '2026-12-06T08:00:00+07:00',
    });
    expect(clear.ok).toBe(true);
    if (clear.ok) {
      expect(clear.status).toBe('siap_draft_progres');
      expect(clear.confidence).toBeGreaterThanOrEqual(0.6);
      expect(clear.items).toHaveLength(2);
      expect(clear.items[0].stage).toBe('selesai');
      expect(clear.items[1].progressPct).toBe(50);
      expect(clear.evidenceRef.table).toBe('planner_channel_questions');
    }

    const blurry = parseWhiteboardPhoto({
      source: 'human_photo',
      photoPath: 'projects/proj-1/2026-12-06/papan-buram.jpg',
      projectId: 'proj-1',
      extractedText: 'tulisan kabur ...',
      ocrConfidence: 0.42,
      submittedBy: 'Mandor Agus',
      submittedAt: '2026-12-06T08:10:00+07:00',
    });
    expect(blurry.ok).toBe(true);
    if (blurry.ok) {
      expect(blurry.status).toBe('perlu_konfirmasi_manusia');
      expect(blurry.confidence).toBeLessThan(0.6);
      expect(blurry.question).toContain('kepercayaan < 60%');
    }

    const cctv = parseWhiteboardPhoto({
      source: 'cctv',
      photoPath: 'cam-1/frame.jpg',
      projectId: 'proj-1',
      extractedText: 'Pemasangan Rangka : 40%',
      submittedBy: 'cam-bot',
      submittedAt: '2026-12-06T08:15:00+07:00',
    });
    expect(cctv.ok).toBe(false);
    if (!cctv.ok) {
      expect(cctv.error.code).toBe('cctv_dilarang_kebijakan_privasi');
    }
  });

  it('katalog 5 anomali lapangan menghasilkan temuan akurat dengan evidence_refs wajib', () => {
    const findings = detectFieldAnomalies({
      projectId: 'proj-anom-1',
      rapTotalRupiah: 100_000_000,
      realizedCostRupiah: 80_000_000, // 80% terserap vs rata-rata fisik 35% -> gap 45% (critical)
      costRefs: ['cost-1', 'cost-2'],
      attendanceRefs: ['att-1'],
      workItems: [
        {
          id: 'wi-no-photo',
          name: 'Pondasi',
          previousPct: 80,
          reportedPct: 100,
          stage: 'selesai',
          photoPath: null,
          periodCostDelta: 5_000_000,
          periodAttendanceCount: 3,
        },
        {
          id: 'wi-jump',
          name: 'Dinding Bata',
          previousPct: 10,
          reportedPct: 50,
          stage: 'mulai',
          photoPath: 'projects/proj-anom-1/dinding.jpg',
          periodCostDelta: 0,
          periodAttendanceCount: 0,
        },
        {
          id: 'wi-regress',
          name: 'Atap Baja',
          previousPct: 40,
          reportedPct: 25,
          stage: 'mulai',
          photoPath: null,
          note: 'update sore',
          periodCostDelta: 1_000_000,
          periodAttendanceCount: 2,
        },
        {
          id: 'wi-normal-low',
          name: 'Finishing',
          previousPct: 0,
          reportedPct: 0,
          stage: 'belum',
          photoPath: null,
          periodCostDelta: 0,
          periodAttendanceCount: 0,
        },
      ],
      overdueQuestions: [
        {
          id: 'q-sla-1',
          stageLabel: 'Plester',
          personLabel: 'Tukang Budi',
          reminded: true,
          overdueMinutes: 45,
        },
      ],
    });

    const codes = findings.map((f) => f.code);
    expect(codes).toContain('selesai_tanpa_foto');
    expect(codes).toContain('lonjakan_progres_tanpa_biaya_sdm');
    expect(codes).toContain('progres_mundur');
    expect(codes).toContain('tidak_menjawab_sla');
    expect(codes).toContain('deviasi_rap_progres');

    const rapFinding = findings.find((f) => f.code === 'deviasi_rap_progres');
    expect(rapFinding?.severity).toBe('critical');
    expect(rapFinding?.impactRupiah).toBeGreaterThan(0);

    for (const item of findings) {
      expect(item.evidenceRefs.length).toBeGreaterThanOrEqual(1);
    }
  });
});
