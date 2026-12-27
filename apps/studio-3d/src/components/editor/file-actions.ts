import { clearActiveProject, getActiveProject, getSession, rememberLocalCloud, setActiveProject } from '../../lib/account';
import { saveCloudProject } from '../../lib/cloud-projects';
import { applyEstimatorWizard } from '../../engine/commit-layout';
import { isFroyekStudioMode } from '../../lib/froyekBrand';
import {
  db,
  exportGlb,
  exportImage,
  exportObj,
  exportSketchUpFallback,
  normalizeProjectData,
  openInteroDocument,
  parseStudioDocument,
  type OpenedInteroDocument,
  saveFroyek3dFile,
  saveHouseSceneDraft,
  saveInteroFile,
  saveLocalProject,
} from '../../lib/persistence';
import { forgetShareUrl, getOpenShare, setOpenShare, updateProjectShare } from '../../lib/share-link';
import { downloadBlob, sanitizeFilename } from '../../lib/utils';
import { exportBlueprintSvg } from '../../architecture/sectionAndExport';
import { useStore } from '../../store';
import type { ProjectData } from '../../types';
import { toast } from '../ui';
import { sceneRef } from './Viewport';

export async function preserveActiveHouse(): Promise<boolean> {
  const { designDomain, houseScene } = useStore.getState();
  if (designDomain !== 'architecture' || !houseScene) return true;

  const id = houseScene.meta.projectId && houseScene.meta.projectId !== 'draft'
    ? houseScene.meta.projectId
    : `house-${crypto.randomUUID()}`;
  const archivedScene = { ...houseScene, meta: { ...houseScene.meta, projectId: id } };
  try {
    await saveHouseSceneDraft(archivedScene, id);
    const saved = await db.houseScenes.get(id);
    if (!saved) throw new Error('Rumah tidak ditemukan kembali di penyimpanan IndexedDB.');
    await db.houseScenes.delete('draft');
    return true;
  } catch (error) {
    toast(`Proyek baru dibatalkan. Rumah aktif belum berhasil disimpan: ${(error as Error).message}`, 'error');
    return false;
  }
}

export async function preserveActiveProject(): Promise<boolean> {
  const st = useStore.getState();
  if (st.shareMode === 'view' || st.froyekSession.readOnly) return true;
  if (st.designDomain === 'architecture' && st.houseScene) return preserveActiveHouse();
  if (!st.items.length && !st.walls.length && !st.kernelScene) return true;
  const { localId } = getActiveProject();
  if (localId && !st.dirty) return true;
  try {
    await saveLocalProject(localId, st.toProjectData());
    return true;
  } catch {
    toast('Proyek aktif belum berhasil disimpan.', 'error');
    return false;
  }
}

export function applyOpenedProject(data: ProjectData, active: { cloudId: string | null; localId: string | null }) {
  const normalized = normalizeProjectData(data) ?? data;
  const st = useStore.getState();
  st.setDesignDomain('interior');
  st.loadProject(normalized);
  st.ui({ shareMode: null, resetViewRequest: st.resetViewRequest + 1 });
  setActiveProject(active);
  if (active.localId) rememberLocalCloud(active.localId, active.cloudId);
  forgetShareUrl();
  st.markSaved();
  window.dispatchEvent(new Event('intero:projectLoaded'));
}

