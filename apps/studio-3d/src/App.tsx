import { useEffect, useState } from 'react';
import { Landing } from './components/Landing';
import { AuthModal } from './components/AuthModal';
import { Editor } from './components/editor/Editor';
import { Viewer } from './components/viewer/Viewer';
import { ArHost } from './components/xr/ArHost';
import { ArFallbackModal, CameraArView } from './components/xr/ArFallback';
import { TooltipHost, ToastHost, toast } from './components/ui';
import { SpotlightHost } from './components/Spotlight';
import { useStore } from './store';
import { applyEstimatorWizard } from './engine/commit-layout';
import { extractShareId, fetchProjectShare, forgetShareUrl, projectFromLegacyHash, setOpenShare, wizardFromLegacyHash } from './lib/share-link';
import { clearActiveProject } from './lib/account';
import { getStudioDocumentTitle, isFroyekStudioMode } from './lib/froyekBrand';
import { SuperAdmin } from './components/SuperAdmin';
import { parseFroyekLaunchParams, useFroyekBridgeRuntime } from './architecture/bridgeRuntime';
import { consumeHandoffFromHash, type HandoffDesign, type HandoffSession } from './architecture/managerBridge';
import { compileFroyekDesignV3 } from './design/froyekDesignV3';
import { collectSiteRegulationWarnings } from './mcp/designValidator';
import { clearAutoImportHashEverywhere, decodeAutoImportHash, isAutoImportLocation } from './lib/autoImport';
import { parseStudioDocument } from './lib/persistence';
import { fileActions } from './components/editor/file-actions';

function shouldShowOpeningShare(loc: Location): boolean {
  const launch = parseFroyekLaunchParams(
    loc.search,
    loc.hash,
    typeof document !== 'undefined' ? document.referrer : '',
    loc.origin,
  );
  if (launch.shouldEnterEditorImmediately) return false;
  if (loc.hash.startsWith('#s=') && loc.hash.includes('.')) return true;
  return Boolean(extractShareId(loc));
}

