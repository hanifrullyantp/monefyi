import type { EstimatorWizardLaunch } from '../lib/estimator-launch';
import { useStore } from '../store';
import type { ProjectSettings, WizardInput } from '../types';
import { generateLayout, resolveVerticalSettings } from './layout-generator';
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

/** Simpan verticalConfig/warna 2-zona (settings) & aktifkan konstruksi rangka ACP untuk preset katalog ACP Doff. */
function settingsForAcpCommit(input: WizardInput, settings: ProjectSettings): ProjectSettings {
  let next = resolveVerticalSettings(input, settings);
  const isAcp = input.material.doorMaterial === 'ACP' || !!input.catalogPresetId;
  if (isAcp) {
    const scenarios = next.production.scenarios.some((sc) => sc.method === 'rangka_acp')
      ? next.production.scenarios
      : [...next.production.scenarios, { id: 'sc-rangka-acp', name: 'Rangka ACP Doff', method: 'rangka_acp' as const, margin: 30, ppnOn: true, slots: {} }];
    const activeScenario = next.production.scenarios.find((sc) => sc.id === next.production.activeScenario)?.method === 'rangka_acp'
      ? next.production.activeScenario
      : (scenarios.find((sc) => sc.method === 'rangka_acp')?.id ?? next.production.activeScenario);
    next = {
      ...next,
      production: { ...next.production, scenarios, activeScenario, frameConstruction: 'hollow_acp' },
    };
  }
  return next;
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
  // Settings (verticalConfig/warna 2-zona/frameConstruction) WAJIB diterapkan SEBELUM
  // setWalls/setCountertop/addItems, agar heightsForType di store.ts membaca
  // globalCabinetHeight/wallTier*Mm yang baru — bukan nilai lama (mis. 2400/620) yang
  // memaksa corner_wall/hood/fridge menjulang sendiri terpisah dari wall.
  const nextSettings = settingsForAcpCommit(input, useStore.getState().settings);
  useStore.setState({ settings: nextSettings, dirty: true });
  // verticalConfig Step 1 (tinggi/backsplash/double-stack/ceiling) sudah final di sini:
  // jangan timpa dengan ceilingCm generik bila wizard sudah mengatur tinggi presisi sendiri.
  if (!input.verticalConfig && ceilingCm && ceilingCm >= 180 && ceilingCm <= 320) useStore.getState().setGlobalHeight(ceilingCm * 10);
  st.setWalls(out.walls);
  st.setCountertop({ type: out.countertop });
  st.addItems(out.items);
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
