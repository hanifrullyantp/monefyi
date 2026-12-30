import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { DoorOpen, Eye, Link2, MoveDiagonal2, GripHorizontal, X, ClipboardList, CookingPot, Layers as LayersIcon, Ruler, Palette, Lightbulb } from 'lucide-react';
import { useStore } from '../../store';
import { TopToolbar, fileActions } from './TopToolbar';
import { UnifiedToolDock } from './UnifiedToolDock';
import { StructureOutliner } from './StructureOutliner';
import { Viewport, sceneRef } from './Viewport';
import { ComponentLibrary } from './ComponentLibrary';
import { PropertiesPanel } from './PropertiesPanel';
import { LayersPanel } from './LayersPanel';
import { MaterialPanel } from './MaterialPanel';
import { StatusBar } from './ViewControls';
import { Wizard } from './Wizard';
import { ComponentBuilder } from './ComponentBuilder';
import { DragNumber, Field, Modal, Select, toast, useIsMobile } from '../ui';
import { listHouseScenes, listMyComponents, loadDraft, loadHouseSceneDraft, loadPrices, saveDraft, saveHouseSceneDraft, saveLocalProject, saveProjectDocDraft } from '../../lib/persistence';
import { isProjectDocV1Enabled } from '../../projectdoc/flag';
import { parseSceneV2 } from '../../kernel/scene';
import { isSimpleShellActive } from '../../lib/simple-shell-flag';
import { docForAutosave } from '../../projectdoc/session';
import { getActiveProject, getSession } from '../../lib/account';
import { saveCloudProject } from '../../lib/cloud-projects';
import { getOpenShare, updateProjectShare } from '../../lib/share-link';
import { loadCatalog, saveCatalog, PRESET_CATALOG } from '../../lib/catalog';
import { COLOR_PRESETS } from '../../lib/constants';
import type { DoorMaterial } from '../../types';
import { scopedStudioStorageKey } from '../../lib/froyekBrand';
import { generateArchitecturalHouse } from '../../architecture/geometry';
import { decodeAutoImportHash, isAutoImportLocation } from '../../lib/autoImport';
import { isMobileUxV2Enabled } from '../../lib/mobile-ux-flag';
import { MobileChrome, MobileDrawers, MobileTopbar } from '../mobile/MobileUI';
import { MobileV2Bottom, MobileV2CanvasHud, MobileV2TopBar } from '../mobile/MobileShell';
import { ProductionMode } from '../production/ProductionMode';
import { PriceListDialog } from '../production/PriceListDialog';
import { DimensionPanel } from '../dimensions/DimensionPanel';
import { ArDialog, PinPickBanner } from '../xr/ArDialog';
import { PhotoOverlay } from '../xr/PhotoOverlay';
import { launchVR } from '../xr/launch';
import { teamSession } from '../../lib/team-session';
import { forgetShareUrl } from '../../lib/share-link';
import { AiAssistant } from './AiAssistant';
import { RenderAi } from './RenderAi';
import { StartupModal } from './StartupModal';

import { ArchInspectorPanel } from '../architecture/ArchInspectorPanel';
import { RabLiveHud } from '../architecture/RabLiveHud';
// Code-splitting (Gelombang 4): modal besar dimuat saat pertama dibuka, bukan di bundle utama.
const HouseWizardModal = lazy(() => import('../architecture/HouseWizardModal').then((m) => ({ default: m.HouseWizardModal })));
const Blueprint2DModal = lazy(() => import('../architecture/Blueprint2DModal').then((m) => ({ default: m.Blueprint2DModal })));
const KernelModelerModal = lazy(() => import('../kernel/KernelModelerModal').then((m) => ({ default: m.KernelModelerModal })));
import { ImportJsonModal } from '../architecture/ImportJsonModal';
import { McpInstallModal } from '../architecture/McpInstallModal';
import { parseFroyekLaunchParams } from '../../architecture/bridgeRuntime';
import { emitActiveRenderReady } from '../../architecture/bridgeRuntime';
import { activeScenario } from '../../production/hpp';
import { SETTING_CATEGORIES, filterSettings } from '../../lib/settingRegistry';
import type { SettingCategoryId } from '../../lib/settingRegistry';
import { hppTotals } from '../../production/hpp2';