export default function App() {
  const [view, setView] = useState<'landing' | 'editor' | 'viewer'>(() => {
    const launch = parseFroyekLaunchParams(
      window.location.search,
      window.location.hash,
      typeof document !== 'undefined' ? document.referrer : '',
      window.location.origin,
    );
    if (launch.shouldEnterEditorImmediately) {
      if ((launch.bridge || launch.syncFroyek || launch.archScene) && useStore.getState().designDomain !== 'architecture') {
        useStore.getState().setDesignDomain('architecture');
      }
      return 'editor';
    }
    return 'landing';
  });
  const [authOpen, setAuthOpen] = useState(false);
  const theme = useStore((s) => s.theme);
  const [openingShare, setOpeningShare] = useState(() => shouldShowOpeningShare(window.location));
  const [handoff, setHandoff] = useState<HandoffSession | null>(null);

  const applyHandoffDesign = (design: HandoffDesign) => {
    const st = useStore.getState();
    st.ui({ showStartupModal: false });
    if (design.kind === 'house_scene') st.loadHouseScene(design.value, { pushHistory: false, resetCamera: true });
    else if (design.kind === 'froyek_design_v3') { st.setDesignDomain('interior'); st.loadProject(compileFroyekDesignV3(design.value)); }
    else { st.setDesignDomain('interior'); st.loadProject(design.value); }
    setView('editor');
  };

  useFroyekBridgeRuntime({
    onEnterEditor: () => { useStore.getState().ui({ showStartupModal: false }); setView('editor'); },
    managerSession: handoff,
    onManagerDesign: (design) => applyHandoffDesign({ kind: 'froyek_design_v3', value: design }),
  });

  useEffect(() => {
    void consumeHandoffFromHash().then((session) => {
      if (!session) return;
      useStore.getState().ui({ showStartupModal: false });
      setHandoff(session);
      if (session.design) applyHandoffDesign(session.design);
      else setView('editor');
    });
  }, []);

  useEffect(() => {
    document.title = getStudioDocumentTitle();
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0F1419' : '#F3F4F6');
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    const applyAutoImport = async (raw: unknown, opts?: { clearHash?: boolean; sourceLabel?: string }) => {
      const opened = parseStudioDocument(raw, 'auto-import.json');
      if (!opened) throw new Error('Payload auto-import bukan dokumen Froyek 3D yang valid');
      clearActiveProject();
      setOpenShare(null);
      useStore.getState().ui({ showStartupModal: false });
      useStore.getState().setImportedSessionLock(true);
      await fileActions.applyOpenedDocument(opened, { pushHistory: false });
      useStore.getState().setImportedSessionLock(true);
      if (opts?.clearHash) clearAutoImportHashEverywhere();
      if (cancelled) return;
      setView('editor');
      const st = useStore.getState();
      st.ui({ resetViewRequest: st.resetViewRequest + 1 });
      toast(opts?.sourceLabel ?? 'Model diimpor otomatis ke Studio 3D', 'success');
    };
    if (isAutoImportLocation(window.location.search, window.location.hash)) {
      const payload = decodeAutoImportHash(window.location.hash);
      if (payload) {
        void applyAutoImport(payload.json, { clearHash: true }).catch((e) => {
          if (!cancelled) toast((e as Error).message || 'Auto-import gagal', 'error');
        });
      }
    }
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object' || data.type !== 'FROYEK_3D_AUTO_IMPORT') return;
      const payload = data.project ?? data.ideal ?? data.payload;
      if (payload === undefined) return;
      void applyAutoImport(payload, { sourceLabel: 'Model diterima dari Canvas AI' }).catch((e) => {
        toast((e as Error).message || 'Auto-import dari Canvas AI gagal', 'error');
      });
    };
    window.addEventListener('message', onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    let cancel = false;
    const fail = (message: string) => { if (!cancel) toast(message, 'error'); };
    const apply = (mode: 'view' | 'edit', projectName: string) => {
      if (cancel) return;
      setView(mode === 'view' ? 'viewer' : 'editor');
      toast(
        mode === 'view'
          ? `Membuka "${projectName}" dalam mode lihat saja`
          : `Membuka "${projectName}"`,
        'success',
      );
    };
    (async () => {
      const launch = parseFroyekLaunchParams(
        window.location.search,
        window.location.hash,
        typeof document !== 'undefined' ? document.referrer : '',
        window.location.origin,
      );
      if (launch.embed) {
        useStore.getState().ui({ embedMode: true });
      }
      if (launch.importJson || window.location.pathname.replace(/\/+$/, '').endsWith('/impor-json')) {
        clearActiveProject();
        setOpenShare(null);
        useStore.getState().setDesignDomain('architecture');
        useStore.getState().ui({ showImportJson: true });
        setView('editor');
        return;
      }
      if (launch.archScene) {
        clearActiveProject();
        setOpenShare(null);
        const qsMode = new URLSearchParams(window.location.search).get('mode');
        if (qsMode === 'view') useStore.getState().ui({ shareMode: 'view' });
        useStore.getState().loadHouseScene(launch.archScene, { pushHistory: false, resetCamera: true });
        setView('editor');
        toast(`Froyek 3D Studio: "${launch.archScene.meta.projectName}" dimuat`, 'success');
        const siteWarnings = collectSiteRegulationWarnings(launch.archScene.site);
        if (siteWarnings.length > 0) {
          toast(`Peringatan aturan lahan: ${siteWarnings.map((w) => w.message).join(' · ')}`, 'warning');
        }
        return;
      }
      if (launch.shouldEnterEditorImmediately) {
        clearActiveProject();
        setOpenShare(null);
        const qsMode = new URLSearchParams(window.location.search).get('mode');
        if (qsMode === 'view') useStore.getState().ui({ shareMode: 'view' });
        useStore.getState().setDesignDomain('architecture');
        setView('editor');
        return;
      }
      if (window.location.hash === '#viewer') { useStore.getState().ui({ shareMode: 'view' }); setView('viewer'); return; }
      {
        const id = extractShareId(window.location);
        if (id) {
          try {
            const opened = await fetchProjectShare(id);
            clearActiveProject();
            setOpenShare({ id, docId: opened.docId, cloudId: opened.cloudId, mode: opened.mode });
            const st = useStore.getState();
            st.loadProject(opened.project);
            st.ui({ shareMode: opened.mode, resetViewRequest: st.resetViewRequest + 1 });
            apply(opened.mode, opened.project.projectName);
          } catch (e) { fail((e as Error).message || 'Tautan berbagi tidak dapat dibuka'); }
          return;
        }
      }
      if (!window.location.hash.startsWith('#s=')) return;
      try {
        const wizard = wizardFromLegacyHash(window.location.hash);
        if (wizard) {
          clearActiveProject();
          setOpenShare(null);
          applyEstimatorWizard(wizard);
          apply('edit', wizard.projectName);
          return;
        }
        const legacy = projectFromLegacyHash(window.location.hash);
        if (!legacy) return;
        clearActiveProject();
        setOpenShare(null);
        const st = useStore.getState();
        st.loadProject(legacy.project);
        st.ui({ shareMode: legacy.mode, resetViewRequest: st.resetViewRequest + 1 });
        apply(legacy.mode, legacy.project.projectName);
      } catch (e) { fail((e as Error).message || 'Tautan berbagi tidak valid atau rusak'); }
    })().finally(() => { if (!cancel) setOpeningShare(false); });
    return () => { cancel = true; };
  }, []);

  useEffect(() => {
    const start = () => {
      useStore.getState().ui({ showStartupModal: true, showLibrary: false, showLayers: false, showProps: false, archInspectorCollapsed: true, mobileSheet: null, mobileDrawer: null });
      setView('editor');
    };
    const openAuth = () => {
      if (isFroyekStudioMode()) {
        start();
        return;
      }
      setAuthOpen(true);
    };
    const logout = () => { forgetShareUrl(); useStore.getState().ui({ shareMode: null }); setView('landing'); };
    window.addEventListener('intero:logout', logout);
    window.addEventListener('intero:startEditor', start);
    window.addEventListener('intero:openAuth', openAuth);
    return () => {
      window.removeEventListener('intero:startEditor', start);
      window.removeEventListener('intero:openAuth', openAuth);
      window.removeEventListener('intero:logout', logout);
    };
  }, []);

  const backToLanding = () => {
    useStore.getState().ui({ showStartupModal: false });
    if (useStore.getState().shareMode) {
      forgetShareUrl();
      useStore.getState().ui({ shareMode: null });
    }
    setView('landing');
  };

  if (!isFroyekStudioMode() && window.location.pathname.replace(/\/+$/, '').endsWith('/admin')) return <SuperAdmin />;

  return (
    <div className="h-full w-full" style={{ fontFamily: 'var(--font-body)', minHeight: '100dvh' }}>
      {openingShare ? (
        <div className="h-full w-full flex items-center justify-center text-[14px]" style={{ background: 'var(--bg-main)', color: 'var(--text-secondary)' }}>Membuka tautan…</div>
      ) : view === 'landing' ? <Landing /> : view === 'viewer' ? <Viewer onBack={backToLanding} /> : <Editor onBackToLanding={backToLanding} />}
      <ArHost />
      {view === 'editor' && <ArFallbackModal reason="Perangkat atau browser ini belum mendukung konfigurasi AR yang dibutuhkan (hit-test / dom-overlay). Silakan pilih salah satu opsi di bawah." onRetry={() => { useStore.getState().ui({ showArFallback: false, showAr: true }); }} />}
      {view === 'editor' && <CameraArView />}
      {authOpen && !isFroyekStudioMode() && <AuthModal onClose={() => setAuthOpen(false)} />}
      <ToastHost />
      <TooltipHost />
      <SpotlightHost />
      <div id="white-flash" className="fixed inset-0 pointer-events-none" style={{ background: '#FFFFFF', opacity: 0, zIndex: 2000 }} />
    </div>
  );
}
