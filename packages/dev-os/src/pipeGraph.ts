import { moduleChecks, type LedgerModule, type PipeChain, type PipeEdge, type PipeNode, type PipeStatus } from "./views";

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
export interface AppArtboard {
  id: string; label: string; route: string; moduleCode: string; x: number; y: number; w: number; h: number;
  title: string; features: string[]; inputs: string[]; outputs: string[];
}
export const appArtboards: AppArtboard[] = [
  { id: "dashboard", label: "01 · Dashboard", route: "/app", moduleCode: "05", x: 36, y: 44, w: 220, h: 165, title: "Dashboard", features: ["Project", "Rp", "Metrik proyek", "Metrik kas"], inputs: ["project", "finance"], outputs: ["estimator"] },
  { id: "estimator", label: "02 · Estimator & RAB", route: "/app/estimator · /app/rab", moduleCode: "04", x: 336, y: 36, w: 245, h: 205, title: "Estimator", features: ["Estimator", "Engine RAB"], inputs: ["dashboard", "studio"], outputs: ["denah", "project"] },
  { id: "denah", label: "03 · Denah", route: "/app/rab", moduleCode: "03", x: 680, y: 44, w: 230, h: 165, title: "Denah 2D", features: ["Denah", "Ruang", "Auto-MEP"], inputs: ["estimator"], outputs: ["studio"] },
  { id: "studio", label: "04 · 3D", route: "3d.froyek.com · /apps/studio-3d", moduleCode: "02", x: 1015, y: 44, w: 255, h: 175, title: "3D", features: ["Kitchen", "Interior", "Rumah", "ARsitek / AI Render"], inputs: ["denah"], outputs: ["estimator"] },
  { id: "project", label: "05 · Project", route: "/app/projects", moduleCode: "05", x: 336, y: 330, w: 245, h: 165, title: "Project", features: ["Pagu RAP", "Jadwal CPM", "Progres lapangan"], inputs: ["estimator"], outputs: ["finance", "hrd"] },
  { id: "finance", label: "07 · Finance", route: "/app/finance-v2", moduleCode: "06", x: 680, y: 330, w: 235, h: 165, title: "Finance", features: ["Kas", "Jurnal", "Termin", "Realisasi"], inputs: ["project", "hrd"], outputs: ["report", "dashboard"] },
  { id: "report", label: "08 · Laporan Akhir", route: "Laba Rugi · Neraca · PDF", moduleCode: "06", x: 1015, y: 330, w: 255, h: 165, title: "Laporan Akhir", features: ["Laba Rugi", "Neraca", "Ekspor PDF"], inputs: ["finance"], outputs: ["ai"] },
  { id: "hrd", label: "06 · HRD", route: "/app?tab=hr", moduleCode: "05", x: 515, y: 565, w: 235, h: 155, title: "HRD", features: ["Absensi", "Tukang", "Payroll"], inputs: ["project"], outputs: ["finance"] },
  { id: "ai", label: "09 · AI", route: "planner-agent-run · Unified Agent", moduleCode: "08", x: 1015, y: 565, w: 255, h: 155, title: "AI", features: ["WA", "Telegram", "In-App", "Kanban"], inputs: ["report"], outputs: [] },
];
export interface AppConnection { id: string; from: string; to: string; title: string; protocol: string; feStatus: PipeStatus; beStatus: PipeStatus; paths: string[]; blockers: string[]; evidence: string }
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
const statusOf = (status?: string): PipeStatus => {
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
    id: string, title: string, nodes: PipeNode[],
    links: Array<[string, string, string, boolean?]>,
    moduleCode: string, note: string,
  ): PipeChain {
    const module = modules.find(module => module.code === moduleCode);
    const used = links.flatMap(([, , source]) => {
      const evidence = evidenceById.get(source);
      return evidence ? [evidence] : [];
    });
    const ledgerEvidence = (id: string) => modules.flatMap(module => module.doneItems).find(item => item.id === id);
    const edges = links.flatMap(([from, to, source, both]): PipeEdge[] => {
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
  const node = (id: string, label: string, column: number): PipeNode => ({ id, label, column });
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
      ...tableDefinitions.map(entry => entry.path)])].map((path): PipeNode => {
      const route = routeByFile.get(path);
      return { id: path, label: route?.path ?? path.split("/").at(-1) ?? path,
        detail: route?.status ?? path, path, column: route ? 0 : path.endsWith(".sql") ? 3 : 1 };
    });
    const tables = relation?.protocol?.match(/\b(?:planner|admin)_[a-z0-9_]+\b/g) ?? [];
    const tableNodes = [...new Set(tables)].map((name): PipeNode => ({
      id: `protocol:${name}`, label: name, column: 2, detail: "Nama pada protokol ledger",
    }));
    const evidenceEdges: PipeEdge[] = [];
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
    const protocol: PipeNode[] = protocolNodes.length ? [{ id: protocolId, label: "Protokol ledger", column: 0 }] : [];
    return {
      ...chain, group: "Indeks teknis", codePaths: body.map(item => item.id),
      description: `${chain.description} · Garis abu-abu menandai kepemilikan modul, referensi protokol, atau deklarasi tabel pada migrasi. Jalur runtime belum diverifikasi.`,
      nodes: [...endpoints, ...protocol, ...body, ...tableNodes],
      edges: [...chain.edges, ...evidenceEdges, ...protocolNodes.map((item): PipeEdge => ({
        id: `${protocolId}:${item.id}`, from: protocolId, to: item.id, status: "BELUM DICEK",
      }))],
    };
  });
  const links = [
    ["estimator-denah", "estimator", "denah", "C1", "State estimator → denah"], ["denah-studio", "denah", "studio", "rel-02-03", "Bridge 2D → 3D"],
    ["studio-rab", "studio", "estimator", "rel-02-03", "Payload 3D → Engine RAB"], ["rab-project", "estimator", "project", "rel-04-05", "Estimator → proyek"],
    ["project-finance", "project", "finance", "rel-05-06", "Data proyek → Finance V2"], ["project-hrd", "project", "hrd", "E2", "Proyek → SDM"],
    ["hrd-finance", "hrd", "finance", "D5", "Payroll → jurnal"], ["finance-report", "finance", "report", "rel-06-08", "Finance → laporan"],
    ["report-ai", "report", "ai", "rel-08-06", "Laporan → Unified Agent"], ["dashboard-estimator", "dashboard", "estimator", "A3", "Handoff proyek baru"],
    ["finance-dashboard", "finance", "dashboard", "A5", "Agregasi metrik"],
  ] as const;
  const pathsSet = paths;
  const connections: AppConnection[] = links.map(([id, from, to, evidenceId, title]) => {
    const arrow = arrows.find(item => item.id === evidenceId);
    const relation = relations.find(item => item.id === evidenceId);
    const source = indexed.get(evidenceId);
    const status = statusOf(source?.status ?? arrow?.status);
    const evidence = evidenceById.get(evidenceId);
    const paths = [...new Set([...(source?.codePaths ?? []), ...(evidence?.codePaths ?? [])])].filter(path => pathsSet.has(path));
    const feStatus: PipeStatus = paths.some(path => /\.(tsx|ts|jsx|js)$/.test(path)) ? status : "BELUM DICEK";
    const beStatus: PipeStatus = source?.tableDefinitions?.some(item => pathsSet.has(item.path)) || paths.some(path => /\.(sql|ts)$/.test(path)) ? status : status === "SIAP" ? "SEBAGIAN" : status;
    const endpointCodes = [appArtboards.find(board => board.id === from)?.moduleCode, appArtboards.find(board => board.id === to)?.moduleCode];
    const blockers = modules.filter(module => endpointCodes.includes(module.code)).flatMap(module => module.remainingItems.map(item => item.id));
    return { id, from, to, title, protocol: relation?.protocol ?? arrow?.alur ?? "Belum dinyatakan di sumber kanonik", feStatus, beStatus, paths, blockers,
      evidence: relation?.description ?? arrow?.ringkas ?? "Tidak ada bukti koneksi langsung di sumber kanonik." };
  });
  return { business, technical, connections };
}
