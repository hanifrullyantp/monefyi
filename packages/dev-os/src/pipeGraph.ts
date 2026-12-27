import { moduleChecks, type LedgerModule, type PipeChain, type PipeEdge as ViewPipeEdge, type PipeNode as ViewPipeNode, type PipeStatus as ViewPipeStatus } from "./views";

interface Arrow {
  id: string; alur: string; dari: string; ke: string; status: string;
  ringkas: string; kekurangan: string; bukti?: string; statusDeploy?: string; langkahPerbaikan?: string;
}
interface Relation {
  id: string; from: string; to: string; kind: string; label: string; description?: string; protocol?: string;
}
interface IndexedRelation {
  id: string; status: string; codePaths: string[]; missingEndpoints: string[]; missingDeclaredPaths: string[];
  tableDefinitions?: Array<{ table: string; path: string }>;
}
export interface SystemIndex {
  modules: Array<{ id: string; paths: { files: string[] } }>;
  routes: Array<{ file: string; path: string; status: string; moduleId: string }>;
  paths: { documents: string[]; migrations: string[]; tests: string[]; edgeFunctions: string[] };
  relations: IndexedRelation[];
}
interface GraphSources {
  arrows: readonly Arrow[];
  workflow: readonly { id: string; arrowId: string | null; label: string }[];
  workflowNodes?: readonly {
    id: string; title: string; moduleCode: string; status: string; human: string;
    gap: string; fix: string; arrowIds: string[]; technical: { files: string[] };
  }[];
  relations: readonly Relation[];
  modules: readonly LedgerModule[];
  index: SystemIndex;
}
const statusOf = (status?: string): ViewPipeStatus => {
  if (status === "SIAP") return "SIAP";
  if (status === "SEBAGIAN" || status === "PARSIAL") return "SEBAGIAN";
  if (status === "BELUM_RUSAK" || status === "BROKEN_MAPPING" || status === "PUTUS" || status === "CORS MISMATCH") return "BELUM NYAMBUNG";
  return "BELUM DICEK";
};

export function indexedPaths(index: SystemIndex) {
  return new Set([
    ...Object.values(index.paths).flat(), ...index.modules.flatMap(module => module.paths.files),
    ...index.routes.map(route => route.file),
  ]);
}

