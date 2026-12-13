'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Columns,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode,
  FolderOpen,
  Grid,
  HardDrive,
  Layers,
  Link2,
  ListFilter,
  Lock,
  Play,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  X,
  Zap,
} from 'lucide-react';

type PlatformKey = 'tiktok' | 'youtube' | 'instagram' | 'facebook';
type JobStatus = 'published' | 'scheduled_remote' | 'queued' | 'failed';
type SubTabId = 'akun' | 'drive' | 'riset' | 'studio' | 'jadwal' | 'analitik';
type ScheduleViewMode = 'calendar' | 'weekly_grid' | 'kanban' | 'queue_log';

interface AccountItem {
  id: string;
  platform: PlatformKey;
  platformName: string;
  badgeCls: string;
  handle: string;
  label: string;
  authMode: 'official_api' | 'studio_session';
  status: 'connected' | 'expiring_soon' | 'needs_reauth';
  oauthConnected: boolean;
  expiresText: string;
  quotaUsed: number;
  quotaMax: number;
}

interface TrendItem {
  id: string;
  platform: PlatformKey;
  period: '7d' | '30d';
  angle: string;
  hook: string;
  formatPattern: string;
  views: string;
  retention: string;
  er: string;
  hashtags: string[];
  source: string;
}

interface VideoBeat {
  sec: number;
  text: string;
}

interface VideoAsset {
  id: string;
  filename: string;
  judul: string;
  urutanVideo: number;
  urutanKlip: number;
  wave: number;
  angle: string;
  duration: number;
  resolution: string;
  coverSecond: number;
  coverHeadline: string;
  uiCardMetric: string;
  uiCardSub: string;
  beats: VideoBeat[];
  status: 'ready' | 'draft';
  audit: {
    safeZone45: boolean;
    margin80px: boolean;
    palette3Color: boolean;
    kinetic3to5Words: boolean;
    beatEvery3s: boolean;
  };
  captions: Record<PlatformKey, string>;
  allowDuetStitch: boolean;
  igShareToFeed: boolean;
  ytNotForKids: boolean;
}

interface ScheduleJob {
  id: string;
  date: string;
  slot: string;
  videoCode: string;
  videoTitle: string;
  wave: number;
  platforms: PlatformKey[];
  publishMode: 'Official API' | 'Browser Studio';
  status: JobStatus;
  retryCount: number;
  errorMsg?: string;
  sha256: string;
  externalUrl: string;
}

const DAILY_WIB_SLOTS = ['07:30', '11:30', '15:30', '18:30', '20:30'] as const;

const FROYEK_7_ANGLES = [
  '1. RAB & HPP Anti-Boncos',
  '2. Denah & 3D Rumah AI',
  '3. Catat Realisasi via WA',
  '4. Talangan & Hutang Mandor',
  '5. Opname & Kurva Progres',
  '6. Audit Kas & Piutang',
  '7. Koordinasi Tukang Lapangan',
] as const;

const DRIVE_FOLDER_RULES = [
  {
    folder: '/01_INBOX_RAW/',
    role: 'Dropzone Utama',
    desc: 'Taruh pasangan file video (.mp4) + metadata AI (.froyek.json). Worker MCP memindai folder ini tiap 5 menit.',
    badge: 'Auto-Scan',
  },
  {
    folder: '/02_READY_VALIDATED/',
    role: 'Lulus Audit 6-Titik',
    desc: 'Otomatis dipindahkan ke sini jika resolusi 1080x1920, format nama baku, dan 0 kata overclaim.',
    badge: 'Siap Jadwal',
  },
  {
    folder: '/03_SCHEDULED_QUEUE/',
    role: 'Terjadwal Slot WIB',
    desc: 'File yang sudah dikunci ke salah satu dari 5 slot harian WIB (07:30, 11:30, 15:30, 18:30, 20:30).',
    badge: 'Locked SHA-256',
  },
  {
    folder: '/04_PUBLISHED_ARCHIVE/',
    role: 'Arsip Tayang (/YYYY-MM/)',
    desc: 'Menyimpan master MP4 yang sudah tayang beserta bukti external_post_id dari 4 platform.',
    badge: 'Arsip Permanen',
  },
  {
    folder: '/05_NEEDS_FIX/',
    role: 'Tertahan Guardrail',
    desc: 'File yang salah penamaan atau mengandung overclaim dipindah ke sini lengkap dengan catatan revisi.',
    badge: 'Karantina',
  },
];

const OVERCLAIM_RULES = [
  { regex: /auto\s*kaya/gi, bad: 'auto kaya', fix: 'margin proyek lebih terukur' },
  {
    regex: /100%\s*otomatis\s*tanpa\s*cek/gi,
    bad: '100% otomatis tanpa cek',
    fix: 'dirapikan AI otomatis dengan persetujuan Anda',
  },
  {
    regex: /jaminan\s*pasti\s*untung/gi,
    bad: 'jaminan pasti untung',
    fix: 'membantu mencegah kebocoran biaya sejak awal',
  },
  {
    regex: /anti\s*rugi(\s*selamanya)?/gi,
    bad: 'anti rugi selamanya',
    fix: 'lebih aman dari selisih RAB lapangan',
  },
];

const MCP_TOOLS_CATALOG = [
  {
    name: 'content_sync_google_drive',
    desc: 'Scan Google Drive /01_INBOX_RAW/, validasi .mp4 + .froyek.json & ingest ke Studio',
    sampleArgs: '{ "driveFolderId": "1FroyekHub2026Master", "strictSchema": true }',
    sampleResult: '{"ok":true,"scanned_pairs":4,"valid_ingested":4,"quarantined":0,"ai_tokens_used":0}',
  },
  {
    name: 'content_research_trends',
    desc: 'Scrape tren keyword, hashtag & kompetitor TikTok/YT/IG/FB',
    sampleArgs: '{ "query": "#rabrumah", "platforms": ["tiktok","youtube"], "days": 7 }',
    sampleResult: '{"ok":true,"items_found":18,"top_er":"10.4%","top_hook":"Baru sadar proyek boncos pas bangunan 80%?"}',
  },
  {
    name: 'content_modify_and_validate',
    desc: 'Audit Safe Zone 4:5, margin 80px, burn cover FFmpeg & lint anti-overclaim',
    sampleArgs: '{ "code": "rab_bocor_001_0.mp4", "checkSafeZone": true }',
    sampleResult: '{"safe_zone_4_5":true,"margin_80px":true,"overclaim_hits":0,"status":"READY"}',
  },
  {
    name: 'content_schedule_batch',
    desc: 'Distribusi otomatis ke 5 slot WIB harian dengan kunci SHA-256 idempoten',
    sampleArgs: '{ "date": "2026-12-14", "slots": ["07:30","11:30","15:30","18:30","20:30"] }',
    sampleResult: '{"scheduled_jobs":20,"conflicts":0,"timezone":"Asia/Jakarta"}',
  },
  {
    name: 'content_publish_now',
    desc: 'Eksekusi upload deterministik ke TikTok v2, YT v3 & Meta Graph Reels',
    sampleArgs: '{ "publishId": "pub-20261214-01", "mode": "official_api" }',
    sampleResult: '{"ok":true,"external_id":"744899201182","latency_ms":3120,"ai_tokens_used":0}',
  },
  {
    name: 'content_sync_analytics',
    desc: 'Tarik views, retensi 3 detik, watch time, saves & klik profil 4 platform',
    sampleArgs: '{ "windowDays": 14 }',
    sampleResult: '{"synced_posts":68,"total_views":1482900,"avg_retention_pct":66.4}',
  },
];

const DEFAULT_SIDECAR_JSON = JSON.stringify(
  {
    schema_version: 'froyek.content.v1',
    filename: 'selisih_besi_beton_009_0.mp4',
    wave: 2,
    angle: '1. RAB & HPP Anti-Boncos',
    title: 'Cara Cek Selisih Volume Besi Beton Sebelum Cor Dimulai',
    duration_sec: 34,
    cover_second: 6,
    cover_headline: 'CEK VOLUME BESI SEBELUM COR',
    ui_card_metric: '☑ Besi D13 Terverifikasi di Pos RAP',
    ui_card_sub: 'Selisih Pagu vs Belanja: Rp 0',
    preferred_slot_wib: '11:30',
    beats: [
      { sec: 0, text: 'Besi Datang Langsung Cor?' },
      { sec: 6, text: 'Cek Jumlah Batang & Diameter' },
      { sec: 13, text: 'Cocokkan Surat Jalan ke RAP' },
      { sec: 21, text: 'Catat Realisasi via Chat WA' },
      { sec: 28, text: 'Margin Proyek Tetap Aman' },
    ],
    captions: {
      tiktok:
        'Sebelum pengecoran dimulai, biasakan cocokkan surat jalan besi beton dengan volume di pos RAP proyek. #froyek #kontraktorindonesia #rabrumah #proyekbangunan',
      youtube: 'Cara Cek Volume Besi Beton dengan Pos RAP Sebelum Cor #Shorts',
      instagram:
        'Selisih beberapa batang besi di tiap tahap pengecoran bisa menggerus margin proyek.\n\n#froyek #manajemenproyek #tekniksipil #kontraktorrumah',
      facebook:
        'Langkah praktis mencocokkan pengiriman material besi beton dengan anggaran RAP harian di Froyek.',
    },
  },
  null,
  2
);

function buildStandardAiPrompt(params: {
  topicSlug: string;
  seqNum: number;
  wave: number;
  angle: string;
  rawIdea: string;
}): string {
  const paddedSeq = String(params.seqNum || 9).padStart(3, '0');
  const cleanSlug =
    String(params.topicSlug || 'kontrol_rab_proyek')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'kontrol_rab_proyek';
  const targetMp4 = `${cleanSlug}_${paddedSeq}_0.mp4`;
  const targetJson = `${cleanSlug}_${paddedSeq}_0.froyek.json`;

  return `Kamu adalah Content Architect Froyek (platform manajemen proyek, RAB/RAP, & keuangan kontraktor Indonesia).
Buatkan 1 file metadata sidecar JSON yang 100% patuh skema "froyek.content.v1" untuk disimpan di Google Drive bersama video "${targetMp4}".
Berikan output HANYA berupa JSON valid untuk file "${targetJson}" tanpa teks tambahan di luar JSON.

KONTEKS KONTEN:
- Kasus Lapangan: ${params.rawIdea}
- Angle Resmi: "${params.angle}"
- Gelombang (Wave): ${params.wave}
- Durasi Target: 30-38 detik (1080x1920, teks aman di Safe Zone 4:5 margin 80px)

ATURAN BAKU WAJIB:
1. "filename" WAJIB persis "${targetMp4}".
2. "beats" berisi 5-6 teks kinetik (maksimal 3-5 kata per beat).
3. DILARANG memakai kata overclaim: "auto kaya", "100% otomatis tanpa cek", "jaminan pasti untung", "anti rugi selamanya".
4. "captions.youtube" WAJIB <= 100 karakter dan diakhiri "#Shorts".
5. "preferred_slot_wib" pilih satu dari: "07:30", "11:30", "15:30", "18:30", "20:30".`;
}

