import type { PipeEdge, PipeNode } from "./pipeGraph";

export type MasterPromptScope = "all" | "broken_pipeline" | "critical_blockers" | "module";

export interface MasterPromptInput {
  scope: MasterPromptScope;
  modules: Array<{ code: string; name: string; remainingItems: Array<{ id: string; severity: string; title: string; nextAction: string }> }>;
  nodes: PipeNode[];
  edges: PipeEdge[];
  cards: Array<{ cardCode?: string; id: string; title: string; columnStatus: string; targetPaths?: string[]; lastAgentSummary?: string }>;
  moduleCode?: string;
}

export function buildMasterMvpOrchestratorPrompt(input: MasterPromptInput): string {
  const modules = input.modules.filter((module) => input.scope !== "module" || module.code === input.moduleCode);
  const moduleBlockers = modules.flatMap((module) => module.remainingItems
    .filter((item) => input.scope !== "critical_blockers" || item.severity === "KRITIS")
    .map((item) => `- [${module.code} · ${item.id} · ${item.severity}] ${item.title}. Tindakan: ${item.nextAction}`));
  const edges = input.edges.filter((edge) => input.scope !== "broken_pipeline" || edge.status !== "NYAMBUNG");
  const edgeLines = edges.map((edge) => {
    const from = input.nodes.find((node) => node.id === edge.from);
    const to = input.nodes.find((node) => node.id === edge.to);
    return `- ${from?.label ?? edge.from} → ${to?.label ?? edge.to} [${edge.status}]. Kontrak: ${edge.mechanism} Kekurangan: ${edge.missing}`;
  });
  const cards = input.cards.map((card) => `- ${card.cardCode ?? card.id} · ${card.columnStatus}: ${card.title}${card.targetPaths?.length ? ` (${card.targetPaths.join(", ")})` : ""}`);

  return [
    "# Master Orchestrator Prompt — Froyek menuju MVP",
    "Bekerja berdasarkan kode dan bukti aktual. Jangan menghapus blocker, melewati Owner Gate, atau menyatakan produksi tanpa bukti live. Baca AGENTS.md dan dokumen modul terkait sebelum mengubah kode.",
    "",
    "## Wave 1 — Sambungkan pipeline putus dan blocker kode kritis",
    ...(edgeLines.length ? edgeLines : ["- Tidak ada jalur sesuai cakupan."]),
    ...moduleBlockers,
    "",
    "## Wave 2 — Selesaikan placeholder UI/fitur target MVP",
    "- Lengkapi OwnerWizard langkah 2–3, posting jurnal payroll ke Finance V2, serta lampiran hasil 3D/Render ke Estimator dan RAB setelah kontraknya diverifikasi.",
    "",
    "## Wave 3 — Verifikasi E2E dan sinkronisasi Kanban",
    "- Jalankan typecheck, tes jalur terdampak, build lokal, dan seluruh gate readiness yang diwajibkan AGENTS.md.",
    "- Laporkan hasil melalui dev-os-reporter; lampirkan ringkasan perubahan, file, PR/commit, hasil gate, dan batasan yang belum diverifikasi.",
    "- Kartu Kanban terkini:",
    ...(cards.length ? cards : ["- Tidak ada kartu pada snapshot yang diberikan."]),
    "",
    "## Lampiran — Owner Gate manual",
    "- 07-R2: pemilik menjalankan rotasi legacy JWT keys melalui prosedur Supabase resmi; jangan menempelkan secret ke prompt atau repo.",
    "- 03-R1-DB: pemilik memverifikasi seed/migrasi yang memerlukan akses Supabase sebelum menutup gate.",
    "- 09-R1: pemilik melakukan verifikasi manual sesuai dokumen modul 09.",
    "- 03-R4: pemilik menjalankan gate audit RAB sesuai instruksi modul 03 dan melampirkan output nyata.",
  ].join("\n");
}
