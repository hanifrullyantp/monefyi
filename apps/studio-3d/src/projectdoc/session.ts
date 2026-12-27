import type { Item, ProjectSettings, Wall } from '../types';
import { useStore } from '../store';
import { fromProjectData, toProjectData } from './adapter';
import { diffDoc } from './diff';
import { isProjectDocV1Enabled } from './flag';
import { pushLog, redoLog, undoLog, type CommandLog, type HistoryEntry } from './history';
import { beginDocPreview, endDocPreview, isDocPreview } from './preview';
import { applyCommand } from './apply';
import type { Command } from './commands';
import type { ProjectDoc } from './schema';

let armed: { before: ProjectDoc } | null = null;

function liveDoc(): ProjectDoc {
  const s = useStore.getState();
  return fromProjectData(s.toProjectData(), {
    id: s.projectDoc?.meta.id,
    snapGizmoCm: Math.max(0.1, s.snapSize / 10),
  });
}

export function sameScene(a: ProjectDoc, b: ProjectDoc): boolean {
  const left = toProjectData(a);
  const right = toProjectData(b);
  const pack = (doc: ProjectDoc, data: ReturnType<typeof toProjectData>) => JSON.stringify({
    nama: data.projectName,
    cabinets: data.cabinets,
    walls: data.walls,
    settings: data.settings,
    dimensions: data.dimensions,
    customComponents: data.customComponents,
    kernelScene: data.kernelScene ?? null,
    bentuk: doc.room.bentuk,
    bukaan: doc.room.bukaan,
    snap: doc.globals.snapGizmoCm,
  });
  return pack(a, left) === pack(b, right);
}

function writeDoc(doc: ProjectDoc, log: CommandLog, pending: boolean) {
  const projected = toProjectData(doc);
  const s = useStore.getState();
  useStore.setState({
    projectDoc: doc,
    docPast: log.past,
    docFuture: log.future,
    docPending: pending,
    dirty: true,
    projectName: projected.projectName,
    createdAt: projected.createdAt,
    settings: projected.settings,
    walls: projected.walls,
    items: projected.cabinets,
    dimensions: Array.isArray(projected.dimensions) ? projected.dimensions : [],
    customComponents: projected.customComponents?.length ? projected.customComponents : s.customComponents,
    kernelScene: projected.kernelScene ?? null,
    selectedIds: s.selectedIds.filter((id) => projected.cabinets.some((item) => item.id === id)),
  });
}

export function cancelDocArm() {
  armed = null;
}

export function flushDocHistory(): ProjectDoc | null {
  if (!isProjectDocV1Enabled()) return null;
  if (!armed) return useStore.getState().projectDoc;
  const before = armed.before;
  armed = null;
  const after = liveDoc();
  if (sameScene(before, after)) {
    useStore.setState({ docPending: false });
    return useStore.getState().projectDoc;
  }
  const diff = diffDoc(before, after);
  const s = useStore.getState();
  const past = pushLog({ past: s.docPast, future: s.docFuture }, { commands: diff.commands, before, after }).past;
  writeDoc(after, { past, future: [] }, false);
  return after;
}

export function armDocHistory() {
  if (!isProjectDocV1Enabled()) return;
  flushDocHistory();
  const s = useStore.getState();
  const before = s.projectDoc ?? liveDoc();
  armed = { before };
  useStore.setState({
    docPending: true,
    dirty: true,
    projectDoc: s.projectDoc ?? before,
    docFuture: [],
  });
}

export function undoDocHistory() {
  if (!isProjectDocV1Enabled()) return;
  flushDocHistory();
  const s = useStore.getState();
  const result = undoLog({ past: s.docPast, future: s.docFuture });
  if (!result) return;
  writeDoc(result.doc, result.log, false);
}

export function redoDocHistory() {
  if (!isProjectDocV1Enabled()) return;
  flushDocHistory();
  const s = useStore.getState();
  const result = redoLog({ past: s.docPast, future: s.docFuture });
  if (!result) return;
  writeDoc(result.doc, result.log, false);
}

export function docForAutosave(): { doc: ProjectDoc; past: HistoryEntry[]; future: HistoryEntry[] } | null {
  if (!isProjectDocV1Enabled()) return null;
  flushDocHistory();
  const s = useStore.getState();
  return { doc: s.projectDoc ?? liveDoc(), past: s.docPast, future: s.docFuture };
}

export function sceneSource(s: { items: Item[]; walls: Wall[]; settings: ProjectSettings; projectDoc: ProjectDoc | null; docPending: boolean }) {
  if (isProjectDocV1Enabled() && s.projectDoc && !s.docPending && !isDocPreview()) {
    const data = toProjectData(s.projectDoc);
    return { items: data.cabinets, walls: data.walls, settings: data.settings };
  }
  return { items: s.items, walls: s.walls, settings: s.settings };
}

export function canUndo(s: { past: { length: number }; docPast: { length: number }; docPending: boolean }): boolean {
  return isProjectDocV1Enabled() ? s.docPast.length > 0 || s.docPending : s.past.length > 0;
}

export function canRedo(s: { future: { length: number }; docFuture: { length: number } }): boolean {
  return isProjectDocV1Enabled() ? s.docFuture.length > 0 : s.future.length > 0;
}

export function captureDoc({ live = false } = {}): ProjectDoc {
  const s = useStore.getState();
  if (!live && isProjectDocV1Enabled() && s.projectDoc && !s.docPending) return structuredClone(s.projectDoc);
  return liveDoc();
}

function paintDoc(doc: ProjectDoc, dirty = true) {
  const projected = toProjectData(doc);
  const s = useStore.getState();
  useStore.setState({
    items: projected.cabinets,
    walls: projected.walls,
    settings: projected.settings,
    dirty,
    selectedIds: s.selectedIds.filter((id) => projected.cabinets.some((item) => item.id === id)),
  });
}

/** Pratinjau di kanvas. Belum masuk undo. */
export function previewDockCommand(base: ProjectDoc, cmd: Command): string[] {
  const result = applyCommand(base, cmd);
  if (result.violations.length) return result.violations;
  beginDocPreview();
  paintDoc(result.doc);
  return [];
}

export function cancelDockPreview(base: ProjectDoc, dirty = false) {
  endDocPreview();
  paintDoc(base, dirty);
}

/** Satu perintah, satu langkah undo. Flag ProjectDoc tetap terpisah. */
export function commitDockCommand(base: ProjectDoc, cmd: Command): string[] {
  const result = applyCommand(base, cmd);
  endDocPreview();
  if (result.violations.length) {
    paintDoc(base);
    return result.violations;
  }
  if (isProjectDocV1Enabled()) {
    const s = useStore.getState();
    const past = pushLog({ past: s.docPast, future: s.docFuture }, { commands: [cmd], before: base, after: result.doc }).past;
    writeDoc(result.doc, { past, future: [] }, false);
    return [];
  }
  const before = toProjectData(base);
  const s = useStore.getState();
  useStore.setState({
    past: [...s.past.slice(-49), { items: before.cabinets, walls: before.walls, settings: before.settings, dimensions: s.dimensions, projectName: before.projectName, materialCatalog: before.materialCatalog ?? s.materialCatalog, hiddenPeople: before.hiddenPeople ?? s.hiddenPeople, kernelScene: before.kernelScene ?? s.kernelScene }],
    future: [],
  });
  paintDoc(result.doc);
  return [];
}