export function Editor({ onBackToLanding }: { onBackToLanding: () => void }) {
  const s = useStore();
  const isMobile = useIsMobile();
  const [activeRail, setActiveRail] = useState<SettingCategoryId | null>(null);
  const [settingSearch, setSettingSearch] = useState('');
  const [spotlightSetting, setSpotlightSetting] = useState<string | null>(null);
  const [settingVisit, setSettingVisit] = useState(0);
  const toolbarDockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function openSetting(event: Event) {
      const setting = (event as CustomEvent<ReturnType<typeof filterSettings>[number]>).detail;
      setSettingSearch('');
      setActiveRail(setting.category);
      setSpotlightSetting(setting.id);
      setSettingVisit((visit) => visit + 1);
    }
    window.addEventListener('studio:open-setting', openSetting);
    return () => window.removeEventListener('studio:open-setting', openSetting);
  }, []);

  useEffect(() => {
    if (!spotlightSetting || !activeRail) return;
    const panel = document.querySelector('.right-studio-panel');
    const target = panel?.querySelector<HTMLElement>(`[data-setting="${spotlightSetting}"]`);
    if (!target) return;
    const control = target.matches('button, input, select, textarea')
      ? target
      : target.querySelector<HTMLElement>('input, select, textarea') ?? target.querySelector<HTMLElement>('button');
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    (control ?? target).focus({ preventScroll: true });
    const timer = window.setTimeout(() => setSpotlightSetting(null), 1600);
    return () => window.clearTimeout(timer);
  }, [activeRail, settingVisit, spotlightSetting]);

  useEffect(() => {
    listMyComponents().then((c) => { if (c.length) useStore.getState().setCustomComponents(c); });
    loadPrices().then((p) => { if (p) useStore.getState().ui({ prices: p }); });
    loadCatalog().then((c) => { useStore.getState().ui({ catalog: c }); if (!c.some((x) => x.id === PRESET_CATALOG[0].id)) void saveCatalog(PRESET_CATALOG); });
    if (useStore.getState().showStartupModal) return;
    let cancelled = false;
    const isArchBridgeLaunch = () => {
      const st = useStore.getState();
      if (st.shareMode || st.houseScene || st.designDomain === 'architecture' || st.froyekSession.connected || st.froyekSession.sessionNonce) {
        return true;
      }
      if (typeof window !== 'undefined') {
        return parseFroyekLaunchParams(window.location.search, window.location.hash).shouldEnterEditorImmediately;
      }
      return false;
    };
    const ensureStarterHouse = async () => {
      if (useStore.getState().importedSessionLock) return;
      const savedHouse = await loadHouseSceneDraft('draft') ?? (await listHouseScenes())[0];
      const cur = useStore.getState();
      if (cancelled || cur.showStartupModal || cur.importedSessionLock || cur.houseScene || cur.showImportJson || cur.items.length) return;
      const restoreKernel = async () => {
        const d = await loadDraft();
        const ks = d?.data.kernelScene ? parseSceneV2(d.data.kernelScene).scene : null;
        if (!cancelled && !useStore.getState().showStartupModal && ks && !useStore.getState().kernelScene) useStore.getState().setKernelScene(ks, { history: false });
      };
      if (savedHouse) {
        cur.loadHouseScene(savedHouse.scene);
        cur.markSaved();
        await restoreKernel();
        cur.ui({ resetViewRequest: cur.resetViewRequest + 1 });
        return;
      }
      const starter = generateArchitecturalHouse({
        projectName: 'Rumah Tropis Modern 70m²',
        areaM2: 70,
        floors: 2,
        bedrooms: 3,
        bathrooms: 2,
        style: 'minimalis',
        roofType: 'limasan',
      });
      cur.loadHouseScene(starter);
      cur.markSaved();
      await restoreKernel();
      cur.ui({ resetViewRequest: cur.resetViewRequest + 1 });
    };
    if (typeof window !== 'undefined') {
      const autoPayload = isAutoImportLocation(window.location.search, window.location.hash)
        ? decodeAutoImportHash(window.location.hash)
        : null;
      if (autoPayload) {
        // Scene diimpor dari URL: jangan biarkan draft Dexie / starter house menimpa.
        useStore.getState().setImportedSessionLock(true);
        return;
      }
    }
    if (isArchBridgeLaunch()) {
      const hasParentHost = typeof window !== 'undefined' && (Boolean(window.opener) || window.parent !== window);
      if (!hasParentHost && !useStore.getState().houseScene && !useStore.getState().showStartupModal) {
        void ensureStarterHouse();
        return () => { cancelled = true; };
      }
      const bridgeWait = window.setTimeout(() => {
        const cur = useStore.getState();
        if (!cur.showStartupModal && !cur.importedSessionLock && !cur.houseScene && !cur.froyekSession.connected) {
          void ensureStarterHouse();
        }
      }, 1500);
      return () => { cancelled = true; window.clearTimeout(bridgeWait); };
    }
  }, []);
  // Peer-to-peer live sync: snapshots stay between browsers on their direct WebRTC data channel.
  useEffect(() => {
    let remoteApplying = false;
    let sendTimer: ReturnType<typeof setTimeout> | null = null;
    const sendInterior = () => {
      const st = useStore.getState();
      if (st.designDomain === 'interior' && !st.froyekSession.readOnly && st.shareMode !== 'view') teamSession.sendProject(st.toProjectData());
    };
    teamSession.onSnapshot((data) => {
      const st = useStore.getState();
      if (st.designDomain !== 'interior' || st.froyekSession.readOnly || st.shareMode === 'view') return;
      remoteApplying = true;
      st.loadProject(data);
      useStore.setState({ dirty: true });
      window.setTimeout(() => { remoteApplying = false; }, 0);
    });
    const unsubscribeStore = useStore.subscribe((st, prev) => {
      if (remoteApplying || !teamSession.connected) return;
      const changed = st.items !== prev.items || st.walls !== prev.walls || st.settings !== prev.settings || st.projectName !== prev.projectName || st.dimensions !== prev.dimensions || st.customComponents !== prev.customComponents || st.materialCatalog !== prev.materialCatalog || st.hiddenPeople !== prev.hiddenPeople || st.kernelScene !== prev.kernelScene;
      if (!changed) return;
      if (sendTimer) clearTimeout(sendTimer);
      sendTimer = setTimeout(sendInterior, 280);
    });
    const unsubscribeTeam = teamSession.subscribe((state) => {
      if (state.status === 'connected' && state.role === 'host') {
        if (sendTimer) clearTimeout(sendTimer);
        sendTimer = setTimeout(sendInterior, 80);
      }
    });
    return () => {
      unsubscribeStore(); unsubscribeTeam();
      if (sendTimer) clearTimeout(sendTimer);
      teamSession.onSnapshot(() => {});
      teamSession.close();
    };
  }, []);
  // Autosave: debounce 2s on-change + interval 10s
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const save = async () => {
      const st = useStore.getState();
      if (!st.canvasPreferences.autosave || st.shareMode === 'view' || st.froyekSession.readOnly) return;
      if (st.designDomain === 'architecture' && st.houseScene) {
        await saveHouseSceneDraft(st.houseScene, 'draft');
        if (st.houseScene.meta.projectId !== 'draft') await saveHouseSceneDraft(st.houseScene, st.houseScene.meta.projectId);
        if (st.kernelScene) await saveDraft(st.toProjectData());
        st.markSaved();
        return;
      }
      if (!st.items.length && !st.walls.length && !st.kernelScene) return;
      if (isProjectDocV1Enabled()) {
        const bundle = docForAutosave();
        if (bundle) await saveProjectDocDraft(bundle);
      }
      const data = useStore.getState().toProjectData();
      await saveDraft(data);
      if (st.shareMode === 'edit') {
        const open = getOpenShare();
        if (!open) return;
        try { await updateProjectShare(open.id, data); } catch { return; }
        st.markSaved();
        return;
      }
      const active = getActiveProject();
      if (active.localId) { try { await saveLocalProject(active.localId, data); } catch { /* salinan lokal opsional */ } }
      if (active.cloudId && getSession()) {
        try { await saveCloudProject({ id: active.cloudId, name: data.projectName, project: data }); }
        catch { return; }
      }
      st.markSaved();
    };
    const unsub = useStore.subscribe((st, p) => {
      if (
        st.houseScene !== p.houseScene ||
        st.items !== p.items ||
        st.walls !== p.walls ||
        st.settings !== p.settings ||
        st.projectName !== p.projectName ||
        st.dimensions !== p.dimensions ||
        st.customComponents !== p.customComponents ||
        st.materialCatalog !== p.materialCatalog ||
        st.hiddenPeople !== p.hiddenPeople ||
        st.kernelScene !== p.kernelScene
      ) {
        if (t) clearTimeout(t);
        t = setTimeout(save, 1500);
      }
    });
    const iv = setInterval(() => { if (useStore.getState().dirty) save(); }, 10000);
    return () => { unsub(); clearInterval(iv); if (t) clearTimeout(t); };
  }, []);
  // Theme
  useEffect(() => { document.documentElement.setAttribute('data-theme', s.theme); }, [s.theme]);
  // Keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt instanceof HTMLInputElement || tgt instanceof HTMLTextAreaElement || tgt instanceof HTMLSelectElement || tgt.isContentEditable) return;
      const st = useStore.getState();
      if (st.showStartupModal) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const readOnly = st.shareMode === 'view' || st.froyekSession.readOnly;
      if (st.designDomain === 'architecture') {
        if (k === 'escape') {
          if (st.walkthroughMode) {
            st.ui({ walkthroughMode: false });
            return;
          }
          st.setArchSelection([]);
          st.ui({ dialog: null });
          sceneRef.current?.clearMeasures();
          return;
        }
        if ((k === 'delete' || k === 'backspace') && !readOnly && st.selectedArchIds.length && st.houseScene) {
          e.preventDefault();
          const cmds: Array<{ type: 'remove_opening' | 'remove_furniture'; targetId: string }> = [];
          for (const id of st.selectedArchIds) {
            if (st.houseScene.openings.some((o) => o.id === id)) cmds.push({ type: 'remove_opening', targetId: id });
            else if (st.houseScene.furniture.some((f) => f.id === id)) cmds.push({ type: 'remove_furniture', targetId: id });
          }
          if (cmds.length) {
            st.applyArchCommandsToStore(cmds);
            st.setArchSelection([]);
            toast('Elemen terpilih dihapus', 'info');
          }
          return;
        }
        if (k === 'f') { st.ui({ focusRequest: st.focusRequest + 1 }); return; }
        if (!mod && !e.shiftKey) {
          if (k === 'v') { st.ui({ archTool: 'select' }); return; }
          if (k === 'm' && !readOnly) { st.ui({ archTool: 'move' }); return; }
          if (k === 't') { st.ui({ archTool: 'tape' }); return; }
          if (k === '1') { st.setViewMode('perspective'); return; }
          if (k === '2') { st.setViewMode('top'); return; }
          if (k === '3') { st.setViewMode('front'); return; }
          if (k === '4') { st.setViewMode('right'); return; }
          if (k === '5') { st.setViewMode('iso'); return; }
        }
      }
      if (isSimpleShellActive(st.uiMode)) {
        if (mod && e.shiftKey && k === 'p') { e.preventDefault(); st.setAppMode(st.appMode === 'design' ? 'production' : 'design'); return; }
        if (mod && e.shiftKey && k === 'z') { e.preventDefault(); st.redo(); return; }
        if (mod && k === 'z') { e.preventDefault(); st.undo(); return; }
        if (mod && k === 'y') { e.preventDefault(); st.redo(); return; }
        if (k === 'escape') { st.clearSelection(); st.ui({ dialog: null }); return; }
        return;
      }
      if ((mod && k === 'k') || (k === '/' && !mod)) { e.preventDefault(); st.ui({ showSearch: !st.showSearch }); return; }
      if (readOnly && (k === 'delete' || k === 'backspace')) return;
      if (mod && e.shiftKey && k === 't') { e.preventDefault(); st.setTheme(st.theme === 'light' ? 'dark' : 'light'); return; }
      if (mod && e.shiftKey && k === 'p') { e.preventDefault(); st.setAppMode(st.appMode === 'design' ? 'production' : 'design'); return; }
      if (mod && e.shiftKey && k === 'v') { e.preventDefault(); void launchVR(); return; }
      if (mod && e.shiftKey && k === 'k') { if (!readOnly) { e.preventDefault(); st.ui({ showBuilder: true }); } return; }
      if (mod && e.shiftKey && k === 's' && readOnly) return;
      if (mod && e.shiftKey && k === 's') { e.preventDefault(); fileActions.save(true); return; }
      if (mod && e.shiftKey && k === 'z') { e.preventDefault(); st.redo(); return; }
      if (mod && e.shiftKey && k === 'g') { e.preventDefault(); toast('Ungroup: item dilepas dari parent', 'info'); st.patchItems(st.selectedIds, { config: { parentId: undefined } }); return; }
      if (mod) {
        switch (k) {
          case 'z': e.preventDefault(); st.undo(); return;
          case 'y': e.preventDefault(); st.redo(); return;
          case 'c': e.preventDefault(); if (!readOnly) { st.copy(); if (st.selectedIds.length) toast('Disalin', 'info'); } return;
          case 'v': e.preventDefault(); if (!readOnly) st.paste(); return;
          case 'x': e.preventDefault(); if (!readOnly) st.cut(); return;
          case 'd': e.preventDefault(); if (!readOnly) st.duplicateItems(st.selectedIds); return;
          case 'a': e.preventDefault(); if (!readOnly) st.selectAll(); return;
          case 'n': e.preventDefault(); if (!readOnly) fileActions.newProject(); return;
          case 'o': e.preventDefault(); if (!readOnly) fileActions.open(); return;
          case 's': e.preventDefault(); fileActions.save(); return;
          case 'g': e.preventDefault(); if (!readOnly && st.selectedIds.length > 1) { const [first, ...rest] = st.selectedIds; st.patchItems(rest, { config: { parentId: first } }); toast('Grup dibuat (parent-child)', 'success'); } return;
        }
        return;
      }
      if (e.shiftKey) {
        switch (k) {
          case 'o': st.setOpenMode(true); return;
          case 'c': st.setOpenMode(false); return;
          case 'd': st.setDim({ showDimensions: !st.showDimensions }); st.ui({ showDimPanel: !st.showDimensions }); return;
          case 'm': if (!readOnly && st.selectedIds.length) st.ui({ dialog: { kind: 'mirror' } }); return;
          case 'a': if (!readOnly && st.selectedIds.length) st.ui({ dialog: { kind: 'array' } }); return;
          case 'p': if (!readOnly) st.setTool('protractor'); return;
        }
        return;
      }
      if (st.designDomain === 'architecture') {
        switch (k) {
          case 'v': st.ui({ archTool: 'select' }); return;
          case 'r': if (!readOnly) st.ui({ archTool: 'draw_room' }); return;
          case 'w': if (!readOnly) st.ui({ archTool: 'draw_wall' }); return;
          case 'd': if (!readOnly) st.ui({ archTool: 'place_door' }); return;
          case 'j': if (!readOnly) st.ui({ archTool: 'place_window' }); return;
          case 'm': if (!readOnly) st.ui({ archTool: 'move' }); return;
          case 'q': if (!readOnly) st.ui({ archTool: 'rotate' }); return;
          case 't': st.ui({ archTool: 'tape' }); return;
          case 'b': if (!readOnly) st.ui({ archTool: 'paint' }); return;
          case 'c': if (!readOnly) st.ui({ showImportJson: true }); return;
          case 'o': st.toggleAllDoors(); return;
          case 'f': sceneRef.current?.fitArchitectureCamera(true); return;
          case 'i': setActiveRail('transform'); return;
        }
      }
      switch (k) {
        case 'v': st.setTool('select'); break; case 'h': st.setTool('hand'); break; case 'o': st.setTool('orbit'); break; case 'z': st.setTool('zoom'); break;
        case 'm': if (!readOnly) st.setTool('move'); break; case 'r': if (!readOnly) st.setTool('rotate'); break; case 's': if (!readOnly) st.setTool('scale'); break; case 't': st.setTool('tape'); break;
        case 'd': if (!readOnly) st.setTool('dimension'); break; case 'b': if (!readOnly) st.setTool('paint'); break; case 'i': setActiveRail('transform'); break; case 'q': if (!readOnly) st.setTool('rotate'); break; case 'c': if (!readOnly) st.ui({ showLibrary: !st.showLibrary }); break;
        case 'escape': st.clearSelection(); st.ui({ dialog: null }); sceneRef.current?.clearMeasures(); break;
        case 'delete': case 'backspace': if (!readOnly && st.selectedIds.length) { e.preventDefault(); st.removeItems(st.selectedIds); } break;
        case 'f': st.ui({ focusRequest: st.focusRequest + 1 }); break;
        case '1': st.setViewMode('perspective'); break; case '2': st.setViewMode('top'); break; case '3': st.setViewMode('front'); break; case '4': st.setViewMode('right'); break; case '5': st.setViewMode('iso'); break;
        case 'l': setActiveRail((current) => current === 'structure' ? null : 'structure'); break; case 'p': setActiveRail('transform'); break; case 'k': if (!readOnly) st.ui({ showLibrary: !st.showLibrary }); break;
        case 'a': if (!readOnly && st.selectedIds.length >= 2) setActiveRail('transform'); break;
      }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);

  const inProd = s.appMode === 'production';
  const shell = isSimpleShellActive(s.uiMode);
  const mobileV2 = isMobile && isMobileUxV2Enabled();
  const productionScenario = activeScenario(s.settings);
  const productionRows = s.settings.production.hppRows[productionScenario.id] ?? [];
  const productionTotals = productionRows.length ? hppTotals(productionRows, productionScenario.margin, productionScenario.ppnOn) : null;
  const validityMatch = s.settings.production.terms.match(/(?:berlaku|valid|validity)[^0-9]*(\d+)\s*hari/i);
  const poster = productionTotals && s.settings.production.clientName.trim() && validityMatch
    ? {
        customerName: s.settings.production.clientName.trim(),
        projectName: s.projectName,
        materialSummary: s.items.map((item) => item.materials.doorColor).filter(Boolean).slice(0, 3).join(' · '),
        priceRp: productionTotals.sellFinal,
        validityDays: Number(validityMatch[1]),
      }
    : undefined;
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 1400) useStore.getState().ui({ showLayers: false, layersDocked: false });
  }, []);
  useEffect(() => {
    if (!mobileV2) return;
    try { if (localStorage.getItem(scopedStudioStorageKey('intero_mobile_people_set')) === '1') return; } catch { return; }
    useStore.setState({ showPeople: false });
  }, [mobileV2]);
  const showLayersFloating = s.showLayers && !s.layersDocked && !isMobile && s.uiMode === 'advanced' && !inProd;
  const showSidebar = !isMobile && !inProd && activeRail !== null;
  const railIcons = [ClipboardList, CookingPot, LayersIcon, Ruler, Palette, Lightbulb];
  const settingResults = filterSettings(settingSearch).filter((result) => s.designDomain === 'interior' || result.category === 'structure');
  const [sidebarW, setSidebarW] = useState(() => { try { return Math.max(260, Math.min(480, JSON.parse(localStorage.getItem(scopedStudioStorageKey('intero_sidebarW')) || '320'))); } catch { return 320; } });
  const sidebarDrag = useRef<{ startX: number; startW: number } | null>(null);
  const onSidebarResize = (e: React.PointerEvent) => {
    e.preventDefault();
    sidebarDrag.current = { startX: e.clientX, startW: sidebarW };
    const move = (ev: PointerEvent) => { if (!sidebarDrag.current) return; setSidebarW(Math.max(260, Math.min(480, sidebarDrag.current.startW - (ev.clientX - sidebarDrag.current.startX)))); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); sidebarDrag.current = null; try { localStorage.setItem(scopedStudioStorageKey('intero_sidebarW'), JSON.stringify(sidebarWRef.current)); } catch { /* ignore */ } };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const sidebarWRef = useRef(sidebarW); sidebarWRef.current = sidebarW;

  return (
    <div className={`flex flex-col h-full min-h-0 theme-transition${mobileV2 ? ' mv2' : ''}`} style={{ background: 'var(--bg-main)', color: 'var(--text-primary)', paddingBottom: isMobile && !mobileV2 && s.appMode === 'design' ? 64 : 0, maxWidth: '100%', minHeight: isMobile ? '100dvh' : undefined, overflowX: 'hidden' }}>
      {mobileV2 ? <MobileV2TopBar /> : isMobile && <MobileTopbar />}
      <TopToolbar
        onBackToLanding={onBackToLanding}
        headless={isMobile}
        quickMenuDockRef={toolbarDockRef}
        layersOpen={activeRail === 'structure'}
        onToggleLayers={() => setActiveRail((current) => current === 'structure' ? null : 'structure')}
        onOpenTransform={() => setActiveRail('transform')}
      />
      {s.shareMode && <ShareBanner mode={s.shareMode} />}
      {!inProd && !mobileV2 && !shell && s.designDomain === 'interior' && <ContextBar />}
      <div className={`flex-1 flex min-h-0 relative${mobileV2 ? ' mv2-stage' : ''}`}>
        <div className="flex-1 relative min-w-0 min-h-0 h-full">
          <Viewport key={String(s.canvasPreferences.antialias)} toolbarDockRef={toolbarDockRef} />
          {!inProd && <UnifiedToolDock viewOnly={s.shareMode === 'view' || s.froyekSession.readOnly} />}
          {s.showLibrary && !isMobile && !inProd && s.designDomain === 'interior' && <div className="float-panel" style={{ left: 68, top: 12, bottom: 12 }}><ComponentLibrary /></div>}
          {showLayersFloating && !shell && s.designDomain === 'interior' && <FloatingLayers />}
          {!shell && <DimensionPanel />}
          {!inProd && !mobileV2 && <RabLiveHud />}
          {!isMobile && <nav data-testid="right-rail" aria-label="Kategori pengaturan" className="absolute right-2 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-1 rounded-xl p-1 shadow-md" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>{SETTING_CATEGORIES.map((category, index) => { const Icon = railIcons[index]; const disabled = inProd || s.shareMode === 'view' || s.froyekSession.readOnly || shell; return <button key={category.id} type="button" data-testid={`right-rail-${category.id}`} aria-label={category.label} aria-pressed={activeRail === category.id} title={disabled ? `${category.label} (tidak tersedia)` : category.label} onClick={() => { if (!disabled) setActiveRail((current) => current === category.id ? null : category.id); }} className="icon-btn" style={{ width: 34, height: 34, color: activeRail === category.id ? 'var(--brand-primary)' : 'var(--text-secondary)', opacity: disabled ? 0.58 : 1 }}><Icon size={16} /></button>; })}</nav>}
          {mobileV2 && !inProd && <MobileV2CanvasHud />}
        </div>
        {!isMobile && !inProd && s.shareMode !== 'view' && !s.froyekSession.readOnly && !shell && (
          <aside aria-hidden={!showSidebar} inert={!showSidebar} className="right-studio-panel relative flex flex-col shrink-0 overflow-hidden" style={{ width: showSidebar ? sidebarW : 0, opacity: showSidebar ? 1 : 0, transform: showSidebar ? 'translateX(0)' : 'translateX(14px)', pointerEvents: showSidebar ? 'auto' : 'none', transition: 'width 450ms cubic-bezier(0.16, 1, 0.3, 1), opacity 450ms cubic-bezier(0.16, 1, 0.3, 1), transform 450ms cubic-bezier(0.16, 1, 0.3, 1)', background: 'var(--bg-panel)', borderLeft: showSidebar ? '1px solid var(--border)' : 'none' }}>
            <style>{`
              @media (prefers-reduced-motion: reduce) { .right-studio-panel { transition: none !important; } }
              .right-studio-panel [data-setting]:focus-within { outline: 2px solid var(--brand-primary); outline-offset: -2px; border-radius: 6px; }
            `}</style>
            <div className="flex flex-col h-full" style={{ width: sidebarW }}>
            <div className="sidebar-resizer" style={{ touchAction: 'none' }} onPointerDown={onSidebarResize} title="Resize panel" />
            <div className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: '1px solid var(--border)' }}><strong className="flex-1 text-[13px]">{SETTING_CATEGORIES.find((c) => c.id === activeRail)?.label}</strong><button type="button" className="icon-btn" aria-label="Tutup panel" onClick={() => setActiveRail(null)}><X size={15} /></button></div>
            <div className="p-2"><input className="input w-full" type="search" value={settingSearch} onChange={(e) => setSettingSearch(e.target.value)} placeholder="Cari pengaturan, ukuran, warna, layer..." aria-label="Cari pengaturan" /></div>
            {settingSearch.trim() ? (
              <div className="flex-1 min-h-0 overflow-y-auto p-2" data-testid="right-studio-tray">
                {settingResults.map((result) => (
                  <button key={result.id} type="button" className="w-full text-left rounded-lg p-2 mb-1" style={{ border: '1px solid var(--border)' }} onClick={() => {
                    setActiveRail(result.category);
                    setSettingSearch('');
                    setSpotlightSetting(result.id);
                    setSettingVisit((visit) => visit + 1);
                  }}>
                    <span className="block text-[12px] font-semibold">{result.label}</span>
                    <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{SETTING_CATEGORIES.find((c) => c.id === result.category)?.label}</span>
                  </button>
                ))}
                {settingResults.length === 0 && <p className="p-3 text-[12px]" style={{ color: 'var(--text-tertiary)' }}>Tidak ada pengaturan yang cocok.</p>}
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto" data-testid="right-studio-tray" data-spotlight={spotlightSetting}>
                {activeRail === 'structure' ? (
                  <div className="h-full" data-setting="structure-outliner" tabIndex={-1}>{s.designDomain === 'interior' && s.items.length ? <LayersPanel embedded /> : <StructureOutliner />}</div>
                ) : s.designDomain === 'architecture' ? (
                  activeRail === 'material' ? <MaterialPanel /> : activeRail === 'project' || activeRail === 'transform' ? <ArchInspectorPanel /> : <p className="p-3 text-[12px]" style={{ color: 'var(--text-secondary)' }}>Kategori ini tersedia untuk desain dapur dan kabinet.</p>
                ) : (
                  activeRail && <PropertiesPanel key={`${activeRail}:${settingVisit}`} embedded category={activeRail} />
                )}
              </div>
            )}
            </div>
          </aside>
        )}
        {s.appMode === 'production' && <ProductionMode />}
      </div>
      {!isMobile && <StatusBar />}
      {mobileV2 && !inProd && <MobileV2Bottom />}
      {mobileV2 && <MobileDrawers legacyActions={false} />}
      {isMobile && !mobileV2 && <MobileChrome />}
      {s.showWizard && <Wizard prompt={s.startupPrompt} onClose={() => s.ui({ showWizard: false, startupPrompt: '' })} />}
      {s.showHouseWizard && (
        <Suspense fallback={null}>
          <HouseWizardModal prompt={s.startupPrompt} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <Blueprint2DModal />
      </Suspense>
      <Suspense fallback={null}>
        <KernelModelerModal />
      </Suspense>
      <ImportJsonModal />
      <McpInstallModal />
      <AiAssistant open={s.showAiChat} onClose={() => s.ui({ showAiChat: false })} />
       <RenderAi
         open={s.showRenderAi}
         onClose={() => s.ui({ showRenderAi: false })}
         poster={poster}
         onRenderReady={s.froyekSession.connected ? emitActiveRenderReady : undefined}
       />
      <ArDialog /><PinPickBanner /><PhotoOverlay /><PriceListDialog />
      {s.showBuilder && <ComponentBuilder prompt={s.startupPrompt} onClose={() => s.ui({ showBuilder: false, startupPrompt: '' })} />}
      {s.dialog?.kind === 'confirm' && (
        <Modal onClose={() => s.ui({ dialog: null })} width={420}><div className="p-6 flex flex-col gap-4"><h3 className="text-[16px] font-bold">{s.dialog.title}</h3><p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>{s.dialog.message}</p><div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => s.ui({ dialog: null })}>Batal</button><button className="btn btn-primary" onClick={() => { const fn = s.dialog?.onConfirm; s.ui({ dialog: null }); fn?.(); }}>Ya, lanjutkan</button></div></div></Modal>
      )}
      {s.dialog?.kind === 'mirror' && !shell && <MirrorDialog />}
      {s.dialog?.kind === 'array' && !shell && <ArrayDialog />}
      {s.showStartupModal && <StartupModal />}
    </div>
  );
}

