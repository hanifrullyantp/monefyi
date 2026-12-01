import type { Project } from "../../data/types";
import { useEstimator, useRab } from "../context";
import { PlanEditor } from "../plan/PlanEditor";

export function LayoutEditorScreen({ project }: { project: Project }) {
  const { engine, applyLayout, navigate, toast } = useEstimator();
  const { rab } = useRab(project);

  return (
    <PlanEditor
      project={project}
      variant="full"
      engine={engine}
      initialRab={rab}
      onApplyLayout={(rooms, levels, meta) => applyLayout(project.id, rooms, levels, meta)}
      toast={toast}
      onAfterApplyFull={() => navigate({ name: "project", projectId: project.id })}
    />
  );
}