function parseStrictFilename(raw: string) {
  const trimmed = String(raw || '').trim().replace(/\.mp4$/i, '');
  const m = trimmed.match(/^([a-zA-Z0-9_-]+)_(\d+)_(\d+)$/);
  if (!m) {
    const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'konten_froyek';
    return {
      validPattern: false,
      filename: `${slug}_001_0.mp4`,
      judul: trimmed.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Konten Baru Froyek',
      urutanVideo: 1,
      urutanKlip: 0,
      wave: 2,
    };
  }
  const seq = Number(m[2]);
  const clip = Number(m[3]);
  const wave = seq <= 50 ? 1 : seq <= 100 ? 2 : 3;
  return {
    validPattern: true,
    filename: `${m[1].toLowerCase()}_${String(seq).padStart(3, '0')}_${clip}.mp4`,
    judul: m[1].replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    urutanVideo: seq,
    urutanKlip: clip,
    wave,
  };
}

const INITIAL_ACCOUNTS: AccountItem[] = [
  {
    id: 'acc-tt-main',
    platform: 'tiktok',
    platformName: 'TikTok',
    badgeCls: 'bg-slate-900 text-white',
    handle: '@froyek.id',
    label: 'Akun Utama Brand Froyek',
    authMode: 'official_api',
    status: 'connected',
    oauthConnected: true,
    expiresText: '28 hari lagi',
    quotaUsed: 5,
    quotaMax: 15,
  },
  {
    id: 'acc-yt-main',
    platform: 'youtube',
    platformName: 'YouTube Shorts',
    badgeCls: 'bg-rose-600 text-white',
    handle: '@FroyekOfficial',
    label: 'Channel Resmi Shorts & Tutorial',
    authMode: 'official_api',
    status: 'connected',
    oauthConnected: true,
    expiresText: 'Refresh Token Otomatis',
    quotaUsed: 5,
    quotaMax: 12,
  },
  {
    id: 'acc-ig-main',
    platform: 'instagram',
    platformName: 'Instagram Reels',
    badgeCls: 'bg-pink-600 text-white',
    handle: '@froyek.official',
    label: 'IG Business Konstruksi & Interior',
    authMode: 'official_api',
    status: 'expiring_soon',
    oauthConnected: true,
    expiresText: '3 hari lagi',
    quotaUsed: 5,
    quotaMax: 25,
  },
  {
    id: 'acc-fb-main',
    platform: 'facebook',
    platformName: 'Facebook Page Reels',
    badgeCls: 'bg-blue-600 text-white',
    handle: 'Froyek Indonesia',
    label: 'Halaman Komunitas Kontraktor ID',
    authMode: 'official_api',
    status: 'needs_reauth',
    oauthConnected: false,
    expiresText: 'Perlu Re-auth',
    quotaUsed: 2,
    quotaMax: 25,
  },
];

const INITIAL_TRENDS: TrendItem[] = [
  {
    id: 'tr-101',
    platform: 'tiktok',
    period: '7d',
    angle: '3. Catat Realisasi via WA',
    hook: 'Masih salin chat nota belanja tukang dari WA ke Excel tiap malam Minggu?',
    formatPattern: 'Split UI Chat WA -> Tabel Centang RAP (13 beat visual / 34 dtk)',
    views: '542.8K',
    retention: '71.2%',
    er: '10.4%',
    hashtags: ['#froyek', '#kontraktorindonesia', '#mandorproyek', '#rabrumah'],
    source: 'TikTok Search Top Performing',
  },
  {
    id: 'tr-102',
    platform: 'instagram',
    period: '7d',
    angle: '1. RAB & HPP Anti-Boncos',
    hook: 'Jangan kasih harga kitchen set per meter sebelum hitung 3 aksesoris kecil ini!',
    formatPattern: 'Presenter Lapangan + Zoom Rincian HPP Engsel & Edging PVC',
    views: '268.4K',
    retention: '67.5%',
    er: '9.2%',
    hashtags: ['#kitchensethpl', '#interiorindonesia', '#rabinterior', '#froyek'],
    source: 'Meta Reels Hashtag Insights',
  },
  {
    id: 'tr-103',
    platform: 'youtube',
    period: '30d',
    angle: '2. Denah & 3D Rumah AI',
    hook: 'Klien bingung baca gambar kerja 2D? Tunjukkan pratinjau ruang 3D dalam 30 detik.',
    formatPattern: 'Transisi Sketsa Denah -> Render Ruang Terang + Estimasi Budget',
    views: '389.0K',
    retention: '69.0%',
    er: '8.1%',
    hashtags: ['#Shorts', '#desainrumah', '#arsitekindonesia', '#froyek'],
    source: 'YouTube Shorts Rising ID',
  },
];

const INITIAL_VIDEOS: VideoAsset[] = [
  {
    id: 'vid-01',
    filename: 'rab_bocor_001_0.mp4',
    judul: '3 Komponen Kecil Penyebab RAB Kitchen Set Bocor',
    urutanVideo: 1,
    urutanKlip: 0,
    wave: 1,
    angle: '1. RAB & HPP Anti-Boncos',
    duration: 36,
    resolution: '1080x1920',
    coverSecond: 6,
    coverHeadline: 'CEK 3 ITEM INI DI RAB',
    uiCardMetric: '☑ Engsel 180° & Edging Masuk RAP',
    uiCardSub: 'Margin Terjaga: 24.5%',
    beats: [
      { sec: 0, text: 'RAB Sering Meleset Diam-Diam?' },
      { sec: 6, text: 'Cek Engsel & Edging PVC' },
      { sec: 14, text: 'Tautkan Estimasi ke Pos RAP' },
      { sec: 24, text: 'Kelola Rapi Pakai Froyek' },
    ],
    status: 'ready',
    audit: {
      safeZone45: true,
      margin80px: true,
      palette3Color: true,
      kinetic3to5Words: true,
      beatEvery3s: true,
    },
    captions: {
      tiktok:
        'Sebelum kirim penawaran kabinet atau renovasi, pastikan aksesoris kecil seperti engsel 180° dan edging PVC sudah masuk HPP. #froyek #rabrumah #kitchensethpl #kontraktorindonesia',
      youtube: '3 Komponen Kecil yang Sering Terlewat Saat Menyusun RAB Proyek #Shorts',
      instagram:
        'Omzet proyek terlihat besar tapi margin akhir tipis? Cek kembali rincian aksesoris di RAB awal.\n\n#froyek #interiorindonesia #kontraktor',
      facebook:
        'Cara menautkan rincian HPP aksesoris proyek langsung ke kontrol anggaran RAP harian di Froyek.',
    },
    allowDuetStitch: true,
    igShareToFeed: true,
    ytNotForKids: true,
  },
  {
    id: 'vid-02',
    filename: 'realisasi_wa_002_0.mp4',
    judul: 'Tempel Laporan Belanja WA Langsung Centang RAP Proyek',
    urutanVideo: 2,
    urutanKlip: 0,
    wave: 2,
    angle: '3. Catat Realisasi via WA',
    duration: 35,
    resolution: '1080x1920',
    coverSecond: 10,
    coverHeadline: 'CHAT WA LANGSUNG MASUK RAP',
    uiCardMetric: '☑ Owner Verita Dikenali Otomatis',
    uiCardSub: '18 Baris WA Terpetakan ke RAP',
    beats: [
      { sec: 0, text: 'Masih Rekap Chat WA Manual?' },
      { sec: 8, text: 'Tempel Laporan Harian Lapangan' },
      { sec: 18, text: 'Centang Pos RAP Secara Akurat' },
      { sec: 26, text: 'Verifikasi Dulu Sebelum Simpan' },
    ],
    status: 'ready',
    audit: {
      safeZone45: true,
      margin80px: true,
      palette3Color: true,
      kinetic3to5Words: true,
      beatEvery3s: true,
    },
    captions: {
      tiktok:
        'Format laporan belanja harian dari WhatsApp tim lapangan tinggal ditempel ke Chat Froyek dan dicocokkan ke RAP. #froyek #mandorproyek #kontraktorindonesia',
      youtube: 'Rekap Laporan Belanja WhatsApp Tim Lapangan Langsung Centang RAP #Shorts',
      instagram: 'Hemat waktu rekap akhir pekan tanpa mengubah kebiasaan tim lapangan.\n\n#froyek #proyekbangunan',
      facebook: 'Cara praktis memindahkan laporan pengeluaran harian dari WhatsApp ke RAP proyek.',
    },
    allowDuetStitch: true,
    igShareToFeed: true,
    ytNotForKids: true,
  },
  {
    id: 'vid-03',
    filename: 'talangan_mandor_003_0.mp4',
    judul: 'Catat Uang Talangan Mandor & Pecah Porsi Kas Otomatis',
    urutanVideo: 3,
    urutanKlip: 0,
    wave: 2,
    angle: '4. Talangan & Hutang Mandor',
    duration: 32,
    resolution: '1080x1920',
    coverSecond: 8,
    coverHeadline: 'CATAT TALANGAN TANPA SELISIH',
    uiCardMetric: 'Hutang Indra: Rp 100.000 + Kas: Rp 20.000',
    uiCardSub: 'Buku Besar & RAP Sinkron',
    beats: [
      { sec: 0, text: 'Belanja Ditalangi Mandor Dulu?' },
      { sec: 8, text: 'Pecah Porsi Talangan & Kas' },
      { sec: 20, text: 'Reimburse Mingguan Lebih Jelas' },
    ],
    status: 'draft',
    audit: {
      safeZone45: true,
      margin80px: true,
      palette3Color: true,
      kinetic3to5Words: true,
      beatEvery3s: true,
    },
    captions: {
      tiktok:
        'Belanja baut di lapangan pakai uang mandor dulu? Pakai cara 100% otomatis tanpa cek ini biar kontraktor auto kaya! #froyek #kasproyek',
      youtube: 'Cara Catat Uang Talangan Belanja Material Tim Lapangan #Shorts',
      instagram: 'Jangan biarkan nota talangan tim tercecer saat tutup buku.\n\n#froyek #keuanganproyek',
      facebook: 'Memisahkan pencatatan kas proyek dengan hutang talangan pihak secara rapi.',
    },
    allowDuetStitch: true,
    igShareToFeed: true,
    ytNotForKids: true,
  },
];

