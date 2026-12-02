# 07 · Fondasi Data Master, Keamanan RLS & Infrastruktur

- **Route / Permukaan:** `/app/database` · `/app/rab/ahsp-import` · Supabase Cloud · GitHub Actions CI/CD
- **Lokasi Kode:** `apps/web/src/pages/DatabaseMaster.tsx`, `apps/web/src/pages/rab/AhspImport.tsx`, `my-supabase-project/supabase/`, `.github/workflows/`
- **Bobot Ekosistem:** `10%`
- **Skor Terkini:** **52 / 100** (raw `70`, dibatasi `2` blocker KRITIS keamanan/deploy) · Target: `92 / 100`
- **Status:** `INDIKATIF_BETA`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `PLAN_AGENT_100.md` · `docs/migration/orch/FINAL.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 76 |
| Akurasi Data | 72 |
| Kelengkapan Fitur | 76 |
| Keamanan & Deploy | 40 |
| Pengujian Otomatis | 80 |

## Sudah Selesai & Terbukti
- **`07-D1` Rotasi & sinkronisasi secret key Supabase baru ke GitHub Secrets & Vercel (`T5`):** Layanan portal tetap berjalan mulus dengan publishable/secret key baru.
- **`07-D2` Hardening storage AI key sisi klien + penulisan SQL Fase 6 & `planner-ai-proxy` lokal:** AI key dipindah ke `sessionStorage`/memori dan skema hardening tersedia di repo.

## Belum Selesai / Blocker Terbuka
- **`07-R1` [KRITIS] Deploy migrasi SQL `20261121130000_phase6_rls_and_secrets_hardening.sql` & Edge Function `planner-ai-proxy` ke produksi:** Proteksi trigger kolom istimewa & penyimpanan secret server-side belum aktif di produksi (`FIX_FINAL_REPORT.md` §6).
- **`07-R2` [KRITIS] Nonaktifkan legacy JWT `anon` & `service_role` keys pasca audit klien:** Legacy JWT keys masih aktif di Supabase Dashboard sebagai masa transisi (`docs/migration/orch/FINAL.md`).
- **`07-R3` [TINGGI] Perbaiki tes gagal bawaan `g10ChannelsAndProactiveSim.test.ts` & merge branch aktif ke `main`:** Menyatukan `fix/audit-1`, `feat/rab-engine-akurasi`, & `feat/architect-studio-froyek-sync`.

## Riwayat Update Agent
- **2026-12-01 — Security & Infra Auditor (`52/100`):** Key baru sudah sinkron; skor ditahan karena migrasi RLS hardening belum dideploy dan legacy keys masih aktif.
- **2026-12-02 — UI/UX Design System Architect (`52/100`):** Unifikasi token desain RAB Architectural Studio (`#F4F7F5`, `#157F5F`/`#064E3B`, `#E5EAE8`, `18px`, segmented controls) pada `apps/web` & `apps/landing` di branch preview `feat/rab-design-system` (belum di-merge ke `main`).

