import { isWritablePath, type AssignedTeam, type KanbanCard, type KanbanCreate } from "./kanban";
import { describeSelection, type EvidenceCheck, type FeatureNode, type LedgerModule, type Selection } from "./views";

export const fixModes = ["Orchestrator", "Code", "Debug"] as const;
export const fixLabel = "🔧 Perbaiki / Buat Prompt";
export const teamLabels: Record<AssignedTeam, string> = {
  team_1: "Tim 1", team_2: "Tim 2", ai_agent: "AI Agent", owner: "Pemilik", unassigned: "Belum ditugaskan",
};
const reportCommand = "node scripts/dev-admin-report.mjs --verify-auto";
const modeSteps: Record<FixPromptDraft["mode"], string> = {
  Orchestrator: "Pecah pekerjaan berdasarkan dependensi dan tinjau hasil tiap bagian sebelum integrasi.",
  Code: "Implementasikan patch terkecil yang menutup kegagalan dan uji perilaku lewat entry point normal.",
  Debug: "Reproduksi kegagalan, identifikasi akar masalah lewat bukti, lalu uji patch terhadap reproduksi yang sama.",
};
const cli = {
  landing: "npm --prefix apps/landing run typecheck\nnpm --prefix apps/landing run test:froyek",
  web: "npm --prefix apps/web run typecheck\nnpm --prefix apps/web test -- --run",
  studio: "npm --prefix apps/studio-3d run typecheck\nnpm --prefix apps/studio-3d test -- --run",
  rab: "npm --prefix modul-rab-arena run typecheck\nnpm --prefix modul-rab-arena test -- --run",
  readiness: "node scripts/sync-readiness.mjs --check",
} as const;

export interface FixPromptDraft {
  id: string;
  title: string;
  moduleCode: string;
  layer: KanbanCreate["layer"];
  context: string;
  evidence: string;
  targetPaths: string[];
  docPaths: string[];
  acceptanceCriteria: string[];
  mode: typeof fixModes[number];
  team: AssignedTeam;
  notes: string;
  branch?: string;
  sha?: string;
  priority: KanbanCreate["priority"];
}

export interface FixTarget {
  selection: Selection;
  check?: EvidenceCheck;
  issue?: { id: string; title: string; context: string; evidence?: string; action?: string; critical?: boolean; layer?: FixPromptDraft["layer"] };
}

export const cleanLines = (value: string) => [...new Set(value.split("\n").map(line => line.trim()).filter(Boolean))];
const paths = (values: readonly string[], index: ReadonlySet<string>) => [...new Set(values)].filter(path => index.has(path) && isWritablePath(path));

export function commandsForDraft(draft: FixPromptDraft): string {
  const touches = (prefix: string) => draft.targetPaths.some(path => path.startsWith(prefix));
  const both = touches("packages/dev-os/");
  return [
    (both || touches("apps/landing/")) && cli.landing,
    (both || touches("apps/web/")) && cli.web,
    touches("apps/studio-3d/") && cli.studio,
    touches("modul-rab-arena/") && cli.rab,
    (draft.docPaths.length > 0 || touches("data/readiness/")) && cli.readiness,
    reportCommand,
  ].filter(Boolean).join("\n");
}

export function buildFixPrompt(draft: FixPromptDraft): string {
  const list = (items: string[], empty: string) => items.length ? items.map(item => `- ${item}`).join("\n") : `- ${empty}`;
  return [
    `# Perbaikan ${draft.id}: ${draft.title}`,
    `Mode IDE: ${draft.mode}\nPenanggung jawab: ${teamLabels[draft.team]}\nModul: ${draft.moduleCode} · Layer: ${draft.layer}`,
    `Worktree: jalankan git status dan git branch --show-current sebelum perubahan.${draft.branch ? ` Branch tercatat: ${draft.branch}.` : ""}${draft.sha ? ` SHA tercatat: ${draft.sha}.` : ""} Pertahankan perubahan yang sudah ada.`,
    `## Konteks masalah\n${draft.context || "Telusuri sumber target sebelum mengubah kode."}\nBukti tercatat: ${draft.evidence || "Belum ada bukti spesifik; verifikasi sebelum menyimpulkan."}`,
    `## File dan dokumen yang wajib dibaca\n${list(["AGENTS.md", ...draft.targetPaths, ...draft.docPaths], "Tidak ada lampiran")}`,
    `## Langkah perbaikan\n1. Cocokkan ID dengan ledger dan bukti. Pisahkan hasil lokal dan kondisi produksi.\n2. ${modeSteps[draft.mode]}\n3. Verifikasi setiap kriteria dan catat output asli. Jika perlu deploy, tunggu persetujuan dan verifikasi terpisah.`,
    `## Kriteria lulus\n${list(draft.acceptanceCriteria, "Tetapkan kriteria yang bisa diuji dari bukti target sebelum mengubah kode.")}\n- Typecheck, tes scoped, dan build workspace yang disentuh lulus atau limitasinya dicatat dengan bukti.`,
    "## Batas perubahan\nJangan merusak area di luar target, mereset worktree lain, mengubah aset Landing publik/hero-stage, mengedit *.generated.json manual, atau menaikkan skor/status tanpa bukti. Jangan push atau deploy tanpa persetujuan.",
    `## Catatan pemilik\n${draft.notes || "—"}`,
    `## Verifikasi dan perintah penutup wajib\n${commandsForDraft(draft)}`,
  ].join("\n\n");
}