async function persist(as: boolean) {
  const s = useStore.getState();
  if (s.shareMode === 'view') { toast('Mode lihat saja. Unduh file jika ingin salinan.', 'warning'); return; }
  if (s.designDomain === 'architecture' && s.houseScene) {
    let scene = s.houseScene;
    if (as) {
      const n = window.prompt('Nama proyek:', scene.meta.projectName);
      if (!n?.trim()) return;
      scene = { ...scene, meta: { ...scene.meta, projectName: n.trim(), updatedAt: new Date().toISOString() } };
      s.loadHouseScene(scene, { pushHistory: false, resetCamera: false });
    }
    await saveHouseSceneDraft(scene, as ? crypto.randomUUID() : 'draft');
    s.markSaved();
    toast(`"${scene.meta.projectName}" tersimpan di perangkat ini`, 'success');
    return;
  }
  if (s.shareMode === 'edit') {
    const open = getOpenShare();
    if (!open) { toast('Tautan ini tidak menyimpan balik ke cloud.', 'warning'); return; }
    try {
      await updateProjectShare(open.id, useStore.getState().toProjectData());
      useStore.getState().markSaved();
      toast('Tersimpan ke tautan dan ke akun pemilik. Perangkat lain melihat versi ini.', 'success');
    } catch (e) { toast((e as Error).message, 'error'); }
    return;
  }
  let name = s.projectName;
  const prev = getActiveProject();
  if (as) {
    const n = window.prompt('Nama proyek:', s.projectName);
    if (!n?.trim()) return;
    name = n.trim();
    s.setProjectName(name);
  }
  const data = useStore.getState().toProjectData();
  const localId = await saveLocalProject(as ? null : prev.localId, data);
  const cloudId = as ? null : prev.cloudId;
  setActiveProject({ localId, cloudId });
  rememberLocalCloud(localId, cloudId);
  const session = getSession();
  if (!session) {
    s.markSaved();
    toast(
      isFroyekStudioMode()
        ? `"${name}" tersimpan di perangkat ini.`
        : `"${name}" tersimpan di perangkat ini. Masuk agar ikut tersimpan di akun.`,
      'info',
    );
    return;
  }
  try {
    const row = await saveCloudProject({ id: as ? null : prev.cloudId, name, project: data });
    setActiveProject({ cloudId: row.id, localId });
    rememberLocalCloud(localId, row.id);
    useStore.getState().markSaved();
    toast(`"${name}" tersimpan di akun dan di perangkat ini`, 'success');
  } catch (e) {
    useStore.getState().markSaved();
    toast(`Tersimpan di perangkat. Akun gagal: ${(e as Error).message}`, 'warning');
  }
}

