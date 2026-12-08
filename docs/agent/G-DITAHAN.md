# G-DITAHAN — Daftar Fitur UI Lama yang Ditahan di Belakang Flag

Dokumen ini mencatat komponen dan halaman UI AI dari fase sebelumnya yang **tidak dihapus** (kode tetap utuh untuk kompatibilitas dan rollback), tetapi **ditahan (`default = false`)** pada Fase G agar pemilik melihat satu pengalaman sederhana: **Skor Kesehatan Bisnis di Ringkasan -> tombol "Scan & perbaiki" -> Chat AI Froyek**.

Pengaturan flag tersimpan per organisasi di `apps/web/src/lib/chat/uiFeatureFlags.ts` (dan dapat diaktifkan kembali kapan saja oleh developer/admin melalui tab **Developer Admin -> Panel Agen AI -> Flag Fitur UI Fase G** serta didukung skema DB `planner_ui_feature_flags`).

| Flag | Default | Area yang Ditahan | Lokasi Kode Utuh | Pengganti di Fase G |
|---|---|---|---|---|
| `ui.kantorAi` | `false` | Tautan menu & tampilan penuh halaman `/app/kantor-agen` (jika dibuka saat flag `false`, diarahkan ramah ke `/app/chat`) | `apps/web/src/pages/AgentOfficePage.tsx` | Halaman penuh `/app/chat` (`ChatPage.tsx`) & modal `FroyekAiChatModal` |
| `ui.rencanaPage` | `false` | Halaman rencana kerja terpisah (`/app/kantor-agen` sub-tab rencana / halaman rencana) | `apps/web/src/components/agent/OrchestratorPlanPage.tsx` | Kartu tindakan & kartu keputusan scan langsung di dalam thread chat (`ChatMessageBlocks.tsx`) |
| `ui.agentStrip` | `false` | Sarang 3D (`AgentOfficeAtomCanvas`) dan strip banyak agen di Hero Dashboard | `apps/web/src/components/dashboard/futuristic/HeroSection.tsx`, `AgentHiveCard.tsx` | Kartu tunggal Skor Kesehatan Bisnis (`BusinessHealthSummaryCard.tsx`) dan satu chat asisten |
| `ui.notifikasiAiCard` | `false` | Kartu Notifikasi AI terpisah di Dashboard | `apps/web/src/components/dashboard/futuristic/NotificationAiCard.tsx` | Ringkasan masalah + tombol `Scan & perbaiki` yang langsung membuka chat |
| `ui.rencanaCard` | `false` | Kartu Rencana Orkestrator di Dashboard | `apps/web/src/components/dashboard/futuristic/OrchestratorPlanCard.tsx` | Proses perbaikan latar belakang + kartu keputusan scan dengan Undo |
| `ui.agentDrawer` | `false` | Laci detail agen / modal kerja manajer per agen | `apps/web/src/components/agent/AgentWorkDrawer.tsx`, `ManagerWorkspaceModal.tsx` | Lipatan `<details>` **"Lihat langkah AI"** di dalam pesan balasan chat |

## Mesin Backend & Keamanan yang Tetap Dipakai Penuh (Tidak Ditahan)
Seluruh mesin domain tetap aktif dan menjadi tulang punggung Chat AI Pusat:
- Pendeteksi & skor kesehatan bisnis non-jenuh (`agent-core/src/businessAuditor.ts`)
- Orkestrator rencana & langkah (`agent-core/src/planOrchestrator.ts`)
- Registri alat 14 fungsi (`agent-core/src/registry.ts`)
- Tingkat otonomi `L0–L3`, `L2_SAFE_AUTO_ALLOWLIST`, `29` intent `NEVER_AUTONOMOUS_ACTIONS`, `kill_switch`, `planner_reversible_actions` (Undo), `evidence_refs`
- Kamus label bahasa awam (`apps/web/src/lib/agent/workItemLabels.ts`)
