import type { EstimatorWizardLaunch } from '../lib/estimator-launch';
import { useStore } from '../store';
import type { WizardInput } from '../types';
import { generateLayout } from './layout-generator';
import { isProjectDocV1Enabled } from '../projectdoc/flag';
import { pushLog } from '../projectdoc/history';
import { cancelDocArm, captureDoc, flushDocHistory } from '../projectdoc/session';
import { fromProjectData, toProjectData } from '../projectdoc/adapter';

function captureLayoutDoc(kernelScene: ReturnType<typeof useStore.getState>['kernelScene']) {
  const state = useStore.getState();
  const base = captureDoc({ live: state.docPending || !state.projectDoc });
  const data = toProjectData(base);
  return fromProjectData({ ...data, kernelScene: kernelScene ?? undefined }, {
    id: base.meta.id,
    snapGizmoCm: base.globals.snapGizmoCm,
  });
}

/** Buka muatan wizard estimator: mesin layout yang menulis koordinat, tinggi, dan sudut. */
export function applyEstimatorWizard(launch: EstimatorWizardLaunch): number {
  const st = useStore.getState();
  st.newProject(launch.projectName);
  const ceiling = launch.ceilingCm;
  if (ceiling >= 180 && ceiling <= 320) {
    useStore.setState((s) => ({ settings: { ...s.settings, globalCabinetHeight: Math.round(ceiling * 10) } }));
  }
  if (launch.clientName || launch.notes) {
    useStore.getState().setProduction({ clientName: launch.clientName, notes: launch.notes });
  }
  const out = generateLayout(launch.input, useStore.getState().settings);
  const next = useStore.getState();
  next.setWalls(out.walls);
  next.setCountertop({ type: out.countertop });
  next.addItems(out.items);
  useStore.setState({ past: [], future: [], dirty: true });
  useStore.getState().ui({ showWizard: false, shareMode: null, resetViewRequest: useStore.getState().resetViewRequest + 1, viewMode: 'perspective' });
  return out.items.length;
}

export function commitGeneratedLayout(input: WizardInput, ceilingCm?: number | null, onWarnings?: (warnings: string[]) => void): number {
  flushDocHistory();
  const st = useStore.getState();
  const out = generateLayout(input, st.settings);
  onWarnings?.(out.warnings);
  const beforeSnapshot = {
    items: st.items,
    walls: st.walls,
    settings: st.settings,
    dimensions: st.dimensions,
    projectName: st.projectName,
    materialCatalog: st.materialCatalog,
    hiddenPeople: st.hiddenPeople,
    kernelScene: st.kernelScene,
  };
  const beforeDoc = isProjectDocV1Enabled() ? captureLayoutDoc(st.kernelScene) : null;
  const beforePast = st.past;
  const beforeDocPast = st.docPast;
  const beforeDocFuture = st.docFuture;
  st.newProject(st.projectName);
  st.setWalls(out.walls);
  st.setCountertop({ type: out.countertop });
  st.addItems(out.items);
  if (ceilingCm && ceilingCm >= 180 && ceilingCm <= 320) useStore.getState().setGlobalHeight(ceilingCm * 10);
  if (beforeDoc) {
    const afterDoc = captureLayoutDoc(useStore.getState().kernelScene);
    cancelDocArm();
    const log = pushLog({ past: beforeDocPast, future: beforeDocFuture }, { commands: [], before: beforeDoc, after: afterDoc });
    useStore.setState({ projectDoc: afterDoc, docPast: log.past, docFuture: log.future, docPending: false, dirty: true });
  } else {
    useStore.setState({ past: [...beforePast.slice(-49), beforeSnapshot], future: [], dirty: true });
  }
  useStore.getState().ui({ showWizard: false, resetViewRequest: useStore.getState().resetViewRequest + 1, viewMode: 'perspective' });
  return out.items.length;
}