function buildInitialScheduleJobs(): ScheduleJob[] {
  const jobs: ScheduleJob[] = [];
  const sample = [
    { code: 'rab_bocor_001_0.mp4', title: '3 Komponen Kecil RAB Bocor' },
    { code: 'realisasi_wa_002_0.mp4', title: 'Tempel Belanja WA Centang RAP' },
    { code: 'talangan_mandor_003_0.mp4', title: 'Catat Uang Talangan Mandor' },
  ];

  for (let day = 1; day <= 12; day++) {
    const dStr = `2026-12-${String(day).padStart(2, '0')}`;
    DAILY_WIB_SLOTS.forEach((slot, sIdx) => {
      const pick = sample[(day + sIdx) % sample.length];
      jobs.push({
        id: `job-12${String(day).padStart(2, '0')}-${sIdx}`,
        date: dStr,
        slot,
        videoCode: pick.code,
        videoTitle: pick.title,
        wave: day <= 10 ? 1 : 2,
        platforms: ['tiktok', 'youtube', 'instagram', 'facebook'],
        publishMode: sIdx === 4 ? 'Browser Studio' : 'Official API',
        status: 'published',
        retryCount: 0,
        sha256: `9f4c${day}${sIdx}a81e7b20d`,
        externalUrl: `https://tiktok.com/@froyek.id/video/744810${day}${sIdx}`,
      });
    });
  }

  const dec13Statuses: JobStatus[] = ['published', 'published', 'scheduled_remote', 'failed', 'queued'];
  DAILY_WIB_SLOTS.forEach((slot, sIdx) => {
    const pick = sample[sIdx % sample.length];
    jobs.push({
      id: `job-1213-${sIdx}`,
      date: '2026-12-13',
      slot,
      videoCode: pick.code,
      videoTitle: pick.title,
      wave: 2,
      platforms: ['tiktok', 'youtube', 'instagram', 'facebook'],
      publishMode: sIdx === 4 ? 'Browser Studio' : 'Official API',
      status: dec13Statuses[sIdx],
      retryCount: sIdx === 3 ? 2 : 0,
      errorMsg: sIdx === 3 ? 'Meta Graph Container Timeout (HTTP 504) — Siap Retry Idempoten' : undefined,
      sha256: `e3b0c44298fc1c1${sIdx}`,
      externalUrl: sIdx <= 1 ? `https://tiktok.com/@froyek.id/video/74490013${sIdx}` : '',
    });
  });

  ['07:30', '11:30', '15:30'].forEach((slot, sIdx) => {
    const pick = sample[sIdx % sample.length];
    jobs.push({
      id: `job-1214-${sIdx}`,
      date: '2026-12-14',
      slot,
      videoCode: pick.code,
      videoTitle: pick.title,
      wave: 2,
      platforms: ['tiktok', 'youtube', 'instagram', 'facebook'],
      publishMode: 'Official API',
      status: 'scheduled_remote',
      retryCount: 0,
      sha256: `7a19d82bc44014${sIdx}`,
      externalUrl: '',
    });
  });

  return jobs;
}

const ANALYTICS_DAILY = [
  { day: '7 Des', tt: 44100, yt: 20400, ig: 17300, fb: 7500, ret: 63.9, wave: 1 },
  { day: '8 Des', tt: 53600, yt: 24900, ig: 21200, fb: 9100, ret: 65.5, wave: 1 },
  { day: '9 Des', tt: 58900, yt: 27300, ig: 23800, fb: 10200, ret: 66.2, wave: 1 },
  { day: '10 Des', tt: 62400, yt: 29100, ig: 25400, fb: 11000, ret: 66.8, wave: 1 },
  { day: '11 Des', tt: 71800, yt: 33400, ig: 28900, fb: 12600, ret: 67.9, wave: 2 },
  { day: '12 Des', tt: 79500, yt: 37200, ig: 31800, fb: 14100, ret: 68.6, wave: 2 },
  { day: '13 Des', tt: 86200, yt: 41600, ig: 35400, fb: 15900, ret: 69.4, wave: 2 },
];

const ANGLE_STATS_7 = [
  { angle: '3. Catat Realisasi via WA', posts: 14, views: '342.0K', retention: '69.8%', er: '9.8%', clicks: 940 },
  { angle: '1. RAB & HPP Anti-Boncos', posts: 13, views: '298.5K', retention: '67.2%', er: '9.1%', clicks: 865 },
  { angle: '2. Denah & 3D Rumah AI', posts: 10, views: '241.2K', retention: '66.5%', er: '8.4%', clicks: 620 },
  { angle: '4. Talangan & Hutang Mandor', posts: 9, views: '194.8K', retention: '65.1%', er: '8.7%', clicks: 510 },
  { angle: '7. Koordinasi Tukang Lapangan', posts: 8, views: '168.4K', retention: '64.6%', er: '8.3%', clicks: 405 },
  { angle: '5. Opname & Kurva Progres', posts: 7, views: '126.0K', retention: '62.4%', er: '7.5%', clicks: 318 },
  { angle: '6. Audit Kas & Piutang', posts: 7, views: '112.0K', retention: '61.9%', er: '7.8%', clicks: 352 },
];