export const fileActions = {
  save(as = false) { void persist(as); },
  download(format?: 'froyek3d') {
    const s = useStore.getState();
    if (s.designDomain === 'architecture' && (format === 'froyek3d' || s.houseScene)) {
      if (!s.houseScene) { toast('Belum ada proyek rumah untuk diunduh.', 'warning'); return; }
      saveFroyek3dFile(s.houseScene);
      toast(`File "${s.houseScene.meta.projectName}.froyek3d.json" diunduh`, 'success');
      return;
    }
    const extension = format === 'froyek3d' ? '.froyek3d.json' : '.intero';
    saveInteroFile(s.toProjectData(), s.projectName, extension);
    toast(`File "${s.projectName}${extension}" diunduh`, 'success');
  },
  async openFile() {
    try {
      const opened = await openInteroDocument();
      if (!opened) return;
      await fileActions.applyOpenedDocument(opened);
    } catch (e) { toast((e as Error).message, 'error'); }
  },
  async openJsonText(text: string, filename: string, opts?: { pushHistory?: boolean }) {
    const opened = parseStudioDocument(text, filename);
    if (!opened) {
      throw new Error(`File "${filename}" tidak valid sebagai .froyek3d.json, desain AI JSON, maupun .intero`);
    }
    await fileActions.applyOpenedDocument(opened, opts);
  },
  async applyOpenedDocument(opened: OpenedInteroDocument, opts?: { pushHistory?: boolean }) {
    if (opened.kind === 'house_scene') {
      clearActiveProject();
      forgetShareUrl();
      await saveHouseSceneDraft(opened.scene, 'draft');
      const st = useStore.getState();
      st.loadHouseScene(opened.scene, { pushHistory: opts?.pushHistory ?? false, resetCamera: true });
      st.ui({ shareMode: null });
      window.dispatchEvent(new Event('intero:projectLoaded'));
      toast(`"${opened.scene.meta.projectName}" dibuka`, 'success');
      return;
    }
    if (opened.kind === 'kernel_scene') {
      clearActiveProject();
      forgetShareUrl();
      const st = useStore.getState();
      st.setDesignDomain('architecture');
      st.setKernelScene(opened.scene, { history: opts?.pushHistory ?? false });
      st.ui({ shareMode: null, showKernelModeler: true, resetViewRequest: st.resetViewRequest + 1 });
      window.dispatchEvent(new Event('intero:projectLoaded'));
      toast(`Adegan "${opened.scene.name}" dimuat ke Modeler 3D`, 'success');
      return;
    }
    if (opened.kind === 'wizard') applyEstimatorWizard(opened.launch);
    const data = opened.kind === 'wizard' ? useStore.getState().toProjectData() : opened.project;
    const localId = await saveLocalProject(null, data);
    applyOpenedProject(data, { cloudId: null, localId });
    toast(`"${data.projectName}" dibuka dari file (${data.cabinets.length} komponen)`, 'success');
  },
  browse() { window.dispatchEvent(new Event('intero:openProjects')); },
  open() { this.browse(); },
  newProject(name = 'Proyek Dapur Baru', options?: { tool: 'house' | 'kitchen' | 'furniture'; prompt: string }) {
    const s = useStore.getState();
    const go = async () => {
      if (!await preserveActiveProject()) return;
      clearActiveProject();
      forgetShareUrl();
      setOpenShare(null);
      const current = useStore.getState();
      current.newProject(name);
      const tool = options?.tool ?? 'kitchen';
      if (tool === 'house') current.setDesignDomain('architecture');
      current.ui({ showStartupModal: false, showWizard: tool === 'kitchen', showHouseWizard: tool === 'house', showBuilder: tool === 'furniture', startupPrompt: options?.prompt ?? '', shareMode: null, viewMode: 'perspective', appMode: 'design', walkthroughMode: false });
    };
    const hasUnsavedInterior = s.designDomain === 'interior' && s.dirty && Boolean(s.items.length || s.walls.length || s.kernelScene);
    if (hasUnsavedInterior && !options) s.ui({ dialog: { kind: 'confirm', title: 'Buat proyek baru?', message: 'Perubahan aktif akan disimpan sebagai proyek tersendiri.', onConfirm: () => { void go(); } } });
    else return go();
  },
  async export(kind: 'png' | 'png_hd' | 'jpg' | 'svg' | 'obj' | 'skp' | 'glb') {
    const s = useStore.getState();
    if (kind === 'svg') {
      if (!s.houseScene?.levels.length) { toast('Denah rumah belum tersedia.', 'warning'); return; }
      const level = s.houseScene.levels.find((entry) => entry.index === s.activeLevel) ?? s.houseScene.levels[0];
      const svg = exportBlueprintSvg(s.houseScene, level.index);
      const filename = `${sanitizeFilename(s.houseScene.meta.projectName)}_denah_L${level.index + 1}.svg`;
      downloadBlob(filename, new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      toast(`File "${filename}" diunduh`, 'success');
      return;
    }
    const ctl = sceneRef.current;
    if (!ctl) { toast('Viewport 3D belum siap.', 'warning'); return; }
    const activeName = s.designDomain === 'architecture' && s.houseScene
      ? s.houseScene.meta.projectName
      : s.projectName;
    if (kind === 'png_hd') {
      exportImage(ctl.screenshotHD(2), `${activeName}_HD`, 'png');
      toast('Gambar PNG Resolusi Tinggi (HD) diunduh', 'success');
      return;
    }
    if (kind === 'png' || kind === 'jpg') { exportImage(ctl.screenshot(kind), activeName, kind); toast(`Gambar ${kind.toUpperCase()} diunduh`, 'success'); return; }
    if (kind === 'glb') {
      try {
        const buffer = await ctl.exportGLB();
        exportGlb(buffer, activeName);
        toast(`File "${activeName}.glb" diunduh`, 'success');
      } catch (e) {
        toast(`Gagal mengekspor .glb: ${(e as Error).message}`, 'error');
      }
      return;
    }
    const obj = ctl.exportOBJ();
    if (kind === 'obj') { exportObj(obj, activeName); toast('File OBJ diunduh (unit meter)', 'success'); }
    else { exportSketchUpFallback(obj, activeName); toast('Format .skp proprietary — diunduh sebagai OBJ untuk diimpor ke SketchUp (File > Import).', 'info'); }
  },
};