export function draftForTarget(target: FixTarget, modules: readonly LedgerModule[], repo: ReadonlySet<string>, docs: ReadonlySet<string>, team: AssignedTeam, roots: readonly FeatureNode[] = []): FixPromptDraft {
  const { selection, issue, check } = target;
  const details = describeSelection(selection, modules);
  const card = selection.kind === "card" ? selection.item : undefined;
  const node = selection.kind === "feature" ? selection.item : undefined;
  const pipe = selection.kind === "pipe" ? selection.item : undefined;
  const module = modules.find(item => item.code === details.moduleCode);
  const root = roots.find(item => item.moduleCode === details.moduleCode);
  const failed = check ? (check.pass ? [] : [check]) : details.checks.filter(item => !item.pass);
  const remaining = module?.remainingItems.find(item => item.id === (issue?.id ?? check?.id ?? card?.featureNodeId));
  const criteria = remaining?.acceptanceCriteria ?? remaining?.nextAction;
  const cited = [issue?.evidence, remaining?.evidence, check?.detail].filter(Boolean).join(" ");
  const named = (cited.match(/(?:apps|packages|docs|data|modul-rab-arena|my-supabase-project|scripts)\/[\w./[\]-]+/g) ?? []).map(path => path.replace(/\.+$/, ""));
  const layer = issue?.layer ?? card?.layer ?? (selection.kind === "pipe" ? "system" : "product");
  const action = issue?.action ?? pipe?.nextAction;
  const directCriteria = [...(card?.acceptanceCriteria ?? []), ...(typeof criteria === "string" ? [criteria] : criteria ?? []), ...(action ? [action] : [])];
  const failedCriteria = failed.map(item => `Tutup Fail ${item.id}: ${item.title}; lampirkan bukti verifikasi${item.detail ? ` (${item.detail})` : ""}.`);
  const acceptanceCriteria = [...new Set([...directCriteria, ...failedCriteria])];
  const context = issue?.context ?? remaining?.impact ?? check?.detail ?? pipe?.impact ?? details.description ??
    `Verifikasi dan selesaikan target ${details.title} berdasarkan bukti yang tersedia.`;
  const evidence = [issue?.evidence, remaining?.evidence, node?.capReason, node?.score == null ? undefined : `Skor jujur ${node.score}/100`,
    ...failed.map(item => `${item.id}: ${item.detail ?? item.title}`)].filter(Boolean).join("\n") ||
    `Target ${details.id} belum memiliki bukti tambahan; kumpulkan bukti verifikasi sebelum menyimpulkan hasil.`;
  return {
    id: issue?.id ?? check?.id ?? details.id,
    title: (issue?.title ?? check?.title ?? details.title).slice(0, 300),
    moduleCode: details.moduleCode || "custom", layer,
    context: context.slice(0, 6000),
    evidence: evidence.slice(0, 6000),
    targetPaths: paths([...named.filter(path => !docs.has(path)), ...details.codePaths, ...(root?.codePaths ?? [])], repo).slice(0, 48),
    docPaths: paths([...details.docPaths, ...(module ? [module.docPath] : []), ...named, ...(root?.docPaths ?? []), ...(module?.contextualDocs ?? []).map(item => item.path)], docs).slice(0, 48),
    acceptanceCriteria: (acceptanceCriteria.length ? acceptanceCriteria :
      [`Verifikasi target ${details.title} melalui entry point normal dan lampirkan bukti hasilnya.`]).slice(0, 48),
    mode: "Code", team: card?.assignedTeam ?? team, notes: "",
    priority: issue?.critical || remaining?.severity === "KRITIS" || pipe?.status === "BELUM NYAMBUNG" ? "P0_BLOCKER" : card?.priority ?? "P1_MVP",
  };
}

export function promptCardCode(target: FixTarget) {
  const { selection } = target;
  if (selection.kind === "card" && (!target.check || target.check.id === selection.item.featureNodeId)) return selection.item.cardCode;
  const selectionId = selection.kind === "card" ? selection.item.cardCode : selection.kind === "doc" ? selection.item.path : selection.item.id;
  const id = target.issue?.id ?? target.check?.id ?? selectionId;
  return `fix-${id.replace(/[^A-Za-z0-9_.:-]/g, "-")}`.slice(0, 160);
}

export function promptCard(draft: FixPromptDraft, code: string, existing?: KanbanCard): KanbanCreate {
  return {
    cardCode: code, featureNodeId: existing?.featureNodeId ?? draft.id.replace(/[^A-Za-z0-9_.:-]/g, "-").slice(0, 160),
    moduleCode: existing?.moduleCode || draft.moduleCode, layer: draft.layer, title: draft.title,
    description: draft.context.slice(0, 6000), acceptanceCriteria: draft.acceptanceCriteria,
    targetPaths: draft.targetPaths, docPaths: draft.docPaths, columnStatus: existing?.columnStatus ?? "mvp_target",
    assignedTeam: draft.team, priority: draft.priority, agentExecutionPrompt: buildFixPrompt(draft),
  };
}
