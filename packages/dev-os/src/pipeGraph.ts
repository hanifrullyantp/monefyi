export type PipeStatus = "NYAMBUNG" | "SEBAGIAN" | "BELUM NYAMBUNG";

export interface PipeNode {
  id: string;
  label: string;
  area: string;
  evidence: string[];
}

export interface PipeEdge {
  id: string;
  from: string;
  to: string;
  status: PipeStatus;
  mechanism: string;
  missing: string;
}

const nodes: PipeNode[] = [
  { id: "content", label: "Konten Multi-Platform & Landing", area: "Akuisisi", evidence: ["apps/landing/src"] },
  { id: "crm", label: "CRM Leads / WA", area: "Akuisisi", evidence: ["apps/landing/src/components/admin/crm"] },
  { id: "onboarding", label: "OwnerWizard Onboarding", area: "Akuisisi", evidence: ["apps/web/src/pages/onboarding/OwnerWizard.tsx"] },
  { id: "dashboard", label: "Dashboard Proyek", area: "Proyek", evidence: ["apps/web/src/pages/Projects.tsx"] },
  { id: "estimator", label: "Estimator Penawaran", area: "Estimasi", evidence: ["apps/web/src/pages/estimator", "apps/web/src/services/rabService.ts"] },
  { id: "rab", label: "Engine RAB & AHSP · Denah 2D & Auto-MEP", area: "Estimasi", evidence: ["modul-rab-arena/src/integration/houseScene.ts", "data/katalog"] },
  { id: "3d-kitchen", label: "3D Froyek · Kitchen Set", area: "Desain", evidence: ["HouseSceneV1 RAB bridge"] },
  { id: "3d-interior", label: "3D Froyek · Interior / Built-in", area: "Desain", evidence: ["HouseSceneV1 RAB bridge"] },
  { id: "3d-house", label: "3D Froyek · Rumah Tinggal (HouseSceneV1)", area: "Desain", evidence: ["modul-rab-arena/src/integration/houseScene.ts"] },
  { id: "share-render", label: "ARsitek / Share 3D View & AI Render Visual", area: "Desain", evidence: ["apps/web/src/services/froyek3dBridge.ts"] },
  { id: "offer", label: "Penawaran PDF / WA", area: "Sales", evidence: ["apps/web/src/pages/estimator"] },
  { id: "active-project", label: "Closing → Proyek Aktif & Pagu RAP", area: "Eksekusi", evidence: ["apps/web/src/pages/Projects.tsx"] },
  { id: "people", label: "SDM & Absensi → Payroll", area: "Eksekusi", evidence: ["apps/web/src/pages/HrEmployees.tsx", "apps/web/src/pages/WorkerDashboard.tsx"] },
  { id: "finance", label: "Finance V2 Ledger & Laba Rugi", area: "Keuangan", evidence: ["apps/web/src/pages/finance-v2", "packages/domain/src"] },
  { id: "kanban", label: "Dev Kanban", area: "Otomasi", evidence: ["apps/web/src/services/developerWorkspaceTrackBService.ts"] },
  { id: "agents", label: "Chat WA / Telegram / Agen Manajer Otonom", area: "Otomasi", evidence: ["packages/domain/src/unifiedAgentGateway.ts", "packages/domain/src/channelGateway.ts"] },
];