function ShareBanner({ mode }: { mode: 'view' | 'edit' }) {
  const s = useStore();
  const isArch = s.designDomain === 'architecture';
  const archDoorIds = isArch ? (s.houseScene?.openings ?? []).filter((o) => o.kind.startsWith('pintu')).map((o) => o.id) : [];
  const archCabinetIds = isArch ? (s.houseScene?.furniture ?? []).filter((f) => f.cabinetSpec || f.kind === 'lemari_pakaian' || f.kind === 'kitchen_set_i' || f.kind === 'kitchen_set_l').map((f) => f.id) : [];
  const doorsOpen = isArch
    ? (archDoorIds.some((id) => s.openArchIds.includes(id)) || archCabinetIds.some((id) => s.openCabinetIds.includes(id)))
    : s.openIds.length > 0;
  const noDoors = isArch ? archDoorIds.length === 0 && archCabinetIds.length === 0 : s.items.length === 0;
  const toggleDoors = () => {
    const st = useStore.getState();
    st.toggleAllDoors();
    toast(doorsOpen ? 'Menutup semua pintu/laci' : 'Membuka semua pintu/laci', 'info');
  };
  const close = () => { forgetShareUrl(); useStore.getState().ui({ shareMode: null }); toast('Tautan ditutup — proyek menjadi lokal & autosave aktif', 'info'); };
  return (
    <div className="share-banner shrink-0" style={{ minHeight: 36, background: mode === 'view' ? 'var(--brand-primary-soft)' : '#FFF7E6', color: mode === 'view' ? 'var(--brand-primary)' : '#92600A', borderBottom: '1px solid var(--border)' }}>
      {mode === 'view' ? <Eye size={14} /> : <Link2 size={14} />}
      <span className="flex-1 truncate">{mode === 'view' ? 'Mode Lihat Saja — Anda dapat memutar kamera & membuka pintu.' : 'Bisa edit. Perubahan tersimpan ke tautan dan ke akun pemilik, jadi perangkat lain melihat versi yang sama.'}</span>
      <button
        type="button"
        data-testid="share-banner-open-doors-btn"
        disabled={noDoors}
        className={`btn btn-sm ${doorsOpen ? 'btn-primary' : 'btn-secondary'}`}
        style={{ height: 26, fontSize: 11.5, fontWeight: 600 }}
        onClick={toggleDoors}
      >
        <DoorOpen size={13} /> {doorsOpen ? 'Tutup Pintu' : 'Buka Pintu'}
      </button>
      <button className="btn btn-sm btn-secondary hidden sm:inline-flex" style={{ height: 26, fontSize: 11 }} onClick={() => fileActions.download()}>Unduh .intero</button>
      <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={close} data-tip="Tutup tautan"><X size={13} /></button>
    </div>
  );
}

