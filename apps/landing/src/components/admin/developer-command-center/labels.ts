import type { KanbanStatus } from "../../../../../../packages/dev-os/src/kanban";

export const taskStatusLabels: Record<KanbanStatus, string> = {
  mvp_target: "Target MVP", planned: "Direncanakan", in_progress: "Sedang dikerjakan",
  needs_audit: "Perlu audit", human_gate: "Menunggu pemilik", done_live: "Selesai & tayang",
};

export const taskLayerLabels = {
  frontend: "Tampilan", backend: "Layanan", database: "Basis data", system: "Infrastruktur", ai: "AI", product: "Produk",
};