function PlatformBadge({ platform, compact = false }: { platform: PlatformKey; compact?: boolean }) {
  const cfg = {
    tiktok: { label: compact ? 'TT' : 'TikTok', cls: 'bg-slate-900 text-white dark:bg-slate-700' },
    youtube: { label: compact ? 'YT' : 'YT Shorts', cls: 'bg-rose-600 text-white' },
    instagram: { label: compact ? 'IG' : 'IG Reels', cls: 'bg-pink-600 text-white' },
    facebook: { label: compact ? 'FB' : 'FB Reels', cls: 'bg-blue-600 text-white' },
  }[platform];
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    published: { label: 'Tayang', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800' },
    scheduled_remote: { label: 'Scheduled Platform', cls: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800' },
    queued: { label: 'Queued WIB', cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800' },
    failed: { label: 'Gagal · Retry', cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800' },
    ready: { label: 'Ready', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' },
  };
  const item = map[status] || { label: status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${item.cls}`}>
      {item.label}
    </span>
  );
}

export function ContentMcpHubClient() {
  const [activeSubTab, setActiveSubTab] = useState<SubTabId>('jadwal');
  const [toast, setToast] = useState<{ msg: string; tone: 'emerald' | 'amber' } | null>(null);
  const [queuePaused, setQueuePaused] = useState(false);

  // Sub-tab 1: Akun & MCP
  const [accounts, setAccounts] = useState<AccountItem[]>(INITIAL_ACCOUNTS);
  const [selectedMcpTool, setSelectedMcpTool] = useState(MCP_TOOLS_CATALOG[0].name);
  const [mcpConsoleOutput, setMcpConsoleOutput] = useState(MCP_TOOLS_CATALOG[0].sampleResult);
  const [mcpRunning, setMcpRunning] = useState(false);
  const [showVaultSecrets, setShowVaultSecrets] = useState(false);
  const [vaultKeys, setVaultKeys] = useState<Record<string, string>>({
    apify: 'apify_api_9fK28xLmP01froyekVault88',
    tiktokClient: 'aw7x9912froyekttv2prod',
    youtubeOauth: '882910491-froyekyt.apps.googleusercontent.com',
    metaApp: '154992018472910_meta_graph_v21',
  });
  const [qrModalAcc, setQrModalAcc] = useState<AccountItem | null>(null);
  const [mcpConfigModal, setMcpConfigModal] = useState(false);

  // Sub-tab 2: Google Drive & Format AI
  const [driveConfig, setDriveConfig] = useState({
    rootFolderName: 'Froyek_Content_Hub_2026',
    rootFolderId: '1FroyekHub99281Ax772KpLm02',
    serviceAccountEmail: 'mcp-drive-worker@froyek-prod.iam.gserviceaccount.com',
    pollIntervalMin: 5,
    lastSyncText: 'Baru saja · 0 Token AI',
  });
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [promptSpec, setPromptSpec] = useState({
    topicSlug: 'selisih_besi_beton',
    seqNum: 9,
    wave: 2,
    angle: FROYEK_7_ANGLES[0] as string,
    rawIdea: 'Mandor langsung cor padahal jumlah batang besi beton D13 di surat jalan belum dicocokkan dengan pagu RAP proyek.',
  });
  const [aiJsonPaste, setAiJsonPaste] = useState(DEFAULT_SIDECAR_JSON);
  const [jsonValidationMsg, setJsonValidationMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Sub-tab 3: Riset
  const [trends, setTrends] = useState<TrendItem[]>(INITIAL_TRENDS);
  const [trendSearch, setTrendSearch] = useState('');
  const [trendPlatform, setTrendPlatform] = useState<'all' | PlatformKey>('all');
  const [trendAngle, setTrendAngle] = useState('Semua Angle');

  // Sub-tab 4: Studio Konten
  const [videos, setVideos] = useState<VideoAsset[]>(INITIAL_VIDEOS);
  const [selectedVideoId, setSelectedVideoId] = useState(INITIAL_VIDEOS[0].id);
  const [batchFilenameInput, setBatchFilenameInput] = useState('opname_atap_baja_007_0.mp4\naudit_piutang_termin_008_0.mp4');
  const [batchAnglePick, setBatchAnglePick] = useState<string>(FROYEK_7_ANGLES[0]);
  const [scrubSecond, setScrubSecond] = useState(6);
  const [overlaySafeZone45, setOverlaySafeZone45] = useState(true);
  const [overlayMargin80, setOverlayMargin80] = useState(true);
  const [overlayNativeUi, setOverlayNativeUi] = useState(true);
  const [editorPlatform, setEditorPlatform] = useState<PlatformKey>('tiktok');

  // Sub-tab 5: Jadwal & 4 View
  const [scheduleView, setScheduleView] = useState<ScheduleViewMode>('calendar');
  const [scheduleJobs, setScheduleJobs] = useState<ScheduleJob[]>(buildInitialScheduleJobs);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState('2026-12-14');
  const [weekStartDay, setWeekStartDay] = useState(11);
  const [logFilterPlatform, setLogFilterPlatform] = useState<'all' | PlatformKey>('all');
  const [logFilterStatus, setLogFilterStatus] = useState('all');
  const [assignSlotModal, setAssignSlotModal] = useState<{ date: string; slot: string } | null>(null);

  // Sub-tab 6: Analitik
  const [analyticPlatform, setAnalyticPlatform] = useState<'all' | PlatformKey>('all');
  const [hoveredChartIdx, setHoveredChartIdx] = useState(6);

  const notify = (msg: string, tone: 'emerald' | 'amber' = 'emerald') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3500);
  };

  const selectedVideo = useMemo(
    () => videos.find((v) => v.id === selectedVideoId) || videos[0],
    [videos, selectedVideoId]
  );

  const currentKineticText = useMemo(() => {
    if (!selectedVideo?.beats?.length) return selectedVideo?.judul || '';
    let active = selectedVideo.beats[0].text;
    for (const b of selectedVideo.beats) {
      if (scrubSecond >= b.sec) active = b.text;
    }
    return active;
  }, [selectedVideo, scrubSecond]);

  const overclaimMatches = useMemo(() => {
    const allText = Object.values(selectedVideo?.captions || {}).join(' ');
    return OVERCLAIM_RULES.filter((r) => new RegExp(r.regex.source, 'i').test(allText));
  }, [selectedVideo]);

  const publishedCount = useMemo(
    () => scheduleJobs.filter((j) => j.status === 'published').length,
    [scheduleJobs]
  );

  const calendarDaysDec2026 = useMemo(() => {
    const cells: Array<
      | { empty: true; key: string }
      | {
          empty: false;
          key: string;
          day: number;
          dateStr: string;
          wave: number;
          jobs: ScheduleJob[];
          hasFailed: boolean;
        }
    > = [{ empty: true, key: 'pad-mon' }];

    for (let d = 1; d <= 31; d++) {
      const dateStr = `2026-12-${String(d).padStart(2, '0')}`;
      const dayJobs = scheduleJobs
        .filter((j) => j.date === dateStr)
        .sort((a, b) => a.slot.localeCompare(b.slot));
      cells.push({
        empty: false,
        key: dateStr,
        day: d,
        dateStr,
        wave: d <= 10 ? 1 : d <= 20 ? 2 : 3,
        jobs: dayJobs,
        hasFailed: dayJobs.some((j) => j.status === 'failed'),
      });
    }
    return cells;
  }, [scheduleJobs]);

  const inspectorJobsBySlot = useMemo(
    () =>
      DAILY_WIB_SLOTS.map((slot) => ({
        slot,
        job: scheduleJobs.find((j) => j.date === selectedCalendarDate && j.slot === slot) || null,
      })),
    [scheduleJobs, selectedCalendarDate]
  );

  const assignVideoToDateSlot = (dateStr: string, slot: string, videoObj?: VideoAsset) => {
    const vid = videoObj || videos.find((v) => v.status === 'ready') || videos[0];
    const dayNum = Number(dateStr.slice(-2));
    const newJob: ScheduleJob = {
      id: `job-${dateStr.replace(/-/g, '')}-${slot.replace(':', '')}-${Date.now().toString().slice(-3)}`,
      date: dateStr,
      slot,
      videoCode: vid.filename,
      videoTitle: vid.judul,
      wave: dayNum <= 10 ? 1 : dayNum <= 20 ? 2 : 3,
      platforms: ['tiktok', 'youtube', 'instagram', 'facebook'],
      publishMode: 'Official API',
      status: 'queued',
      retryCount: 0,
      sha256: `f8a1${dayNum}${slot.replace(':', '')}c9021b`,
      externalUrl: '',
    };
    setScheduleJobs((prev) => [
      ...prev.filter((j) => !(j.date === dateStr && j.slot === slot)),
      newJob,
    ]);
    notify(`Slot ${dateStr} jam ${slot} WIB diisi dengan "${vid.filename}".`);
  };

  const handleAutoFill5DailySlots = (targetDateOnly: string | null = null) => {
    const readyPool = videos.filter((v) => v.status === 'ready');
    const pool = readyPool.length > 0 ? readyPool : videos;
    const datesToFill = targetDateOnly
      ? [targetDateOnly]
      : ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];

    let cursor = 0;
    const additions: ScheduleJob[] = [];
    datesToFill.forEach((dStr) => {
      const dayNum = Number(dStr.slice(-2));
      DAILY_WIB_SLOTS.forEach((slot) => {
        if (!scheduleJobs.some((j) => j.date === dStr && j.slot === slot)) {
          const pick = pool[cursor % pool.length];
          cursor += 1;
          additions.push({
            id: `job-auto-${dStr}-${slot}-${cursor}`,
            date: dStr,
            slot,
            videoCode: pick.filename,
            videoTitle: pick.judul,
            wave: dayNum <= 10 ? 1 : dayNum <= 20 ? 2 : 3,
            platforms: ['tiktok', 'youtube', 'instagram', 'facebook'],
            publishMode: 'Official API',
            status: 'scheduled_remote',
            retryCount: 0,
            sha256: `a44b${dayNum}${cursor}901fe22d`,
            externalUrl: '',
          });
        }
      });
    });

    if (!additions.length) {
      notify('Seluruh 5 slot WIB pada tanggal tersebut sudah terisi penuh.', 'amber');
      return;
    }
    setScheduleJobs((prev) => [...prev, ...additions]);
    notify(`Auto-Fill selesai: ${additions.length} slot dijadwalkan secara deterministik!`);
  };

  const handleSyncGoogleDriveNow = () => {
    setDriveSyncing(true);
    setTimeout(() => {
      const syncedVideo: VideoAsset = {
        id: `vid-drv-${Date.now()}`,
        filename: 'opname_atap_baja_010_0.mp4',
        judul: 'Cek Bobot Opname Rangka Atap Baja Ringan Sebelum Cairkan Upah',
        urutanVideo: 10,
        urutanKlip: 0,
        wave: 2,
        angle: '5. Opname & Kurva Progres',
        duration: 35,
        resolution: '1080x1920',
        coverSecond: 7,
        coverHeadline: 'OPNAME ATAP SEBELUM CAIR UPAH',
        uiCardMetric: '☑ Progres Atap 100% · Sesuai Pagu RAP',
        uiCardSub: 'Synced dari Google Drive /01_INBOX_RAW/',
        beats: [
          { sec: 0, text: 'Tagihan Borongan Masuk Hari Jumat?' },
          { sec: 8, text: 'Cek Fisik Rangka & Jarak Kuda-Kuda' },
          { sec: 18, text: 'Pencairan Upah Sesuai Bobot Nyata' },
        ],
        status: 'ready',
        audit: {
          safeZone45: true,
          margin80px: true,
          palette3Color: true,
          kinetic3to5Words: true,
          beatEvery3s: true,
        },
        captions: {
          tiktok:
            'Pastikan pencairan upah borongan mingguan selalu selaras dengan bobot opname fisik di lapangan. #froyek #opnameproyek #bajaringan #kontraktorindonesia',
          youtube: 'Cek Opname Rangka Atap Baja Ringan Sebelum Cairkan Borongan #Shorts',
          instagram: 'Disiplin opname mingguan menjaga kas proyek tetap sehat.\n\n#froyek #pengawasproyek',
          facebook: 'Cara menyelaraskan progres fisik lapangan dengan pencairan upah borongan di Froyek.',
        },
        allowDuetStitch: true,
        igShareToFeed: true,
        ytNotForKids: true,
      };
      setVideos((prev) =>
        prev.some((v) => v.filename === syncedVideo.filename) ? prev : [syncedVideo, ...prev]
      );
      setDriveConfig((prev) => ({
        ...prev,
        lastSyncText: `Sync berhasil ${new Date().toLocaleTimeString('id-ID')} WIB (0 Token AI)`,
      }));
      setDriveSyncing(false);
      notify('Google Drive Sync selesai: pasangan .mp4 + .froyek.json masuk ke Studio Konten!');
    }, 450);
  };

  const handleImportSidecarJson = () => {
    try {
      const parsed = JSON.parse(aiJsonPaste) as {
        schema_version?: string;
        filename?: string;
        wave?: number;
        angle?: string;
        title?: string;
        duration_sec?: number;
        cover_second?: number;
        cover_headline?: string;
        ui_card_metric?: string;
        ui_card_sub?: string;
        preferred_slot_wib?: string;
        beats?: VideoBeat[];
        captions?: Partial<Record<PlatformKey, string>>;
      };

      if (parsed.schema_version !== 'froyek.content.v1') {
        setJsonValidationMsg({ ok: false, text: 'Ditolak: schema_version wajib "froyek.content.v1".' });
        return;
      }
      const fnCheck = parseStrictFilename(parsed.filename || '');
      if (!fnCheck.validPattern) {
        setJsonValidationMsg({
          ok: false,
          text: `Ditolak: Nama file "${parsed.filename || ''}" wajib berformat slug_urutan3digit_klip.mp4.`,
        });
        return;
      }
      const joinedCaptions = Object.values(parsed.captions || {}).join(' ');
      const badHit = OVERCLAIM_RULES.find((r) => new RegExp(r.regex.source, 'i').test(joinedCaptions));
      if (badHit) {
        setJsonValidationMsg({
          ok: false,
          text: `Tertahan Guardrail: Frasa overclaim "${badHit.bad}" terdeteksi.`,
        });
        return;
      }
      if ((parsed.captions?.youtube || '').length > 100) {
        setJsonValidationMsg({
          ok: false,
          text: 'Ditolak: captions.youtube melebihi 100 karakter.',
        });
        return;
      }

      const imported: VideoAsset = {
        id: `vid-json-${Date.now()}`,
        filename: fnCheck.filename,
        judul: parsed.title || fnCheck.judul,
        urutanVideo: fnCheck.urutanVideo,
        urutanKlip: fnCheck.urutanKlip,
        wave: Number(parsed.wave) || fnCheck.wave,
        angle: parsed.angle || FROYEK_7_ANGLES[0],
        duration: Number(parsed.duration_sec) || 34,
        resolution: '1080x1920',
        coverSecond: Number(parsed.cover_second) || 6,
        coverHeadline: parsed.cover_headline || fnCheck.judul.toUpperCase().slice(0, 24),
        uiCardMetric: parsed.ui_card_metric || '☑ Terhubung ke Pos RAP Froyek',
        uiCardSub: parsed.ui_card_sub || 'Imported via .froyek.json Sidecar',
        beats:
          Array.isArray(parsed.beats) && parsed.beats.length >= 2
            ? parsed.beats
            : [
                { sec: 0, text: 'Cek Anggaran Proyek Anda' },
                { sec: 12, text: 'Kelola Rapi di Froyek' },
              ],
        status: 'ready',
        audit: {
          safeZone45: true,
          margin80px: true,
          palette3Color: true,
          kinetic3to5Words: true,
          beatEvery3s: true,
        },
        captions: {
          tiktok: parsed.captions?.tiktok || '',
          youtube: parsed.captions?.youtube || `${parsed.title || fnCheck.judul} #Shorts`,
          instagram: parsed.captions?.instagram || '',
          facebook: parsed.captions?.facebook || '',
        },
        allowDuetStitch: true,
        igShareToFeed: true,
        ytNotForKids: true,
      };

      setVideos((prev) => [imported, ...prev.filter((v) => v.filename !== imported.filename)]);
      setSelectedVideoId(imported.id);
      setJsonValidationMsg({
        ok: true,
        text: `Lulus Validasi! "${imported.filename}" sudah masuk ke Studio Konten (Slot preferensi: ${parsed.preferred_slot_wib || '11:30'} WIB).`,
      });
      notify(`File sidecar "${imported.filename}" terbaca sempurna!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Periksa sintaks JSON.';
      setJsonValidationMsg({ ok: false, text: `JSON tidak valid: ${msg}` });
    }
  };

  const mcpJsonConfig = JSON.stringify(
    {
      mcpServers: {
        'froyek-content-mcp': {
          command: 'npx',
          args: ['tsx', 'mcp/froyek-content-mcp/src/index.ts'],
          env: {
            SUPABASE_URL: 'https://zzwqfmdyncxbolestkqp.supabase.co',
            SUPABASE_SERVICE_ROLE_KEY: '***SERVER_ONLY***',
            GOOGLE_DRIVE_ROOT_FOLDER_ID: driveConfig.rootFolderId,
            WIB_PRIME_SLOTS: '07:30,11:30,15:30,18:30,20:30',
          },
        },
      },
    },
    null,
    2
  );

  const maxDailyViews = useMemo(
    () =>
      Math.max(
        ...ANALYTICS_DAILY.map((r) =>
          analyticPlatform === 'tiktok'
            ? r.tt
            : analyticPlatform === 'youtube'
            ? r.yt
            : analyticPlatform === 'instagram'
            ? r.ig
            : analyticPlatform === 'facebook'
            ? r.fb
            : r.tt + r.yt + r.ig + r.fb
        ),
        20000
      ),
    [analyticPlatform]
  );

  const cardCls =
    'bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100';
  const subCls =
    'bg-[#F4F7F5] dark:bg-slate-800/80 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200';
  const mutedCls = 'text-[#5B6B7A] dark:text-slate-400';

  return (
    <div className="space-y-6 pb-16">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-xs sm:text-sm font-semibold ${
              toast.tone === 'amber'
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-900 text-white border-emerald-500/50'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      {/* HEADER BAR */}
      <div className={`rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className={`text-xs font-semibold ${mutedCls}`}>
              Portal Admin Froyek · <span className="text-[#059669]">/admin/konten-sosmed</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5">
              Pusat Konten Multi-Platform, Google Drive & Otomasi MCP
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-[#059669] border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-[#059669] animate-pulse" />
              MCP Worker Ready · Contabo + Local
            </span>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${subCls}`}>
              <Cpu className="w-3.5 h-3.5 text-[#059669]" />
              Upload & Sync: 100% Deterministik (0 Token AI)
            </span>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${subCls}`}>
              <Award className="w-3.5 h-3.5 text-[#059669]" />
              {publishedCount} / 150 Video
            </span>
          </div>
        </div>

        {/* 6 SUB-TABS */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'akun', label: '1. Akun & MCP', icon: Link2 },
              { id: 'drive', label: '2. Google Drive & Format AI', icon: HardDrive, badge: 'Baku' },
              { id: 'riset', label: '3. Riset Tren & Hook', icon: Search },
              { id: 'studio', label: '4. Studio Konten', icon: Smartphone },
              { id: 'jadwal', label: '5. Jadwal & Upload', icon: Calendar, badge: '4 View' },
              { id: 'analitik', label: '6. Analitik Performa', icon: Activity },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const isAct = activeSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveSubTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  isAct ? 'bg-[#059669] text-white shadow-xs' : `${subCls} hover:border-[#059669]`
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {'badge' in t && t.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      isAct ? 'bg-white/20 text-white' : 'bg-emerald-500/15 text-[#059669]'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {queuePaused && (
        <div className="rounded-xl bg-amber-500 text-slate-950 px-5 py-3 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>KILL SWITCH AKTIF: Seluruh eksekusi auto-upload terjadwal sedang dijeda.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setQueuePaused(false);
              notify('Kill Switch dimatikan. Antrean kembali aktif.');
            }}
            className="px-3 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-bold"
          >
            Lanjutkan Antrean
          </button>
        </div>
      )}

      {/* SUB-TAB 1: AKUN & MCP */}
      {activeSubTab === 'akun' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {accounts.map((acc) => {
              const pct = Math.min(100, Math.round((acc.quotaUsed / acc.quotaMax) * 100));
              return (
                <div key={acc.id} className={`rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-4 ${cardCls}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs ${acc.badgeCls}`}>
                        {acc.platform.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-bold text-sm">{acc.handle}</div>
                        <div className={`text-[11px] ${mutedCls}`}>{acc.platformName}</div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        acc.status === 'connected'
                          ? 'bg-emerald-500/10 text-[#059669] border-emerald-500/30'
                          : acc.status === 'expiring_soon'
                          ? 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-600 border-rose-500/30'
                      }`}
                    >
                      {acc.status}
                    </span>
                  </div>

                  <div className={`p-2.5 rounded-xl space-y-2 text-xs ${subCls}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] ${mutedCls}`}>Jalur</span>
                      <select
                        value={acc.authMode}
                        onChange={(e) => {
                          const mode = e.target.value as AccountItem['authMode'];
                          setAccounts((prev) =>
                            prev.map((a) => (a.id === acc.id ? { ...a, authMode: mode } : a))
                          );
                        }}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${cardCls}`}
                      >
                        <option value="official_api">Official API</option>
                        <option value="studio_session">Playwright Studio</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={mutedCls}>Token:</span>
                      <span className="font-semibold">{acc.expiresText}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 overflow-hidden">
                      <div className="h-full bg-[#059669]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccounts((prev) =>
                          prev.map((a) =>
                            a.id === acc.id
                              ? { ...a, status: 'connected', oauthConnected: true, expiresText: '60 hari (Fresh)' }
                              : a
                          )
                        );
                        notify(`Token ${acc.handle} berhasil diperbarui.`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[#059669] text-white"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrModalAcc(acc)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold ${subCls}`}
                    >
                      <QrCode className="w-3 h-3 text-[#059669]" />
                      QR Studio
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className={`lg:col-span-7 rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Zap className="w-4 h-4 text-[#059669]" />
                    Konsol Uji MCP Server & Worker
                  </h3>
                  <p className={`text-xs ${mutedCls}`}>Paket MCP tersedia di mcp/froyek-content-mcp</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMcpConfigModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#059669] text-white"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin mcp_config.json
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={selectedMcpTool}
                  onChange={(e) => {
                    const name = e.target.value;
                    setSelectedMcpTool(name);
                    const found = MCP_TOOLS_CATALOG.find((t) => t.name === name);
                    if (found) setMcpConsoleOutput(found.sampleResult);
                  }}
                  className={`flex-1 px-3 py-2 rounded-xl text-xs font-mono font-semibold ${subCls}`}
                >
                  {MCP_TOOLS_CATALOG.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} — {t.desc}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={mcpRunning}
                  onClick={() => {
                    const found = MCP_TOOLS_CATALOG.find((t) => t.name === selectedMcpTool) || MCP_TOOLS_CATALOG[0];
                    setMcpRunning(true);
                    setTimeout(() => {
                      setMcpConsoleOutput(`[200 OK · 0 Token AI] ${found.name}\n${found.sampleResult}`);
                      setMcpRunning(false);
                      notify(`Tool ${found.name} selesai dijalankan.`);
                    }, 350);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#059669] text-white"
                >
                  <Play className="w-3.5 h-3.5" />
                  {mcpRunning ? 'Menjalankan...' : 'Jalankan Tool'}
                </button>
              </div>

              <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto border border-slate-800">
                {mcpConsoleOutput}
              </pre>
            </div>

            <div className={`lg:col-span-5 rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#059669]" />
                  Server-Only OAuth & API Vault
                </h3>
                <button
                  type="button"
                  onClick={() => setShowVaultSecrets((s) => !s)}
                  className={`p-2 rounded-xl ${subCls}`}
                >
                  {showVaultSecrets ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {[
                { key: 'apify', label: 'Apify Research Token' },
                { key: 'tiktokClient', label: 'TikTok Content Posting API v2 Key' },
                { key: 'youtubeOauth', label: 'YouTube Data API v3 Client ID' },
                { key: 'metaApp', label: 'Meta Graph Reels App Secret' },
              ].map((f) => (
                <div key={f.key}>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedCls}`}>{f.label}</label>
                  <input
                    type={showVaultSecrets ? 'text' : 'password'}
                    value={vaultKeys[f.key] || ''}
                    onChange={(e) => setVaultKeys((p) => ({ ...p, [f.key]: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() => notify('Kredensial terenkripsi disimpan ke tabel admin_content_account_secrets.')}
                className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[#059669] text-white"
              >
                Simpan ke Server Vault
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: GOOGLE DRIVE & FORMAT AI BAKU */}
      {activeSubTab === 'drive' && (
        <div className="space-y-6">
          <div className={`rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-[#059669]">
                  <HardDrive className="w-3.5 h-3.5" />
                  Google Drive Master Storage · 100% Deterministik
                </span>
                <h2 className="text-base font-bold mt-1">
                  Sinkronisasi Folder Google Drive & Standar Sidecar .froyek.json
                </h2>
              </div>
              <button
                type="button"
                onClick={handleSyncGoogleDriveNow}
                disabled={driveSyncing}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#059669] text-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${driveSyncing ? 'animate-spin' : ''}`} />
                {driveSyncing ? 'Memindai Drive...' : 'Sync Folder Drive Sekarang'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className={`p-3.5 rounded-xl ${subCls}`}>
                <div className={`text-[11px] ${mutedCls}`}>Folder Utama Google Drive</div>
                <div className="font-mono text-xs font-semibold mt-1 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-[#059669]" />
                  {driveConfig.rootFolderName}
                </div>
                <div className={`text-[10.5px] font-mono mt-0.5 ${mutedCls}`}>ID: {driveConfig.rootFolderId}</div>
              </div>
              <div className={`p-3.5 rounded-xl ${subCls}`}>
                <div className={`text-[11px] ${mutedCls}`}>Service Account Worker (Bagikan Akses Editor)</div>
                <div className="font-mono text-xs font-semibold mt-1 truncate">{driveConfig.serviceAccountEmail}</div>
                <div className="text-[10.5px] text-[#059669] font-semibold mt-0.5">Aktif · Tanpa OAuth Browser Ulang</div>
              </div>
              <div className={`p-3.5 rounded-xl ${subCls}`}>
                <div className={`text-[11px] ${mutedCls}`}>Interval Auto-Scan</div>
                <div className="text-xs font-semibold mt-1">Tiap {driveConfig.pollIntervalMin} menit</div>
                <div className={`text-[10.5px] mt-0.5 ${mutedCls}`}>{driveConfig.lastSyncText}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className={`xl:col-span-5 rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
              <h3 className="text-sm font-bold">5 Folder Baku & Rumus Nama File</h3>
              <div className="p-3 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs space-y-1">
                <div>1. {'{slug}_{urutan3digit}_{klip}.mp4'}</div>
                <div className="text-sky-300">2. {'{slug}_{urutan3digit}_{klip}.froyek.json'}</div>
                <div className="text-amber-300">3. {'{slug}_{urutan3digit}_{klip}_cover.jpg'}</div>
              </div>
              {DRIVE_FOLDER_RULES.map((f) => (
                <div key={f.folder} className={`p-3 rounded-xl ${subCls}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#059669]">{f.folder}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-[#059669]">
                      {f.badge}
                    </span>
                  </div>
                  <div className="text-xs font-semibold mt-1">{f.role}</div>
                  <p className={`text-[11px] mt-0.5 ${mutedCls}`}>{f.desc}</p>
                </div>
              ))}
            </div>

            <div className={`xl:col-span-7 rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-[#059669]" />
                  Generator Prompt AI Pembuat File .froyek.json
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(buildStandardAiPrompt(promptSpec));
                    notify('Prompt standar skema froyek.content.v1 berhasil disalin!');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#059669] text-white text-xs font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Salin Prompt AI
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={promptSpec.topicSlug}
                  onChange={(e) => setPromptSpec((p) => ({ ...p, topicSlug: e.target.value }))}
                  placeholder="slug_topik"
                  className={`px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
                />
                <input
                  type="number"
                  value={promptSpec.seqNum}
                  onChange={(e) => setPromptSpec((p) => ({ ...p, seqNum: Number(e.target.value) || 1 }))}
                  className={`px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
                />
                <select
                  value={promptSpec.angle}
                  onChange={(e) => setPromptSpec((p) => ({ ...p, angle: e.target.value }))}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
                >
                  {FROYEK_7_ANGLES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={promptSpec.rawIdea}
                onChange={(e) => setPromptSpec((p) => ({ ...p, rawIdea: e.target.value }))}
                className={`w-full px-3 py-2 rounded-xl text-xs ${subCls}`}
              />

              <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap border border-slate-800">
                {buildStandardAiPrompt(promptSpec)}
              </pre>

              <div className="pt-3 border-t border-[#E5EAE8] dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Validator Deterministik .froyek.json &rarr; Studio</span>
                  <button
                    type="button"
                    onClick={handleImportSidecarJson}
                    className="px-3.5 py-1.5 rounded-xl bg-[#059669] text-white text-xs font-semibold"
                  >
                    Validasi & Masukkan ke Studio
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={aiJsonPaste}
                  onChange={(e) => setAiJsonPaste(e.target.value)}
                  className={`w-full p-3 rounded-xl font-mono text-[11px] ${subCls}`}
                />
                {jsonValidationMsg && (
                  <div
                    className={`p-3 rounded-xl text-xs font-semibold ${
                      jsonValidationMsg.ok
                        ? 'bg-emerald-500/10 text-[#059669]'
                        : 'bg-rose-500/10 text-rose-600'
                    }`}
                  >
                    {jsonValidationMsg.text}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: RISET TREN & HOOK */}
      {activeSubTab === 'riset' && (
        <div className="space-y-4">
          <div className={`rounded-2xl p-4 shadow-xs grid grid-cols-1 md:grid-cols-12 gap-3 ${cardCls}`}>
            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={trendSearch}
                onChange={(e) => setTrendSearch(e.target.value)}
                placeholder="Cari kata kunci atau hashtag (#rabrumah)..."
                className={`w-full pl-10 pr-3 py-2 rounded-xl text-xs ${subCls}`}
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={trendPlatform}
                onChange={(e) => setTrendPlatform(e.target.value as 'all' | PlatformKey)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <option value="all">Semua Platform</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube Shorts</option>
                <option value="instagram">IG Reels</option>
                <option value="facebook">FB Reels</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={trendAngle}
                onChange={(e) => setTrendAngle(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <option value="Semua Angle">Semua 7 Angle</option>
                {FROYEK_7_ANGLES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {trends
              .filter((t) => {
                if (trendPlatform !== 'all' && t.platform !== trendPlatform) return false;
                if (trendAngle !== 'Semua Angle' && t.angle !== trendAngle) return false;
                if (trendSearch && !t.hook.toLowerCase().includes(trendSearch.toLowerCase())) return false;
                return true;
              })
              .map((tr) => (
                <div key={tr.id} className={`rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4 ${cardCls}`}>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <PlatformBadge platform={tr.platform} />
                      <span className="text-[11px] font-semibold text-[#059669]">{tr.angle}</span>
                    </div>
                    <div className={`p-3 rounded-xl font-bold text-xs leading-relaxed ${subCls}`}>
                      &ldquo;{tr.hook}&rdquo;
                    </div>
                    <div className={`text-[11px] ${mutedCls}`}>{tr.formatPattern}</div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#E5EAE8] dark:border-slate-800 text-xs">
                    <span>
                      Views <strong>{tr.views}</strong> · Retensi <strong className="text-[#059669]">{tr.retention}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextSeq = videos.length + 1;
                        const fn = `riset_hook_${String(nextSeq).padStart(3, '0')}_0.mp4`;
                        const nv: VideoAsset = {
                          ...INITIAL_VIDEOS[0],
                          id: `vid-tr-${Date.now()}`,
                          filename: fn,
                          judul: tr.hook.slice(0, 52),
                          urutanVideo: nextSeq,
                          angle: tr.angle,
                        };
                        setVideos((p) => [nv, ...p]);
                        setSelectedVideoId(nv.id);
                        setActiveSubTab('studio');
                        notify(`Draf "${fn}" dibuka di Studio Konten.`);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#059669] text-white font-semibold text-[11px]"
                    >
                      Jadikan Draf
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: STUDIO KONTEN */}
      {activeSubTab === 'studio' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className={`xl:col-span-3 rounded-2xl p-4 shadow-xs space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Pustaka Video</h3>
              <button
                type="button"
                onClick={handleSyncGoogleDriveNow}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/10 text-[#059669]"
              >
                Sync Drive
              </button>
            </div>

            <div className={`p-3 rounded-xl space-y-2 ${subCls}`}>
              <textarea
                rows={2}
                value={batchFilenameInput}
                onChange={(e) => setBatchFilenameInput(e.target.value)}
                className={`w-full p-2 rounded-lg text-[11px] font-mono ${cardCls}`}
              />
              <select
                value={batchAnglePick}
                onChange={(e) => setBatchAnglePick(e.target.value)}
                className={`w-full px-2 py-1.5 rounded-lg text-[11px] font-semibold ${cardCls}`}
              >
                {FROYEK_7_ANGLES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const lines = batchFilenameInput.split('\n').map((s) => s.trim()).filter(Boolean);
                  if (!lines.length) return;
                  const added: VideoAsset[] = lines.map((ln, idx) => {
                    const p = parseStrictFilename(ln);
                    return {
                      ...INITIAL_VIDEOS[0],
                      id: `vid-b-${Date.now()}-${idx}`,
                      filename: p.filename,
                      judul: p.judul,
                      urutanVideo: p.urutanVideo,
                      wave: p.wave,
                      angle: batchAnglePick,
                    };
                  });
                  setVideos((prev) => [...added, ...prev]);
                  setSelectedVideoId(added[0].id);
                  notify(`${added.length} video ditambahkan ke Studio.`);
                }}
                className="w-full py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold"
              >
                <UploadCloud className="w-3.5 h-3.5 inline mr-1" />
                Ingest Nama File
              </button>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {videos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedVideoId(v.id);
                    setScrubSecond(v.coverSecond);
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    v.id === selectedVideo.id ? 'border-[#059669] bg-emerald-500/10' : subCls
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-[#059669]">
                    <span>Wave {v.wave}</span>
                    <StatusBadge status={v.status} />
                  </div>
                  <div className="text-xs font-bold mt-1 line-clamp-1">{v.judul}</div>
                  <div className={`text-[10px] font-mono truncate ${mutedCls}`}>{v.filename}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 9:16 SAFE ZONE PREVIEW */}
          <div className={`xl:col-span-4 rounded-2xl p-4 shadow-xs flex flex-col items-center ${cardCls}`}>
            <div className="w-full flex items-center justify-between mb-3">
              <span className="text-xs font-bold">Preview 9:16 & Safe Zone</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setOverlaySafeZone45((s) => !s)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold ${
                    overlaySafeZone45 ? 'bg-emerald-500/15 text-[#059669]' : subCls
                  }`}
                >
                  4:5
                </button>
                <button
                  type="button"
                  onClick={() => setOverlayMargin80((s) => !s)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold ${
                    overlayMargin80 ? 'bg-amber-500/15 text-amber-600' : subCls
                  }`}
                >
                  80px
                </button>
                <button
                  type="button"
                  onClick={() => setOverlayNativeUi((s) => !s)}
                  className={`px-2 py-1 rounded text-[10px] font-semibold ${
                    overlayNativeUi ? 'bg-slate-900 text-white' : subCls
                  }`}
                >
                  UI App
                </button>
              </div>
            </div>

            <div className="relative w-[264px] h-[468px] rounded-[28px] bg-[#F4F7F5] border-[6px] border-slate-900 shadow-xl overflow-hidden text-[#0F172A]">
              <div className="absolute top-5 inset-x-0 text-center font-extrabold text-sm tracking-tight">
                froyek<span className="text-[#059669]">.</span>
              </div>
              <div className="absolute inset-x-5 top-12 bg-white rounded-xl p-3 border border-[#E5EAE8] shadow-sm">
                <div className="text-[10px] font-bold text-[#059669]">{selectedVideo.coverHeadline}</div>
                <div className="mt-1 text-[10px] font-semibold">{selectedVideo.uiCardMetric}</div>
                <div className="text-[9px] text-[#5B6B7A] mt-0.5">{selectedVideo.uiCardSub}</div>
              </div>

              <div className="absolute inset-x-4 bottom-24 flex flex-col items-center">
                <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold text-center shadow">
                  {currentKineticText}
                </div>
              </div>

              {overlayMargin80 && (
                <div className="absolute inset-4 border border-amber-500/80 rounded-xl pointer-events-none" />
              )}
              {overlaySafeZone45 && (
                <div className="absolute inset-x-5 top-12 bottom-20 border-2 border-dashed border-[#059669] rounded-lg pointer-events-none" />
              )}
              {overlayNativeUi && (
                <div className="absolute inset-x-2 bottom-2 h-12 rounded-xl bg-rose-600/20 border border-rose-500/50 px-2.5 py-1 text-[9px] font-bold text-rose-950 pointer-events-none">
                  Area Caption Native TikTok / Reels / Shorts
                </div>
              )}
            </div>

            <div className="w-full mt-3 space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span>Scrubber Beat</span>
                <span className="font-mono text-[#059669]">00:{String(scrubSecond).padStart(2, '0')}</span>
              </div>
              <input
                type="range"
                min={0}
                max={selectedVideo.duration}
                value={scrubSecond}
                onChange={(e) => setScrubSecond(Number(e.target.value))}
                className="w-full accent-[#059669]"
              />
            </div>
          </div>

          {/* CAPTION & GUARDRAIL */}
          <div className={`xl:col-span-5 rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Editor Caption 4 Platform & Guardrail</h3>
              <button
                type="button"
                onClick={() => {
                  const core = selectedVideo.captions.tiktok.replace(/#\S+/g, '').trim();
                  setVideos((prev) =>
                    prev.map((v) =>
                      v.id === selectedVideo.id
                        ? {
                            ...v,
                            captions: {
                              tiktok: `${core} #froyek #kontraktorindonesia #rabrumah`,
                              youtube: `${v.judul.slice(0, 88)} #Shorts`,
                              instagram: `${core}\n\n#froyek #interiorindonesia`,
                              facebook: `${core} — froyek.com`,
                            },
                          }
                        : v
                    )
                  );
                  notify('Caption diadaptasi ke 4 platform.');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/10 text-[#059669]"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Adaptasi 4 Platform
              </button>
            </div>

            <div className="flex gap-1.5">
              {(['tiktok', 'youtube', 'instagram', 'facebook'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setEditorPlatform(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    editorPlatform === p ? 'bg-[#059669] text-white' : subCls
                  }`}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={selectedVideo.captions[editorPlatform]}
              onChange={(e) => {
                const val = e.target.value;
                setVideos((prev) =>
                  prev.map((v) =>
                    v.id === selectedVideo.id
                      ? { ...v, captions: { ...v.captions, [editorPlatform]: val } }
                      : v
                  )
                );
              }}
              className={`w-full p-3 rounded-xl text-xs leading-relaxed ${subCls}`}
            />

            {overclaimMatches.length > 0 ? (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-rose-600">
                  Tertahan Anti-Overclaim: {overclaimMatches.map((m) => m.bad).join(', ')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setVideos((prev) =>
                      prev.map((v) => {
                        if (v.id !== selectedVideo.id) return v;
                        const nextCaps = { ...v.captions };
                        (Object.keys(nextCaps) as PlatformKey[]).forEach((k) => {
                          let txt = nextCaps[k];
                          OVERCLAIM_RULES.forEach((r) => {
                            txt = txt.replace(r.regex, r.fix);
                          });
                          nextCaps[k] = txt;
                        });
                        return { ...v, status: 'ready', captions: nextCaps };
                      })
                    );
                    notify('Klaim berlebihan diperbaiki ke bahasa edukatif.');
                  }}
                  className="px-3 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                >
                  Perbaiki Otomatis
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-500/10 text-[#059669] text-xs font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                Lulus 6-Point Pre-Flight Audit & Zero Overclaim
              </div>
            )}

            <button
              type="button"
              disabled={overclaimMatches.length > 0}
              onClick={() => {
                const openSlot =
                  DAILY_WIB_SLOTS.find(
                    (s) => !scheduleJobs.some((j) => j.date === selectedCalendarDate && j.slot === s)
                  ) || '20:30';
                assignVideoToDateSlot(selectedCalendarDate, openSlot, selectedVideo);
                setActiveSubTab('jadwal');
              }}
              className="w-full py-2.5 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-40"
            >
              Jadwalkan Video Ini ke {selectedCalendarDate}
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: JADWAL & UPLOAD (4 VIEWS) */}
      {activeSubTab === 'jadwal' && (
        <div className="space-y-5">
          <div className={`rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 ${cardCls}`}>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'calendar', label: 'Kalender (Bulanan)', icon: Calendar },
                  { id: 'weekly_grid', label: 'Grid 5-Slot Mingguan', icon: Grid },
                  { id: 'kanban', label: 'Kanban Pipeline', icon: Columns },
                  { id: 'queue_log', label: 'Daftar Antrean & Log', icon: ListFilter },
                ] as const
              ).map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setScheduleView(v.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${
                      scheduleView === v.id ? 'bg-[#059669] text-white' : subCls
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {v.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleAutoFill5DailySlots(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#059669] text-white"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Fill 5 Slot Harian WIB
              </button>
              <button
                type="button"
                onClick={() => {
                  setScheduleJobs((prev) =>
                    prev.map((j) =>
                      j.status === 'failed'
                        ? { ...j, status: 'published', errorMsg: undefined, retryCount: j.retryCount + 1 }
                        : j
                    )
                  );
                  notify('Seluruh job gagal berhasil di-retry secara idempoten.');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Gagal
              </button>
              <button
                type="button"
                onClick={() => setQueuePaused((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold ${subCls}`}
              >
                <Power className="w-3.5 h-3.5" />
                {queuePaused ? 'Resume' : 'Kill Switch'}
              </button>
            </div>
          </div>

          {scheduleView === 'calendar' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className={`xl:col-span-8 rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">Kalender Desember 2026 (5 Slot WIB / Hari)</h3>
                  <span className={`text-xs ${mutedCls}`}>Klik tanggal untuk inspeksi slot</span>
                </div>
                <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-bold text-[#5B6B7A]">
                  {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => (
                    <div key={d}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {calendarDaysDec2026.map((cell) => {
                    if (cell.empty) return <div key={cell.key} className="h-24 rounded-xl" />;
                    const isSel = cell.dateStr === selectedCalendarDate;
                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => setSelectedCalendarDate(cell.dateStr)}
                        className={`h-24 p-2 rounded-xl border text-left flex flex-col justify-between transition overflow-hidden ${
                          isSel ? 'border-2 border-[#059669] bg-emerald-500/10' : subCls
                        }`}
                      >
                        <div className="flex items-center justify-between w-full text-xs font-bold">
                          <span>{cell.day}</span>
                          <span className="text-[9px] opacity-70">W{cell.wave}</span>
                        </div>
                        <div className="space-y-0.5 overflow-hidden w-full">
                          {cell.jobs.slice(0, 2).map((j) => (
                            <div
                              key={j.id}
                              className="text-[9px] font-mono truncate px-1 rounded bg-emerald-500/15 text-[#059669]"
                            >
                              {j.slot} {j.videoCode.slice(0, 8)}
                            </div>
                          ))}
                        </div>
                        <span className="text-[9px] font-bold text-[#059669]">{cell.jobs.length}/5 Slot</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={`xl:col-span-4 rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold text-[#059669]">Day Inspector WIB</div>
                    <h3 className="text-base font-bold">{selectedCalendarDate}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAutoFill5DailySlots(selectedCalendarDate)}
                    className="px-3 py-1.5 rounded-xl bg-[#059669] text-white text-xs font-semibold"
                  >
                    + Penuhi 5 Slot
                  </button>
                </div>

                {inspectorJobsBySlot.map(({ slot, job }) => (
                  <div key={slot} className={`p-3 rounded-xl space-y-2 ${subCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold">{slot} WIB</span>
                      {job ? <StatusBadge status={job.status} /> : <span className={`text-xs ${mutedCls}`}>Kosong</span>}
                    </div>
                    {job ? (
                      <>
                        <div className="text-xs font-bold">{job.videoTitle}</div>
                        <div className="flex items-center justify-between">
                          <div className="flex gap-1">
                            {job.platforms.map((p) => (
                              <PlatformBadge key={p} platform={p} compact />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setScheduleJobs((prev) => prev.filter((x) => x.id !== job.id))
                            }
                            className="p-1 text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAssignSlotModal({ date: selectedCalendarDate, slot })}
                        className="w-full py-1.5 rounded-lg border border-dashed border-[#059669] text-[#059669] text-xs font-semibold"
                      >
                        + Pilih Video Ready
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {scheduleView === 'weekly_grid' && (
            <div className={`rounded-2xl p-5 shadow-xs space-y-3 overflow-x-auto ${cardCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Matriks 7 Hari × 5 Slot Prime-Time WIB</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setWeekStartDay((d) => Math.max(1, d - 7))}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${subCls}`}
                  >
                    &larr; Sebelumnya
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekStartDay((d) => Math.min(25, d + 7))}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${subCls}`}
                  >
                    Berikutnya &rarr;
                  </button>
                </div>
              </div>
              <table className="w-full border-collapse text-xs min-w-[860px]">
                <thead>
                  <tr>
                    <th className={`p-2.5 border text-left ${subCls}`}>Slot WIB</th>
                    {Array.from({ length: 7 }).map((_, i) => {
                      const d = Math.min(31, weekStartDay + i);
                      return (
                        <th key={d} className={`p-2.5 border text-left ${subCls}`}>
                          {d} Des 2026
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {DAILY_WIB_SLOTS.map((slot) => (
                    <tr key={slot}>
                      <td className={`p-2.5 border font-mono font-bold ${subCls}`}>{slot}</td>
                      {Array.from({ length: 7 }).map((_, i) => {
                        const d = Math.min(31, weekStartDay + i);
                        const dStr = `2026-12-${String(d).padStart(2, '0')}`;
                        const job = scheduleJobs.find((j) => j.date === dStr && j.slot === slot);
                        return (
                          <td key={`${dStr}-${slot}`} className="p-2 border align-top">
                            {job ? (
                              <div className="space-y-1">
                                <StatusBadge status={job.status} />
                                <div className="font-mono text-[11px] truncate">{job.videoCode}</div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setAssignSlotModal({ date: dStr, slot })}
                                className="w-full py-3 rounded border border-dashed border-[#059669] text-[#059669] text-[11px] font-semibold"
                              >
                                + Assign
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {scheduleView === 'kanban' && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {(
                [
                  { key: 'queued', title: 'Queued WIB' },
                  { key: 'scheduled_remote', title: 'Scheduled Platform' },
                  { key: 'published', title: 'Published' },
                  { key: 'failed', title: 'Gagal / Retry' },
                ] as const
              ).map((col) => {
                const items = scheduleJobs.filter((j) => j.status === col.key).slice(-6);
                return (
                  <div key={col.key} className={`rounded-2xl p-4 shadow-xs space-y-2.5 ${cardCls}`}>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{col.title}</span>
                      <span>{items.length}</span>
                    </div>
                    {items.map((item) => (
                      <div key={item.id} className={`p-3 rounded-xl space-y-1.5 ${subCls}`}>
                        <div className="font-mono text-[10px] text-[#059669]">
                          {item.date} · {item.slot} WIB
                        </div>
                        <div className="text-xs font-bold">{item.videoTitle}</div>
                        <div className="flex gap-1">
                          {item.platforms.map((p) => (
                            <PlatformBadge key={p} platform={p} compact />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {scheduleView === 'queue_log' && (
            <div className={`rounded-2xl p-4 shadow-xs space-y-3 overflow-x-auto ${cardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">Log Antrean & Hash Idempotensi SHA-256</h3>
                <div className="flex gap-2">
                  <select
                    value={logFilterPlatform}
                    onChange={(e) => setLogFilterPlatform(e.target.value as 'all' | PlatformKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${subCls}`}
                  >
                    <option value="all">Semua Platform</option>
                    <option value="tiktok">TikTok</option>
                    <option value="youtube">YouTube</option>
                    <option value="instagram">Instagram</option>
                    <option value="facebook">Facebook</option>
                  </select>
                  <select
                    value={logFilterStatus}
                    onChange={(e) => setLogFilterStatus(e.target.value)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${subCls}`}
                  >
                    <option value="all">Semua Status</option>
                    <option value="queued">Queued</option>
                    <option value="scheduled_remote">Scheduled</option>
                    <option value="published">Published</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className={subCls}>
                    <th className="py-2.5 px-3">Waktu WIB</th>
                    <th className="py-2.5 px-3">Video</th>
                    <th className="py-2.5 px-3">Platform</th>
                    <th className="py-2.5 px-3">SHA-256</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAE8] dark:divide-slate-800">
                  {scheduleJobs
                    .filter((j) => {
                      if (logFilterPlatform !== 'all' && !j.platforms.includes(logFilterPlatform)) return false;
                      if (logFilterStatus !== 'all' && j.status !== logFilterStatus) return false;
                      return true;
                    })
                    .slice(-15)
                    .reverse()
                    .map((j) => (
                      <tr key={j.id}>
                        <td className="py-2.5 px-3 font-mono">
                          {j.date} · {j.slot}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">{j.videoCode}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex gap-1">
                            {j.platforms.map((p) => (
                              <PlatformBadge key={p} platform={p} compact />
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">{j.sha256}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={j.status} />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {j.status !== 'published' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleJobs((prev) =>
                                  prev.map((x) => (x.id === j.id ? { ...x, status: 'published' } : x))
                                );
                                notify(`${j.videoCode} ditayangkan.`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#059669] text-white text-[11px] font-semibold"
                            >
                              Upload
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#059669] font-semibold">
                              Live <ExternalLink className="w-3 h-3" />
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 6: ANALITIK PERFORMA */}
      {activeSubTab === 'analitik' && (
        <div className="space-y-5">
          <div className={`rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-2 ${cardCls}`}>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'tiktok', 'youtube', 'instagram', 'facebook'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setAnalyticPlatform(p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                    analyticPlatform === p ? 'bg-[#059669] text-white' : subCls
                  }`}
                >
                  {p === 'all' ? 'Semua 4 Platform' : p.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const header = 'Angle,Posts,Views,Retention,ER,Clicks';
                const rows = ANGLE_STATS_7.map(
                  (r) => `"${r.angle}",${r.posts},"${r.views}","${r.retention}","${r.er}",${r.clicks}`
                );
                const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'froyek_content_analytics.csv';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold ${subCls}`}
            >
              <Download className="w-3.5 h-3.5" />
              Unduh CSV
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Views Lintas Platform', val: '1.48M', sub: '+38.4% di Wave 2' },
              { label: 'Rata-rata Retensi 3 Detik', val: '66.4%', sub: 'Target >= 60%' },
              { label: 'Engagement Rate (ER)', val: '8.9%', sub: '131.8K Interaksi' },
              { label: 'Klik Profil ke froyek.com', val: '4,010', sub: '2.71% CTR Organik' },
            ].map((k) => (
              <div key={k.label} className={`rounded-2xl p-4 shadow-xs ${cardCls}`}>
                <div className={`text-xs ${mutedCls}`}>{k.label}</div>
                <div className="text-2xl font-bold mt-1 tabular-nums">{k.val}</div>
                <div className="text-[11px] font-semibold text-[#059669] mt-0.5">{k.sub}</div>
              </div>
            ))}
          </div>

          <div className={`rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
            <h3 className="text-sm font-bold">Tren Views Harian & Retensi</h3>
            <svg viewBox="0 0 700 210" className="w-full h-52">
              {ANALYTICS_DAILY.map((row, idx) => {
                const cx = 60 + idx * 95;
                const val =
                  analyticPlatform === 'tiktok'
                    ? row.tt
                    : analyticPlatform === 'youtube'
                    ? row.yt
                    : analyticPlatform === 'instagram'
                    ? row.ig
                    : analyticPlatform === 'facebook'
                    ? row.fb
                    : row.tt + row.yt + row.ig + row.fb;
                const h = Math.max(10, (val / maxDailyViews) * 140);
                return (
                  <g key={row.day} onMouseEnter={() => setHoveredChartIdx(idx)} className="cursor-pointer">
                    <rect
                      x={cx - 18}
                      y={175 - h}
                      width="36"
                      height={h}
                      rx="6"
                      fill={hoveredChartIdx === idx ? '#059669' : '#CBD5E1'}
                    />
                    <text x={cx} y="196" textAnchor="middle" fontSize="11" fill="#5B6B7A" fontWeight="600">
                      {row.day}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className={`rounded-2xl p-4 shadow-xs overflow-x-auto ${cardCls}`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold">Evaluasi 7 Angle Edukasi Froyek</h3>
              <Layers className="w-4 h-4 text-[#059669]" />
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={subCls}>
                  <th className="py-2.5 px-3">Angle</th>
                  <th className="py-2.5 px-3">Video</th>
                  <th className="py-2.5 px-3">Views</th>
                  <th className="py-2.5 px-3">Retensi</th>
                  <th className="py-2.5 px-3">ER</th>
                  <th className="py-2.5 px-3 text-right">Klik froyek.com</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE8] dark:divide-slate-800">
                {ANGLE_STATS_7.map((r) => (
                  <tr key={r.angle}>
                    <td className="py-2.5 px-3 font-bold">{r.angle}</td>
                    <td className="py-2.5 px-3 font-mono">{r.posts}</td>
                    <td className="py-2.5 px-3 font-semibold">{r.views}</td>
                    <td className="py-2.5 px-3 font-bold text-[#059669]">{r.retention}</td>
                    <td className="py-2.5 px-3">{r.er}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">{r.clicks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL QR STUDIO */}
      {qrModalAcc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Login QR Studio — {qrModalAcc.handle}</h3>
              <button type="button" onClick={() => setQrModalAcc(null)} className={`p-1.5 rounded-lg ${subCls}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className={`p-6 rounded-2xl flex flex-col items-center gap-3 ${subCls}`}>
              <QrCode className="w-32 h-32 text-[#059669]" />
              <p className="text-xs text-center">
                Scan QR sesi Playwright dari aplikasi {qrModalAcc.platformName} untuk menyimpan sesi di Worker Contabo.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAccounts((prev) =>
                    prev.map((a) =>
                      a.id === qrModalAcc.id
                        ? { ...a, status: 'connected', authMode: 'studio_session', expiresText: 'Sesi Aktif 30 Hari' }
                        : a
                    )
                  );
                  setQrModalAcc(null);
                  notify('Sesi Studio berhasil ditautkan!');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                Tandai Sesi Aktif
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MCP CONFIG */}
      {mcpConfigModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-lg rounded-2xl p-5 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Konfigurasi mcp_config.json</h3>
              <button type="button" onClick={() => setMcpConfigModal(false)} className={`p-1.5 rounded-lg ${subCls}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto">
              {mcpJsonConfig}
            </pre>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(mcpJsonConfig);
                  setMcpConfigModal(false);
                  notify('mcp_config.json disalin ke clipboard!');
                }}
                className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold"
              >
                Salin JSON
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ASSIGN VIDEO SLOT */}
      {assignSlotModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Pilih Video · {assignSlotModal.date} ({assignSlotModal.slot} WIB)
              </h3>
              <button type="button" onClick={() => setAssignSlotModal(null)} className={`p-1.5 rounded-lg ${subCls}`}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {videos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    assignVideoToDateSlot(assignSlotModal.date, assignSlotModal.slot, v);
                    setAssignSlotModal(null);
                  }}
                  className={`w-full text-left p-3 rounded-xl border hover:border-[#059669] ${subCls}`}
                >
                  <div className="font-mono text-[11px] font-semibold text-[#059669]">{v.filename}</div>
                  <div className="text-xs font-bold mt-0.5">{v.judul}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