function FloatingLayers() {
  const showLibrary = useStore((st) => st.showLibrary);
  const [size, setSize] = useState(() => ({ w: 300, h: 360 }));
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const baseLeft = showLibrary ? 68 + 340 + 8 : 68;
  const ref = useRef<HTMLDivElement>(null);
  const onGrip = (e: React.PointerEvent) => {
    const start = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
    const move = (ev: PointerEvent) => setPos({ x: Math.max(0, start.px + ev.clientX - start.x), y: Math.max(0, start.py - (ev.clientY - start.y)) });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const onResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, w: size.w, h: size.h };
    const move = (ev: PointerEvent) => setSize({ w: Math.max(240, start.w + ev.clientX - start.x), h: Math.max(200, start.h - (ev.clientY - start.y)) });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (
    <div ref={ref} className="float-panel layers-float rounded-2xl overflow-hidden flex flex-col" style={{ left: baseLeft + pos.x, bottom: 64 + pos.y, width: size.w, height: size.h, boxShadow: 'var(--shadow-lg)' }}>
      <div className="flex justify-center cursor-grab py-0.5" style={{ color: 'var(--text-tertiary)', touchAction: 'none' }} onPointerDown={onGrip}><GripHorizontal size={14} /></div>
      <div className="flex-1 min-h-0"><LayersPanel /></div>
      <div className="absolute flex items-center justify-center" style={{ right: 2, top: 2, width: 26, height: 26, cursor: 'nesw-resize', color: 'var(--text-tertiary)', touchAction: 'none' }} onPointerDown={onResize} title="Resize panel"><MoveDiagonal2 size={13} /></div>
    </div>
  );
}