const edges: PipeEdge[] = [
  { id: "acq-content-crm", from: "content", to: "crm", status: "SEBAGIAN", mechanism: "Form lead dan kanal WhatsApp menuju CRM.", missing: "Pelacakan sumber lead lintas kanal belum seragam." },
  { id: "acq-crm-onboarding", from: "crm", to: "onboarding", status: "SEBAGIAN", mechanism: "Lead diarahkan ke onboarding akun pemilik.", missing: "OwnerWizard langkah 2–3 masih placeholder." },
  { id: "acq-onboarding-dashboard", from: "onboarding", to: "dashboard", status: "SEBAGIAN", mechanism: "Workspace pemilik membuka dashboard proyek.", missing: "Pembuatan proyek dan undangan anggota belum lengkap." },
  { id: "estimate-dashboard-estimator", from: "dashboard", to: "estimator", status: "SEBAGIAN", mechanism: "Navigasi dashboard menuju estimator.", missing: "Validasi akses dan konteks proyek lintas alur." },
  { id: "estimate-estimator-rab", from: "estimator", to: "rab", status: "SEBAGIAN", mechanism: "rabService dan kontrak kalkulasi RAB.", missing: "03-R1-DB dan gate 03-R4 masih terbuka." },
  { id: "design-rab-kitchen", from: "rab", to: "3d-kitchen", status: "SEBAGIAN", mechanism: "Ekspor scene proyek melalui kontrak HouseSceneV1.", missing: "Lampiran balik hasil dan biaya ke penawaran belum terverifikasi." },
  { id: "design-rab-interior", from: "rab", to: "3d-interior", status: "SEBAGIAN", mechanism: "Payload scene dan jembatan estimator.", missing: "Sinkronisasi hasil built-in ke RAB perlu bukti per mode." },
  { id: "design-rab-house", from: "rab", to: "3d-house", status: "NYAMBUNG", mechanism: "exportHouseScene/applyHouseSceneToProject dengan HouseSceneV1.", missing: "Deploy dan verifikasi produksi tidak dibuktikan di sini." },
  { id: "design-estimator-house", from: "estimator", to: "3d-house", status: "SEBAGIAN", mechanism: "Estimator meneruskan konteks proyek ke jembatan RAB/3D.", missing: "Round-trip penuh dari penawaran belum terverifikasi." },
  { id: "design-house-visual", from: "3d-house", to: "share-render", status: "SEBAGIAN", mechanism: "Share view dan layanan visual melalui bridge aplikasi.", missing: "Hasil render belum terbukti terlampir ke RAB dan estimator." },
  { id: "design-visual-rab", from: "share-render", to: "rab", status: "SEBAGIAN", mechanism: "Hasil visual/volume dapat dipetakan lewat scene contract.", missing: "Lampiran render dan kalkulasi balik belum tersambung end-to-end." },
  { id: "design-visual-offer", from: "share-render", to: "offer", status: "BELUM NYAMBUNG", mechanism: "Target integrasi hasil visual ke dokumen penawaran.", missing: "Belum ada bukti attachment visual otomatis pada PDF/WA." },
  { id: "sales-closing-project", from: "offer", to: "active-project", status: "SEBAGIAN", mechanism: "Closing menginisiasi proyek dan RAP.", missing: "Konsistensi data penawaran-ke-RAP perlu tes lintas layanan." },
  { id: "ops-people-finance", from: "people", to: "finance", status: "SEBAGIAN", mechanism: "Payroll dan layanan jurnal Finance V2.", missing: "Posting jurnal payroll end-to-end belum terverifikasi." },
  { id: "ops-project-people", from: "active-project", to: "people", status: "SEBAGIAN", mechanism: "Penugasan SDM, absensi, geofence dan SiNERAP.", missing: "Validasi perangkat/absensi belum lengkap di semua kanal." },
  { id: "finance-rab-feedback", from: "finance", to: "rab", status: "BELUM NYAMBUNG", mechanism: "Feedback realisasi untuk kalibrasi harga.", missing: "Loop kalibrasi terukur belum terbukti." },
  { id: "agent-project", from: "agents", to: "active-project", status: "SEBAGIAN", mechanism: "Gateway agen dan operasi proyek.", missing: "Cakupan perintah CRUD kanal belum seragam." },
  { id: "agent-finance", from: "agents", to: "finance", status: "SEBAGIAN", mechanism: "Unified agent gateway menuju domain keuangan.", missing: "Akses dan audit trail tiap intent perlu pemastian." },
  { id: "agent-kanban", from: "agents", to: "kanban", status: "BELUM NYAMBUNG", mechanism: "Target operasi kartu Kanban dari chat/agen.", missing: "Route API dev-kanban tidak tersedia di checkout ini." },
];

export function getPipeGraph() {
  return { nodes, edges };
}
