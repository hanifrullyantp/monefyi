# Progress: Unified Ecosystem

## Checkpoint Wave A — 2026-12-23

Status: selesai.

- UM-01: invariant layout dan backsplash selesai.
  - Default proyek baru: `wallGap=620`, backsplash 600 mm, countertop 20 mm.
  - Relayout wall/corner wall/hood memakai helper bersama.
  - Legacy project dengan `wallGap=500` dipertahankan.
- UM-02: field kabinet dan ProjectDoc round trip selesai.
  - Tier height/depth, gas access, toe kick color, dan lima corner door style dipertahankan.
  - Dokumen lama tetap valid.
- UM-03: geometri kabinet selesai.
  - Dua susun, tier depth, gas rack styles, `open_corner`, dan toe kick color telah diuji.

Verifikasi setiap tiket:

- Studio typecheck: exit code 0.
- Focused Vitest: exit code 0.
- Independent QA pass: exit code 0 untuk UM-01, UM-02, dan UM-03.

Catatan: working tree memiliki perubahan unrelated yang sudah ada sebelumnya. Tidak ada generated JSON atau `workflowDiagramUri.ts` yang disentuh oleh Wave A.

Berikutnya: UM-04 parser lokal Lapis 0 dan enam zona material.

## Checkpoint Batch 2 — UM-04–UM-06 — 2026-12-23

Status: checkpoint selesai untuk tiga tiket berikut. Batch ini tidak menyatakan seluruh fitur produk Wave B telah delivered.

1. **UM-04 — Studio full.**
   - Verifikasi Studio full: 43 files / 236 tests.

2. **UM-05 — Studio full dan Web initial.**
   - Verifikasi Studio full: 44 files / 239 tests.
   - Verifikasi Web exact initial 5s PDF timeout, lalu isolated exit 0: 158 / 1047 as observed.

3. **UM-06 — Auth flow implementation lokal.**
   - Verifikasi final exact Web `tsc` dan Vitest: exit 0, dengan 187 / 1274.
   - Implementasi masih local only: JWT diperlukan untuk create; one-time code exchange menghasilkan opaque session.
   - Deployment config untuk mixed auth disiapkan dengan `verify_jwt=false` dan authentication di dalam handler.
   - Deno check dan verifikasi Supabase RLS dua organisasi belum selesai.
   - Belum deploy.

Berikutnya: UM-07.

## Checkpoint Batch 3 — UM-07–UM-09 — 2026-12-23

Status: checkpoint selesai untuk tiga tiket berikut. Tidak ada deployment dan checkpoint ini tidak membuat klaim skor readiness.

1. **UM-07 — Studio V3 nested preview dan notices.**
   - Verifikasi Studio typecheck: exit code 0.
   - Verifikasi full Vitest: 45 files / 247 tests.
   - V3 nested preview dan notices telah diperbaiki.
   - Integrasi WPC/kernel secara eksplisit ditunda.

2. **UM-08 — Studio dan Web Manager.**
   - Verifikasi Studio typecheck: exit code 0.
   - Verifikasi full Vitest: 46 files / 253 tests.
   - Verifikasi Web typecheck: exit code 0.
   - Manager mengecualikan BroadcastChannel dan finite origins; legacy HouseScene dipertahankan.

3. **UM-09 — Web intent router dan handoff.**
   - Verifikasi Web typecheck: exit code 0 setelah 235.88s.
   - Verifikasi focused: 2 files / 7 tests.
   - Implementasi mencakup four intent router, org-scoped CAS, demo mode, dan handoff body.

Berikutnya: UM-10.

## Checkpoint Batch 4 / Final Implementation — UM-10–UM-12 — 2026-12-23

Status: seluruh tiket implementasi UM-01–UM-12 selesai. Tidak ada production deployment. Checkpoint ini tidak menaikkan skor readiness.

1. **UM-10 — Web handoff implementation.**
   - Web typecheck: exit code 0.
   - Focused verification: 7 tests.
   - Full Web verification berikutnya: 190 files / 1288 tests.

2. **UM-11 — Studio implementation.**
   - Studio typecheck: exit code 0.
   - Full Studio verification: 47 files / 257 tests.
   - Lima pass telah dilakukan dengan no-credit, no-synthetic, dan fail-closed drift.
   - Browser visual verification belum dilakukan.

3. **UM-12 — Web implementation.**
   - Web typecheck: exit code 0.
   - Focused verification: 8 tests.
   - Full Web verification: 191 files / 1296 tests.
   - Verifikasi mencakup trust binding, atomic dedupe, drift <=0.35, poster, dan roundtrip.

Catatan handoff dan readiness:

- Integrasi WPC/kernel ditunda.
- Handoff config, Deno, dan live RLS masih pending.
- Readiness ledger dan dokumen readiness belum diperbarui.
- Skor readiness tidak dinaikkan.
