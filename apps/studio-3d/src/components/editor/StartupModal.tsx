import { useEffect, useRef, useState } from 'react';
import { Armchair, ArrowRight, ChefHat, Clock3, Home, MessageSquareText, X } from 'lucide-react';
import { useStore } from '../../store';
import { listHouseScenes, listLocalProjects, loadDraft, loadHouseSceneDraft, loadProjectDocDraft, type HouseSceneRecord, type LocalProjectRecord } from '../../lib/persistence';
import { clearActiveProject, cloudIdForLocal } from '../../lib/account';
import { isProjectDocV1Enabled } from '../../projectdoc/flag';
import { toProjectData } from '../../projectdoc/adapter';
import { timeAgo } from '../../lib/utils';
import { Modal } from '../ui';
import { applyOpenedProject, fileActions, preserveActiveProject } from './file-actions';
import { forgetShareUrl, setOpenShare } from '../../lib/share-link';

type RecentProject =
  | { kind: 'house'; savedAt: number; name: string; record: HouseSceneRecord }
  | { kind: 'interior'; savedAt: number; name: string; record: LocalProjectRecord; bundle?: NonNullable<Awaited<ReturnType<typeof loadProjectDocDraft>>> };

export function StartupModal() {
  const s = useStore();
  const [prompt, setPrompt] = useState('');
  const [recent, setRecent] = useState<RecentProject[] | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const projectDocEnabled = isProjectDocV1Enabled();
    void Promise.all([listHouseScenes(), listLocalProjects(), loadHouseSceneDraft('draft'), loadDraft(), projectDocEnabled ? loadProjectDocDraft() : Promise.resolve(null)]).then(([houses, projects, houseDraft, legacyDraft, bundle]) => {
      if (!active) return;
      if (houseDraft && !houses.some(({ scene, savedAt }) => scene.meta.projectId === houseDraft.scene.meta.projectId && savedAt >= houseDraft.savedAt)) {
        houses.push(houseDraft);
      }
      const entries: RecentProject[] = [
        ...houses.map((record) => ({ kind: 'house' as const, savedAt: record.savedAt, name: record.name, record })),
        ...projects.map((record) => ({ kind: 'interior' as const, savedAt: record.savedAt, name: record.name, record })),
      ];
      const docData = bundle ? toProjectData(bundle.doc) : undefined;
      const draft = bundle && docData && (!legacyDraft || bundle.savedAt >= legacyDraft.savedAt)
        ? { data: docData, savedAt: bundle.savedAt, bundle }
        : legacyDraft ? { ...legacyDraft, bundle: undefined } : undefined;
      if (draft && (draft.data.cabinets.length || draft.data.walls.length || draft.data.kernelScene) && !projects.some((project) => project.id === 'draft' || project.data.createdAt === draft.data.createdAt && project.savedAt >= draft.savedAt)) {
        const name = draft.data.projectName;
        entries.push({ kind: 'interior', name, savedAt: draft.savedAt, bundle: draft.bundle, record: { id: 'draft', name, data: draft.data, savedAt: draft.savedAt } });
      }
      setRecent(entries.sort((a, b) => b.savedAt - a.savedAt));
    }).catch(() => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, []);

  const close = () => { if (!pending.current) s.ui({ showStartupModal: false }); };
  const transition = async (action: () => Promise<void> | void) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try { await action(); }
    finally { pending.current = false; setBusy(false); }
  };
  const start = (tool: 'house' | 'kitchen' | 'furniture') => void transition(() => {
    const names = { house: 'Rumah Baru', kitchen: 'Kitchen Set Baru', furniture: 'Kabinet / Furnitur Baru' };
    return fileActions.newProject(names[tool], { tool, prompt: prompt.trim() });
  });
  const runPrompt = () => {
    if (!prompt.trim()) return;
    if (/\b(rumah|denah|kavling|lahan)\b/i.test(prompt)) start('house');
    else if (/\b(dapur|kitchen)\b/i.test(prompt)) start('kitchen');
    else if (/\b(furnitur\w*|perabot|kabinet|lemari|meja|rak|sofa)\b/i.test(prompt)) start('furniture');
    else start('kitchen');
  };
  const openRecent = (entry: RecentProject) => void transition(async () => {
    const active = useStore.getState();
    const sameProject = entry.kind === 'house'
      ? active.houseScene?.meta.projectId === entry.record.scene.meta.projectId
      : active.designDomain === 'interior' && active.createdAt === entry.record.data.createdAt;
    if (sameProject && active.dirty) {
      s.ui({ showStartupModal: false });
      return;
    }
    if (!sameProject && !await preserveActiveProject()) return;
    forgetShareUrl();
    setOpenShare(null);
    if (entry.kind === 'house') {
      clearActiveProject();
      s.newProject(entry.name);
      s.loadHouseScene(entry.record.scene, { resetCamera: true });
      s.markSaved();
    } else {
      const id = entry.record.id === 'draft' ? null : entry.record.id;
      applyOpenedProject(entry.record.data, { cloudId: id ? cloudIdForLocal(id) : null, localId: id });
      if (entry.bundle) useStore.setState({ projectDoc: entry.bundle.doc, docPast: entry.bundle.past, docFuture: entry.bundle.future, docPending: false });
    }
    s.ui({ showStartupModal: false, startupPrompt: '', shareMode: null, appMode: 'design', viewMode: 'perspective', walkthroughMode: false });
  });
  const startHouse = () => start('house');
  const startKitchen = () => start('kitchen');
  const startFurniture = () => start('furniture');

  return (
    <Modal onClose={close} width={760}>
      <fieldset disabled={busy} className="min-w-0 p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[var(--brand-primary)]"><MessageSquareText size={18} /><span className="text-[11px] font-bold uppercase tracking-[0.16em]">Froyek Studio</span></div>
            <h2 className="mt-1 text-[22px] font-bold">Mulai desain dengan AI</h2>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>Masukkan kebutuhan awal atau pilih titik mulai. Proyek lama tidak dibuka otomatis.</p>
          </div>
          <button type="button" className="icon-btn" aria-label="Tutup" onClick={close}><X size={16} /></button>
        </div>

        <div className="flex gap-2">
          <input className="input min-w-0 flex-1" aria-label="Kebutuhan desain awal" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) runPrompt(); }} placeholder="Contoh: rumah 2 lantai di kavling 8 × 15 m" />
          <button type="button" className="btn btn-primary" onClick={runPrompt} disabled={!prompt.trim()}>Mulai <ArrowRight size={15} /></button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button type="button" className="text-left rounded-xl p-3" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }} onClick={startHouse}><Home size={20} className="mb-2" /><div className="font-semibold text-[13px]">Rumah Baru</div><div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>House Wizard dan parameter kavling</div></button>
          <button type="button" className="text-left rounded-xl p-3" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }} onClick={startKitchen}><ChefHat size={20} className="mb-2" /><div className="font-semibold text-[13px]">Kitchen Set Baru</div><div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Kitchen generator dan ukuran awal</div></button>
          <button type="button" className="text-left rounded-xl p-3" style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }} onClick={startFurniture}><Armchair size={20} className="mb-2" /><div className="font-semibold text-[13px]">Kabinet / Furnitur Baru</div><div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Alat furniture dan library komponen</div></button>
        </div>

        <div>
          <div className="flex items-center gap-2 mb-2 text-[12px] font-semibold"><Clock3 size={14} />Riwayat terbaru</div>
          {!recent?.length ? <div className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>{historyError ? 'Riwayat proyek tidak dapat dimuat.' : recent ? 'Belum ada proyek tersimpan di perangkat ini.' : 'Memuat riwayat proyek…'}</div> : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
              {recent.map((entry) => (
                <button type="button" key={`${entry.kind}-${entry.record.id}`} className="flex items-center gap-2 text-left rounded-lg px-3 py-2" style={{ border: '1px solid var(--border)' }} onClick={() => openRecent(entry)}>
                  {entry.kind === 'house' ? <Home size={16} /> : <ChefHat size={16} />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-semibold truncate">{entry.name}</span>
                    <span className="block text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{entry.kind === 'house' ? 'Rumah 3D' : 'Interior / kabinet'} · {timeAgo(entry.savedAt)}</span>
                  </span>
                  <span className="text-[11px]">Lanjutkan</span><ArrowRight size={14} />
                </button>
              ))}
            </div>
          )}
        </div>
      </fieldset>
    </Modal>
  );
}