function ContextBar() {
  const s = useStore();
  const sel = s.items.find((i) => i.id === s.selectedIds[0]);
  if (!(s.tool === 'move' || s.tool === 'rotate' || s.tool === 'paint' || s.tool === 'scale') || s.uiMode === 'simple') return null;
  return (
    <div className="flex items-center gap-3 px-3 shrink-0 text-[12px]" style={{ height: 36, background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
      {s.tool === 'move' && sel && (<>
        <span className="font-semibold">Move</span>
        <span className="label">X</span><div style={{ width: 120 }}><DragNumber value={sel.position.x} step={10} onDragStart={s.pushHistory} onChange={(v, c) => s.patchItem(sel.id, { position: { x: v } }, c && false)} /></div>
        <span className="label">Y</span><div style={{ width: 110 }}><DragNumber value={sel.position.y} min={0} step={10} onDragStart={s.pushHistory} onChange={(v, c) => s.patchItem(sel.id, { position: { y: v } }, c && false)} /></div>
        <span className="label">Z</span><div style={{ width: 120 }}><DragNumber value={sel.position.z} step={10} onDragStart={s.pushHistory} onChange={(v, c) => s.patchItem(sel.id, { position: { z: v } }, c && false)} /></div>
        <span className="label ml-2">Snap</span><Select className="w-24" value={String(s.snapSize)} onChange={(v) => { s.ui({ snapSize: +v }); sceneRef.current?.transform.setTranslationSnap(+v); }} options={[{ value: '1', label: '1 mm' }, { value: '10', label: '10 mm' }, { value: '50', label: '50 mm' }, { value: '100', label: '100 mm' }]} />
        <span className="label">Shift = snap 1 mm · snap tepi kabinet 20 mm</span>
      </>)}
      {s.tool === 'move' && !sel && <span className="label">Pilih objek untuk menampilkan gizmo XYZ.</span>}
      {s.tool === 'rotate' && sel && (<>
        <span className="font-semibold">Rotate</span><span className="label">Sudut</span><div style={{ width: 110 }}><DragNumber value={sel.rotationY} unit="°" step={15} snapOptions={[15]} onDragStart={s.pushHistory} onChange={(v, c) => s.patchItem(sel.id, { rotationY: v }, c && false)} /></div>
        <span className="label">Snap 15° (Shift = 5°) · Pivot: pusat footprint</span>
        {[45, 90, 180].map((a) => <button key={a} className="btn btn-secondary btn-sm" onClick={() => s.patchItem(sel.id, { rotationY: (sel.rotationY + a) % 360 })}>+{a}°</button>)}
      </>)}
      {s.tool === 'scale' && <span className="label">Scale: drag gizmo untuk resize bebas — dimensi parametrik diperbarui otomatis saat dilepas (snap 5%).</span>}
      {s.tool === 'paint' && (<>
        <span className="font-semibold">Paint</span>
        <Select className="w-32" value={s.paintMaterial} onChange={(v) => s.ui({ paintMaterial: v as DoorMaterial })} options={(['HPL', 'Duco', 'PVC', 'ACP', 'Solid Wood', 'Glass'] as DoorMaterial[]).map((v) => ({ value: v, label: v }))} />
        <input type="color" value={s.paintColor} onChange={(e) => s.ui({ paintColor: e.target.value.toUpperCase() })} className="w-8 h-7 rounded cursor-pointer" style={{ border: '1px solid var(--border)', background: 'transparent' }} />
        <div className="flex gap-1">{COLOR_PRESETS.slice(0, 14).map((c) => <button key={c.hex} title={c.name} className="w-5 h-5 rounded-md" style={{ background: c.hex, outline: s.paintColor === c.hex ? '2px solid var(--brand-primary)' : '1px solid var(--border)', outlineOffset: 1 }} onClick={() => s.ui({ paintColor: c.hex })} />)}</div>
        <span className="label">Mode: objek (pintu + panel ikut). Klik objek di viewport untuk menerapkan.</span>
      </>)}
    </div>
  );
}

function MirrorDialog() {
  const s = useStore();
  return (
    <Modal onClose={() => s.ui({ dialog: null })} width={380}>
      <div className="p-6 flex flex-col gap-4"><h3 className="text-[16px] font-bold">Mirror</h3><p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>Cerminkan {s.selectedIds.length} objek terhadap sumbu. Item di dinding: urutan dibalik & engsel/aksesoris ditukar.</p>
        <div className="grid grid-cols-2 gap-2">{(['x', 'z'] as const).map((ax) => <button key={ax} className="btn btn-secondary" onClick={() => { s.mirrorItems(s.selectedIds, ax); s.ui({ dialog: null }); toast(`Mirror sumbu ${ax.toUpperCase()}`, 'success'); }}>Sumbu {ax.toUpperCase()} {ax === 'x' ? '(kiri-kanan)' : '(depan-belakang)'}</button>)}</div>
      </div>
    </Modal>
  );
}
function ArrayDialog() {
  const s = useStore();
  const [o, setO] = useState({ mode: 'linear' as 'linear' | 'grid' | 'circular', count: 3, spacing: 0, countY: 2, spacingY: 200, radius: 1200, axis: 'x' as 'x' | 'z' });
  return (
    <Modal onClose={() => s.ui({ dialog: null })} width={440}>
      <div className="p-6 flex flex-col gap-4"><h3 className="text-[16px] font-bold">Array</h3>
        <div className="seg">{(['linear', 'grid', 'circular'] as const).map((m) => <button key={m} className={o.mode === m ? 'active' : ''} onClick={() => setO({ ...o, mode: m })}>{m === 'linear' ? 'Linear' : m === 'grid' ? 'Grid' : 'Circular'}</button>)}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Jumlah"><DragNumber value={o.count} min={2} max={30} unit="" onChange={(v) => setO({ ...o, count: v })} /></Field>
          {o.mode !== 'circular' && <Field label="Jarak antar (spacing)"><DragNumber value={o.spacing} min={-500} max={3000} onChange={(v) => setO({ ...o, spacing: v })} /></Field>}
          {o.mode === 'linear' && <Field label="Sumbu"><Select value={o.axis} onChange={(v) => setO({ ...o, axis: v as 'x' | 'z' })} options={[{ value: 'x', label: 'X' }, { value: 'z', label: 'Z' }]} /></Field>}
          {o.mode === 'grid' && <><Field label="Baris"><DragNumber value={o.countY} min={1} max={20} unit="" onChange={(v) => setO({ ...o, countY: v })} /></Field><Field label="Spacing baris"><DragNumber value={o.spacingY} min={-500} max={3000} onChange={(v) => setO({ ...o, spacingY: v })} /></Field></>}
          {o.mode === 'circular' && <Field label="Radius"><DragNumber value={o.radius} min={300} max={6000} onChange={(v) => setO({ ...o, radius: v })} /></Field>}
        </div>
        <div className="flex justify-end gap-2"><button className="btn btn-secondary" onClick={() => s.ui({ dialog: null })}>Batal</button><button className="btn btn-primary" onClick={() => { s.arrayItems(s.selectedIds, o); s.ui({ dialog: null }); toast('Array dibuat', 'success'); }}>Buat Array</button></div>
      </div>
    </Modal>
  );
}