export function buildPipeGraphs({ arrows, workflow, workflowNodes = [], relations, modules, index }: GraphSources) {
  const moduleById = new Map(modules.map(module => [module.id, module]));
  const indexed = new Map(index.relations.map(relation => [relation.id, relation]));
  const paths = indexedPaths(index);
  const routeByFile = new Map(index.routes.map(route => [route.file, route]));
  const fromLedger = relations.map((relation): PipeChain => {
    const source = indexed.get(relation.id);
    const status = statusOf(source?.status);
    const endpoints = [relation.from, relation.to].map(id => moduleById.get(id));
    const missing = [...(source?.missingEndpoints ?? []), ...(source?.missingDeclaredPaths ?? [])];
    return {
      id: relation.id, title: relation.label, group: "Relasi ledger", status,
      description: [relation.description, relation.protocol].filter(Boolean).join(" · "),
      moduleCode: endpoints[0]?.code,
      docPaths: endpoints.flatMap(module => module ? [module.docPath] : []),
      codePaths: (source?.codePaths ?? []).filter(path => paths.has(path)),
      checks: [
        ...missing.map((path, i) => ({ id: `${relation.id}-missing-${i}`, title: path, pass: false })),
        { id: relation.id, title: "Verifikasi koneksi produksi", detail: source?.status, pass: false },
      ],
      nodes: [relation.from, relation.to].map((id, i) => ({
        id, label: endpoints[i]?.shortName ?? id, column: i ? 3 : 0,
      })),
      edges: [{ id: relation.id, from: relation.from, to: relation.to, status,
        both: relation.kind === "sync_2way" }],
    };
  });
  const fromWorkspace = arrows.map((arrow): PipeChain => {
    const status = statusOf(arrow.status);
    const id = (label: string) => `workspace:${arrow.alur}:${label}`;
    const candidates = arrow.bukti?.match(/(?:apps|packages|modul-rab-arena|my-supabase-project|scripts)\/[\w./[\]-]+/g) ?? [];
    return {
      id: arrow.id, title: `${arrow.dari} → ${arrow.ke}`, group: `Workspace · ${arrow.alur}`, status,
      description: arrow.ringkas, impact: arrow.kekurangan, sourceStatus: arrow.status, nextAction: arrow.langkahPerbaikan,
      docPaths: [], codePaths: [...new Set(candidates.filter(path => paths.has(path)))],
      checks: [
        { id: arrow.id, title: status, detail: arrow.statusDeploy ?? arrow.bukti, pass: status === "SIAP" },
        ...(arrow.kekurangan && status !== "SIAP" ? [{ id: `${arrow.id}-gap`, title: arrow.kekurangan, pass: false }] : []),
      ],
      nodes: [{ id: id(arrow.dari), label: arrow.dari, column: 0 }, { id: id(arrow.ke), label: arrow.ke, column: 3 }],
      edges: [{ id: arrow.id, from: id(arrow.dari), to: id(arrow.ke), status }],
    };
  });
  const evidenceById = new Map([...fromLedger, ...fromWorkspace].map(chain => [chain.id, chain]));
  const brokenWorkflow = workflowNodes.flatMap((item): PipeChain[] => {
    const status = statusOf(item.status);
    if (status !== "BELUM NYAMBUNG") return [];
    const connected = item.arrowIds.flatMap(id => evidenceById.get(id) ?? []);
    if (!connected.length) return [];
    return [{
      id: item.id, title: item.title, moduleCode: item.moduleCode, group: "Workflow",
      description: item.human, sourceStatus: item.status, status, impact: item.gap, nextAction: item.fix,
      codePaths: [...new Set([...item.technical.files.map(file => file.split(":")[0]), ...connected.flatMap(chain => chain.codePaths)])].filter(path => paths.has(path)),
      docPaths: [], checks: [{ id: item.id, title: item.gap, pass: false }],
      nodes: [...new Map(connected.flatMap(chain => chain.nodes).map(node => [node.id, node])).values()],
      edges: connected.flatMap(chain => chain.edges),
    }];
  });
  for (const edge of workflow) {
    const evidence = edge.arrowId && evidenceById.get(edge.arrowId);
    if (evidence) evidenceById.set(edge.id, { ...evidence, id: edge.id, title: edge.label });
  }
  function businessFlow(
    id: string, title: string, nodes: ViewPipeNode[],
    links: Array<[string, string, string, boolean?]>,
    moduleCode: string, note: string,
  ): PipeChain {
    const module = modules.find(module => module.code === moduleCode);
    const used = links.flatMap(([, , source]) => {
      const evidence = evidenceById.get(source);
      return evidence ? [evidence] : [];
    });
    const ledgerEvidence = (id: string) => modules.flatMap(module => module.doneItems).find(item => item.id === id);
    const edges = links.flatMap(([from, to, source, both]): ViewPipeEdge[] => {
      const evidence = evidenceById.get(source);
      if (!evidence && !ledgerEvidence(source)) return [];
      return [{ id: `${id}-${source}`, from, to, status: evidence?.status ?? "SEBAGIAN", both }];
    });
    const checks = new Map([...used.flatMap(chain => chain.checks), ...moduleChecks(module)].map(check => [check.id, check]));
    return {
      id, title, group: "Alur utama", status: edges.some(edge => edge.status === "BELUM NYAMBUNG") ? "BELUM NYAMBUNG" : "SEBAGIAN",
      description: note, moduleCode, nodes, edges,
      checks: [...checks.values(), ...links.flatMap(([, , source]) => {
        const item = ledgerEvidence(source);
        return item && !checks.has(source) ? [{ id: source, title: item.title, pass: true, detail: item.evidence }] : [];
      })],
      codePaths: [...new Set(used.flatMap(chain => chain.codePaths))],
      docPaths: [...new Set([...(module ? [module.docPath] : []), ...used.flatMap(chain => chain.docPaths)])],
    };
  }
  const node = (id: string, label: string, column: number): ViewPipeNode => ({ id, label, column });
  const business = [
    businessFlow("estimasi", "Pekerjaan baru → Penawaran → Proyek", [
      node("dashboard", "Dashboard", 0), node("estimator", "Estimator", 1), node("rab", "Engine RAB", 1),
      node("studio", "3D Froyek", 2), node("quote", "Penawaran PDF / WA", 2), node("closing", "Closing Proyek (RAP)", 3),
    ], [
      ["estimator", "studio", "C1"], ["studio", "rab", "rel-02-03", true], ["rab", "estimator", "rel-03-04"],
      ["studio", "quote", "rel-02-04"], ["estimator", "quote", "04-D5"], ["quote", "closing", "A3"],
    ], "04", "Penawaran bisa menjadi proyek dan RAP. Konversi DP dan item kerja masih perlu penguatan. Sambungan langsung Dashboard → Estimator belum memiliki bukti koneksi di sumber pipa."),
    businessFlow("operasi", "Proyek aktif → SDM → Finance V2", [
      node("closing", "Closing (RAP)", 0), node("project", "Proyek Aktif", 1), node("lapangan", "Pelaporan Lapangan", 1),
      node("attendance", "Absensi", 1), node("payroll", "HR & Payroll", 2),
      node("finance", "Finance V2", 3), node("dashboard", "Dashboard", 3),
    ], [
      ["closing", "project", "rel-04-05"], ["project", "lapangan", "wf-e12"], ["lapangan", "attendance", "wf-e13"], ["attendance", "payroll", "E2"],
      ["payroll", "finance", "D5"], ["project", "finance", "rel-05-06"],
    ], "05", "Absensi dapat masuk ke payroll. Posting payroll ke jurnal masih bermasalah. Sambungan Finance V2 → Dashboard belum tercatat sebagai sambungan terverifikasi."),
    businessFlow("manajer", "Satu Manajer AI ↔ Modul inti", [
      node("manager", "Satu Manajer AI", 0), node("project", "Proyek & SDM", 1),
      node("finance", "Finance V2", 2), node("purchasing", "Purchasing", 3),
    ], [
      ["manager", "project", "rel-08-05"], ["project", "manager", "rel-05-08"],
      ["manager", "finance", "rel-08-06"], ["finance", "manager", "rel-06-08"],
      ["manager", "purchasing", "E1"],
    ], "08", "Workspace mencatat akses agen ke domain inti. Bukti koneksi per domain perlu dibaca sebelum mendelegasikan pekerjaan bisnis."),
    businessFlow("konten", "Drive → Konten Admin → Cron Sosmed", [
      node("drive", "Google Drive", 0), node("content", "Konten Admin", 1), node("cron", "Cron Sosmed", 3),
    ], [["drive", "content", "09-D6"], ["content", "cron", "09-D3"]], "09",
    "Sinkronisasi Drive dan penjadwalan tercatat di ledger. Bukti rollout serta kredensial produksi mengikuti blocker modul 09."),
    ...fromWorkspace,
    ...brokenWorkflow,
    ...fromLedger,
  ];

  const technical = fromLedger.map((chain): PipeChain => {
    const endpoints = chain.nodes.map((endpoint, i) => ({ ...endpoint, column: i ? 3 : 0 }));
    const relation = relations.find(item => item.id === chain.id);
    const endpointIds = new Set(endpoints.map(endpoint => endpoint.id));
    const endpointRoutes = index.routes.filter(route => endpointIds.has(route.moduleId));
    const protocolRoutes = endpointRoutes.filter(route => relation?.protocol?.match(/\/app\/[\w/-]+/g)?.includes(route.path));
    const declaredFiles = relation?.protocol?.match(/\b[A-Za-z][\w./-]*\.(?:tsx?|jsx?|mjs|sql|json)\b/g) ?? [];
    const namedPaths = declaredFiles.flatMap(file => {
      const matches = [...paths].filter(path => path === file || (!file.includes("/") && path.endsWith(`/${file}`)));
      return matches.length === 1 ? matches : [];
    });
    const tableDefinitions = (indexed.get(chain.id)?.tableDefinitions ?? []).filter(entry => paths.has(entry.path));
    const body = [...new Set([...chain.codePaths, ...endpointRoutes.map(route => route.file), ...namedPaths,
      ...tableDefinitions.map(entry => entry.path)])].map((path): ViewPipeNode => {
      const route = routeByFile.get(path);
      return { id: path, label: route?.path ?? path.split("/").at(-1) ?? path,
        detail: route?.status ?? path, path, column: route ? 0 : path.endsWith(".sql") ? 3 : 1 };
    });
    const tables = relation?.protocol?.match(/\b(?:planner|admin)_[a-z0-9_]+\b/g) ?? [];
    const tableNodes = [...new Set(tables)].map((name): ViewPipeNode => ({
      id: `protocol:${name}`, label: name, column: 2, detail: "Nama pada protokol ledger",
    }));
    const evidenceEdges: ViewPipeEdge[] = [];
    for (const endpoint of endpoints) {
      const files = new Set(index.modules.find(module => module.id === endpoint.id)?.paths.files);
      for (const item of body) {
        if (!files.has(item.id) && !endpointRoutes.some(route => route.file === item.id && route.moduleId === endpoint.id)) continue;
        evidenceEdges.push({ id: `${endpoint.id}:${item.id}`, from: endpoint.id, to: item.id, status: "BELUM DICEK" });
      }
    }
    for (const { table, path } of tableDefinitions) {
      if (tableNodes.some(item => item.id === `protocol:${table}`)) {
        evidenceEdges.push({ id: `definition:${table}:${path}`, from: `protocol:${table}`, to: path, status: "BELUM DICEK" });
      }
    }
    const protocolNodes = [...body.filter(item => namedPaths.includes(item.id) || protocolRoutes.some(route => route.file === item.id)), ...tableNodes];
    const protocolId = `protocol:${chain.id}`;
    const protocol: ViewPipeNode[] = protocolNodes.length ? [{ id: protocolId, label: "Protokol ledger", column: 0 }] : [];
    return {
      ...chain, group: "Indeks teknis", codePaths: body.map(item => item.id),
      description: `${chain.description} · Garis abu-abu menandai kepemilikan modul, referensi protokol, atau deklarasi tabel pada migrasi. Jalur runtime belum diverifikasi.`,
      nodes: [...endpoints, ...protocol, ...body, ...tableNodes],
      edges: [...chain.edges, ...evidenceEdges, ...protocolNodes.map((item): ViewPipeEdge => ({
        id: `${protocolId}:${item.id}`, from: protocolId, to: item.id, status: "BELUM DICEK",
      }))],
    };
  });
  return { business, technical };
}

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
