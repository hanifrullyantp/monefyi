import { z } from "zod";
import { assignedTeams, kanbanLayers, kanbanPriorities, kanbanStatuses } from "../../../../../packages/dev-os/src/kanban";

const identifier = z.string().trim().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/);
const repoPath = z.string().trim().min(1).max(500).regex(/^[\w.@-][\w.@/ -]*$/).refine(
  (path) => path.split("/").every((segment) => segment && segment !== "." && segment !== ".."),
);
const fields = {
  layer: z.enum(kanbanLayers),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(6000),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(2000)).max(48),
  targetPaths: z.array(repoPath).max(48),
  docPaths: z.array(repoPath).max(48),
  columnStatus: z.enum(kanbanStatuses),
  assignedTeam: z.enum(assignedTeams),
  priority: z.enum(kanbanPriorities),
  agentExecutionPrompt: z.string().max(32000),
};
const changes = z.object(fields).partial();
export const KanbanCreateSchema = z.object({
  cardCode: identifier,
  featureNodeId: identifier,
  moduleCode: identifier,
  ...fields,
}).strict();
export const KanbanPatchSchema = changes.extend({
  cardCode: identifier,
  expectedUpdatedAt: z.string().datetime({ offset: true }),
}).strict().refine(({ cardCode, expectedUpdatedAt, ...patch }) => Object.keys(patch).length > 0);
