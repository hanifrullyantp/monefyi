import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignHorizontalJustifyCenter, Box, Check, ClipboardPaste, Copy, CopyPlus, DoorOpen, Download, Eye, FileCode2, FilePlus2, FlipHorizontal2, FolderOpen, Footprints, Glasses, Grid2X2, Hand, HelpCircle,
  Image as ImageIcon, Keyboard, Layers, LayoutGrid, Lightbulb, LightbulbOff, LogOut, Menu, Moon, MousePointer2, Move, Move3D, MoreVertical, Orbit, Package, PaintBucket, PencilRuler, Pipette, Redo2,
  RotateCw, Ruler, Save, Scaling, Settings, Settings2, Share2, Smartphone, Sun, Trash2, Undo2, UsersRound, Wand2, Wrench, X, Camera, Factory, Hammer, Tag, ZoomIn,
} from 'lucide-react';
import { canRedo, canUndo } from '../../projectdoc/session';
import { useStore, type ArchToolId } from '../../store';
import type { ToolId, TopSubMode, ViewMode } from '../../types';
import { fileActions } from '../editor/TopToolbar';
import { clearSession, getSession } from '../../lib/account';
import { ComponentLibrary } from '../editor/ComponentLibrary';
import { PropertiesPanel } from '../editor/PropertiesPanel';
import { LayersPanel } from '../editor/LayersPanel';
import { ArchInspectorPanel } from '../architecture/ArchInspectorPanel';
import { addUpperLevel, computeHouseAreas } from '../../architecture/geometry';
import { downloadFroyek3dFile } from '../../architecture/bridgeRuntime';
import { LIGHTING_PRESETS_LIST, getLightingPreset } from '../../three/lightingPresets';
import { launchVR } from '../xr/launch';
import { useXRCaps } from '../../xr/xr-manager';
import { DragNumber, Field, Toggle, toast } from '../ui';
import { APP_NAME } from '../../lib/constants';
import { getStudioAppName, isFroyekStudioMode } from '../../lib/froyekBrand';
import { timeAgo } from '../../lib/utils';
import { isMobileUxV2Enabled, setMobileUxV2Enabled } from '../../lib/mobile-ux-flag';
import { isSimpleShellActive } from '../../lib/simple-shell-flag';
import { MobileMenuBody, MobileMenuHeader } from './MobileMenu';

function openToggle() {
  const st = useStore.getState();
  if (st.selectedIds.length) { const all = st.selectedIds.every((id) => st.openIds.includes(id)); st.toggleOpenMode(); toast(all ? `Menutup ${st.selectedIds.length} kabinet terpilih` : `Membuka ${st.selectedIds.length} kabinet terpilih`, 'info'); }
  else { const will = !st.openIds.length; st.toggleOpenMode(); toast(will ? 'Membuka semua' : 'Menutup semua', 'info'); }
}

/** Topbar mobile: baris 1 tetap (tanpa scroll horizontal), baris 2 kontekstual dengan scroll internal snap. */
export function MobileTopbar() {
  const s = useStore();
  const [userMenu, setUserMenu] = useState(false);
  const [user, setUser] = useState(() => getSession()?.user ?? null);
  useEffect(() => {
    const sync = () => setUser(getSession()?.user ?? null);
    window.addEventListener('intero:session', sync);
    return () => window.removeEventListener('intero:session', sync);
  }, []);
  const froyekMode = isFroyekStudioMode();
  const initials = froyekMode ? 'F3' : (user?.name || 'P').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const readOnly = s.shareMode === 'view';
  const isArch = s.designDomain === 'architecture';
  const hasUndo = canUndo(s) || (isArch && s.archPast.length > 0);
  const hasRedo = canRedo(s) || (isArch && s.archFuture.length > 0);
  const pill = (icon: ReactNode, label: string, onClick: () => void, active = false) => <button key={label} className={`m-pill ${active ? 'active' : ''}`} style={{ minHeight: 36 }} onClick={onClick}>{icon}<span>{label}</span></button>;
  return (
    <div className="m-topbar-wrap">
      <header className="m-topbar">
        <button className="icon-btn" style={{ minWidth: 40, minHeight: 40 }} aria-label="Menu" onClick={() => s.ui({ mobileDrawer: 'left' })}><Menu size={20} /></button>
        <span className="m-logo"><Box size={15} /></span>
        <button className="m-name" onClick={() => { if (readOnly) return; const n = window.prompt('Nama proyek:', s.projectName); if (n?.trim()) s.setProjectName(n.trim()); }}>{s.projectName}{s.dirty ? ' •' : ''}</button>
        <button className="icon-btn" style={{ minWidth: 38, minHeight: 38 }} aria-label="Urungkan (Undo)" disabled={readOnly || !hasUndo} onClick={() => s.undo()}><Undo2 size={18} /></button>
        <button className="icon-btn" style={{ minWidth: 38, minHeight: 38 }} aria-label="Ulangi (Redo)" disabled={readOnly || !hasRedo} onClick={() => s.redo()}><Redo2 size={18} /></button>
        <button className="icon-btn" style={{ minWidth: 38, minHeight: 38 }} aria-label="Aksi" onClick={() => s.ui({ mobileDrawer: 'right' })}><MoreVertical size={20} /></button>
        <div className="relative">
          <button className="m-avatar" aria-label="Akun" onClick={() => setUserMenu(!userMenu)}>{initials}</button>
          {userMenu && (<>
            <div className="fixed inset-0 z-[790]" onClick={() => setUserMenu(false)} />
            <div className="menu" style={{ position: 'fixed', top: 54, right: 8, left: 'auto', zIndex: 800 }}>
              <div className="px-3 py-2"><div className="text-[13px] font-semibold">{froyekMode ? getStudioAppName() : (user?.name ?? `Pengguna ${APP_NAME}`)}</div><div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{froyekMode ? 'Studio Terintegrasi' : (user?.email ?? '-')}</div></div>
              {!froyekMode && (
                <>
                  <div className="menu-sep" />
                  <button className="menu-item danger" onClick={() => { setUserMenu(false); clearSession(); window.dispatchEvent(new Event('intero:logout')); }}><LogOut size={15} />Logout</button>
                </>
              )}
            </div>
          </>)}
        </div>
      </header>
      {s.designDomain === 'architecture' && s.houseScene && (
        <div className="m-row2" aria-label="Kontrol cepat rumah 3D">
          {s.houseScene.levels.map((lv) =>
            pill(<Layers size={13} />, `Lt ${lv.index + 1}`, () => s.ui({ activeLevel: lv.index }), s.activeLevel === lv.index),
          )}
          {s.houseScene.levels.length < 3 && pill(<Box size={13} />, '+Lantai', () => {
            s.updateHouseScene((prev) => addUpperLevel(prev));
            toast('Lantai atas ditambahkan', 'success');
          })}
          {pill(<Sun size={13} />, getLightingPreset(s.lightingPreset).label, () => {
            const idx = LIGHTING_PRESETS_LIST.findIndex((p) => p.id === s.lightingPreset);
            const next = LIGHTING_PRESETS_LIST[(idx + 1) % LIGHTING_PRESETS_LIST.length];
            s.setLightingPreset(next.id);
          }, s.lightingPreset !== 'siang')}
          {pill(<Wand2 size={13} />, 'Wizard', () => s.ui({ showHouseWizard: true }))}
          {pill(<PencilRuler size={13} />, 'Denah 2D', () => s.ui({ showBlueprint2D: true }))}
          {pill(<Box size={13} />, 'Modeler 3D', () => s.ui({ showKernelModeler: true }))}
          {pill(<Footprints size={13} />, 'Walkthrough', () => s.ui({ walkthroughMode: !s.walkthroughMode }), s.walkthroughMode)}
          {pill(<FileCode2 size={13} />, 'Impor JSON', () => s.ui({ showImportJson: true }))}
          {pill(<Eye size={13} />, `Atap: ${s.roofMode === 'solid' ? 'Penuh' : s.roofMode === 'xray' ? 'X-Ray' : 'Buka'}`, () => {
            const next = s.roofMode === 'solid' ? 'xray' : s.roofMode === 'xray' ? 'hidden' : 'solid';
            s.ui({ roofMode: next });
          }, s.roofMode !== 'solid')}
          {pill(<Ruler size={13} />, `${computeHouseAreas(s.houseScene).buildingAreaM2.toFixed(0)}m²`, () => s.ui({ mobileSheet: 'props' }))}
        </div>
      )}
      {s.designDomain !== 'architecture' && s.selectedIds.length > 0 && s.appMode === 'design' && !isSimpleShellActive(s.uiMode) && (
        <div className="m-row2">
          {pill(<DoorOpen size={14} />, s.openIds.length ? 'Tutup' : 'Open', openToggle, s.openIds.length > 0)}
          {pill(s.lightsOn ? <Lightbulb size={14} /> : <LightbulbOff size={14} />, 'Lampu', () => s.toggleLights(), s.lightsOn)}
          {pill(<Share2 size={14} />, 'Share', () => window.dispatchEvent(new Event('intero:openShare')))}
          {pill(<Settings2 size={14} />, 'Props', () => s.ui({ mobileSheet: 'props' }))}
          {pill(<Ruler size={14} />, 'Dimensi', () => { s.setDim({ showDimensions: true }); s.ui({ showDimPanel: true }); })}
          {pill(<Wrench size={14} />, s.uiMode === 'simple' ? 'Simple' : 'Advanced', () => s.setUiMode(s.uiMode === 'simple' ? 'advanced' : 'simple'))}
        </div>
      )}
    </div>
  );
}

function Drawer({ side, open, onClose, title, header, children }: { side: 'left' | 'right'; open: boolean; onClose: () => void; title: string; header?: ReactNode; children: ReactNode }) {
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open && asideRef.current && document.activeElement instanceof HTMLElement && asideRef.current.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }, [open]);
  return (<>
    <div className={`m-backdrop ${open ? 'open' : ''}`} onClick={onClose} />
    <aside ref={asideRef} className={`m-drawer ${side} ${open ? 'open' : ''}`} aria-hidden={!open}>
      {header ?? <div className="flex items-center gap-2 px-4 shrink-0" style={{ height: 56, borderBottom: '1px solid var(--border)' }}><span className="font-bold text-[15px] flex-1" style={{ fontFamily: 'var(--font-heading)' }}>{title}</span><button className="icon-btn" onClick={onClose} aria-label="Tutup"><X size={18} /></button></div>}
      <div className="flex-1 overflow-y-auto py-2">{children}</div>
    </aside>
  </>);
}
const Sec = ({ children }: { children: ReactNode }) => <div className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>{children}</div>;
function DItem({ icon, label, onClick, danger, disabled, right }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean; disabled?: boolean; right?: ReactNode }) {
  return <button className="m-ditem" style={{ color: danger ? 'var(--danger)' : undefined, opacity: disabled ? 0.4 : 1 }} disabled={disabled} onClick={onClick}>{icon}<span className="flex-1 text-left">{label}</span>{right}</button>;
}

function Drawers({ legacyActions = true }: { legacyActions?: boolean }) {
  const s = useStore(); const caps = useXRCaps();
  const readOnly = s.shareMode === 'view';
  const isArch = s.designDomain === 'architecture';
  const hasUndo = canUndo(s) || (isArch && s.archPast.length > 0);
  const hasRedo = canRedo(s) || (isArch && s.archFuture.length > 0);
  const close = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    s.ui({ mobileDrawer: null });
  };
  const go = (fn: () => void) => () => { close(); fn(); };
  return (<>
    {!legacyActions ? (
      <Drawer side="left" open={s.mobileDrawer === 'left'} onClose={close} title="" header={<MobileMenuHeader onClose={close} />}>
        <MobileMenuBody onClose={close} />
      </Drawer>
    ) : (
    <Drawer side="left" open={s.mobileDrawer === 'left'} onClose={close} title={getStudioAppName()}>
      <Sec>File</Sec>
      <DItem icon={<Wand2 size={17} />} label="Wizard Rumah 3D (3 Konsep)…" disabled={readOnly} onClick={go(() => s.ui({ showHouseWizard: true }))} />
      <DItem icon={<FileCode2 size={17} />} label="Impor JSON (AI / MCP)…" disabled={readOnly} onClick={go(() => s.ui({ showImportJson: true }))} />
      <DItem icon={<Download size={17} />} label="Pasang MCP & Skill (Claude / Gemini)…" onClick={go(() => s.ui({ showMcpInstall: true }))} />
      <DItem icon={<FilePlus2 size={17} />} label="Baru (Dapur Magic)" disabled={readOnly} onClick={go(() => fileActions.newProject())} />
      <DItem icon={<FolderOpen size={17} />} label="Buka proyek…" disabled={readOnly} onClick={go(() => fileActions.browse())} />
      <DItem icon={<Save size={17} />} label="Simpan di perangkat" disabled={readOnly} onClick={go(() => fileActions.save())} />
      {s.houseScene && <DItem icon={<Download size={17} />} label="Unduh .froyek3d.json" onClick={go(() => { if (s.houseScene) { downloadFroyek3dFile(s.houseScene); toast('File .froyek3d.json diunduh', 'success'); } })} />}
      {!isArch && <DItem icon={<Download size={17} />} label="Unduh file .intero" onClick={go(() => fileActions.download())} />}
      <DItem icon={<ImageIcon size={17} />} label="Export PNG Resolusi Tinggi (HD)" onClick={go(() => void fileActions.export('png_hd'))} />
      <DItem icon={<Download size={17} />} label="Export Model 3D (.glb)" onClick={go(() => void fileActions.export('glb'))} />
      <Sec>Edit</Sec>
      <DItem icon={<Undo2 size={17} />} label="Undo" disabled={readOnly || !hasUndo} onClick={() => s.undo()} />
      <DItem icon={<Redo2 size={17} />} label="Redo" disabled={readOnly || !hasRedo} onClick={() => s.redo()} />
      <DItem icon={<Settings size={17} />} label="Preferences" onClick={go(() => s.ui({ showPrefs: true }))} />
      <Sec>Lihat</Sec>
      <DItem icon={<Box size={17} />} label="Mode 3D (Perspective)" onClick={go(() => s.setViewMode('perspective'))} right={s.viewMode === 'perspective' ? <Check size={15} /> : undefined} />
      <DItem icon={<LayoutGrid size={17} />} label="Mode 2D (Top plan)" onClick={go(() => s.setViewMode('top'))} right={s.viewMode === 'top' ? <Check size={15} /> : undefined} />
      <DItem icon={<Layers size={17} />} label="Layers" onClick={go(() => s.ui({ mobileSheet: 'layers' }))} />
      <DItem icon={<Ruler size={17} />} label="Dimensi proyek" onClick={go(() => { s.setDim({ showDimensions: true }); s.ui({ showDimPanel: true }); })} />
      <Sec>Mode kerja</Sec>
      <DItem icon={<Hammer size={17} />} label="Mode Desain" onClick={go(() => s.setAppMode('design'))} right={s.appMode === 'design' ? <Check size={15} /> : undefined} />
      <DItem icon={<Factory size={17} />} label="Mode Produksi + HPP" onClick={go(() => s.setAppMode('production'))} right={s.appMode === 'production' ? <Check size={15} /> : undefined} />
      <Sec>AR / VR</Sec>
      <DItem icon={<Smartphone size={17} />} label="AR Preview" onClick={go(() => s.ui({ showAr: true }))} />
      <DItem icon={<Camera size={17} />} label="Foto Ruangan + Furnitur" onClick={go(() => s.ui({ showPhoto: true }))} />
      <DItem icon={<Glasses size={17} />} label="VR Mode" disabled={!caps.vr} onClick={go(() => void launchVR())} />
      <Sec>Alat & pengaturan</Sec>
      <DItem icon={<Wand2 size={17} />} label="Magic Layout Wizard" disabled={readOnly} onClick={go(() => s.ui({ showWizard: true }))} />
      <DItem icon={<Hammer size={17} />} label="Component Builder" disabled={readOnly} onClick={go(() => s.ui({ showBuilder: true }))} />
      <DItem icon={<UsersRound size={17} />} label="Kolaborasi tim" onClick={go(() => window.dispatchEvent(new Event('intero:openTeam')))} />
      <DItem icon={<Tag size={17} />} label="Daftar Harga" onClick={go(() => s.ui({ showPriceList: true }))} />
      <DItem icon={s.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />} label={s.theme === 'dark' ? 'Tema terang' : 'Tema gelap'} onClick={() => s.setTheme(s.theme === 'dark' ? 'light' : 'dark')} />
      <DItem icon={<Keyboard size={17} />} label="Shortcuts & bantuan" onClick={go(() => s.ui({ showShortcuts: true }))} />
      <DItem icon={<HelpCircle size={17} />} label="Tentang & tutorial" onClick={go(() => s.ui({ showAbout: true }))} />
      <DItem icon={<Smartphone size={17} />} label={isMobileUxV2Enabled() ? 'Kembali ke tampilan lama' : 'Coba tampilan mobile baru'} onClick={go(() => { setMobileUxV2Enabled(!isMobileUxV2Enabled()); window.location.reload(); })} />
    </Drawer>
    )}
    {legacyActions && <Drawer side="right" open={s.mobileDrawer === 'right'} onClose={close} title="Aksi cepat">
      <div className="px-4 py-2 text-[12px] flex items-center gap-1.5" style={{ color: s.dirty ? 'var(--text-tertiary)' : 'var(--pill-active-fg)' }}>{!s.dirty && <Check size={13} />}{s.dirty ? 'Menyimpan…' : s.lastSavedAt ? `Tersimpan ${timeAgo(s.lastSavedAt)}` : 'Belum tersimpan'}</div>
      <DItem icon={<Save size={17} />} label="Simpan ke akun & perangkat" disabled={readOnly} onClick={go(() => fileActions.save())} />
      <DItem icon={<Download size={17} />} label="Unduh file .intero" onClick={go(() => fileActions.download())} />
      <Sec>Export</Sec>
      <DItem icon={<ImageIcon size={17} />} label="Gambar PNG" onClick={go(() => fileActions.export('png'))} />
      <DItem icon={<Download size={17} />} label="OBJ" onClick={go(() => fileActions.export('obj'))} />
      <DItem icon={<Download size={17} />} label="SketchUp (OBJ)" onClick={go(() => fileActions.export('skp'))} />
      <DItem icon={<Factory size={17} />} label="HPP: PDF / Excel (Mode Produksi)" onClick={go(() => s.setAppMode('production'))} />
      <Sec>Share</Sec>
      <DItem icon={<Share2 size={17} />} label="Tautan lihat / edit" onClick={go(() => window.dispatchEvent(new Event('intero:openShare')))} />
      <DItem icon={<Smartphone size={17} />} label="QR untuk AR di HP" onClick={go(() => s.ui({ showAr: true }))} />
      <Sec>Proyek</Sec>
      <div className="px-4 pb-4 flex flex-col gap-3">
        <Field label="Nama proyek"><input className="input" value={s.projectName} disabled={readOnly} onChange={(e) => s.setProjectName(e.target.value)} /></Field>
        <Field label="Tinggi total kabinet"><DragNumber value={s.settings.globalCabinetHeight} min={1800} max={3200} step={10} disabled={readOnly} onDragStart={s.pushHistory} onChange={(v, c) => { if (c) s.setGlobalHeight(v); }} /></Field>
        <Toggle label="Lampu LED" checked={s.lightsOn} onChange={() => s.toggleLights()} />
        <Toggle label="Orang beranimasi" checked={s.showPeople} onChange={(v) => s.setShowPeople(v)} />
      </div>
    </Drawer>}
  </>);
}

export { Drawers as MobileDrawers };

const VIEWS: { id: ViewMode; label: string }[] = [{ id: 'perspective', label: 'Perspective' }, { id: 'top', label: 'Top (2D)' }, { id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }, { id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }, { id: 'iso', label: 'Isometric' }];
const SUBS: { id: TopSubMode; label: string }[] = [{ id: 'all', label: 'Semua' }, { id: 'base', label: 'Base Only' }, { id: 'wall', label: 'Wall Only' }, { id: 'split', label: 'Split Stacked' }];

const TOOL_TILES: { id: ToolId; icon: ReactNode; label: string; edit?: boolean }[] = [
  { id: 'select', icon: <MousePointer2 size={20} />, label: 'Select' }, { id: 'hand', icon: <Hand size={20} />, label: 'Hand' }, { id: 'orbit', icon: <Orbit size={20} />, label: 'Orbit' }, { id: 'zoom', icon: <ZoomIn size={20} />, label: 'Zoom' },
  { id: 'move', icon: <Move size={20} />, label: 'Move', edit: true }, { id: 'rotate', icon: <RotateCw size={20} />, label: 'Rotate', edit: true }, { id: 'scale', icon: <Scaling size={20} />, label: 'Scale', edit: true },
  { id: 'tape', icon: <Ruler size={20} />, label: 'Measure' }, { id: 'dimension', icon: <PencilRuler size={20} />, label: 'Dimension', edit: true }, { id: 'protractor', icon: <Move3D size={20} />, label: 'Protractor' },
  { id: 'paint', icon: <PaintBucket size={20} />, label: 'Paint', edit: true }, { id: 'eyedropper', icon: <Pipette size={20} />, label: 'Eyedropper', edit: true },
];

const ARCH_TOOLS: { id: ArchToolId; icon: ReactNode; label: string }[] = [
  { id: 'select', icon: <MousePointer2 size={20} />, label: 'Pilih' },
  { id: 'draw_wall', icon: <PencilRuler size={20} />, label: 'Dinding' },
  { id: 'draw_room', icon: <LayoutGrid size={20} />, label: 'Ruang' },
  { id: 'place_door', icon: <DoorOpen size={20} />, label: 'Pintu' },
  { id: 'place_window', icon: <Grid2X2 size={20} />, label: 'Jendela' },
  { id: 'move', icon: <Move size={20} />, label: 'Geser' },
  { id: 'tape', icon: <Ruler size={20} />, label: 'Ukur' },
  { id: 'paint', icon: <PaintBucket size={20} />, label: 'Material' },
];

function ToolsGrid() {
  const s = useStore(); const readOnly = s.shareMode === 'view'; const has = s.selectedIds.length > 0;
  const tile = (key: string, icon: ReactNode, label: string, onClick: () => void, active = false, disabled = false) => <button key={key} className={`m-tile ${active ? 'active' : ''}`} disabled={disabled} onClick={onClick}>{icon}<span>{label}</span></button>;
  if (s.designDomain === 'architecture') {
    return (
      <div className="p-3 flex flex-col gap-3 overflow-y-auto h-full">
        <div className="panel-title">Alat Arsitektur 3D</div>
        <div className="m-tools-grid">
          {ARCH_TOOLS.map((t) => tile(t.id, t.icon, t.label, () => { s.ui({ archTool: t.id, mobileSheet: null }); }, s.archTool === t.id, readOnly && t.id !== 'select' && t.id !== 'tape'))}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary flex-1" onClick={() => { s.ui({ showHouseWizard: true, mobileSheet: null }); }}><Wand2 size={14} /> Wizard Rumah</button>
          <button type="button" className="btn btn-secondary flex-1" onClick={() => { s.ui({ showBlueprint2D: true, mobileSheet: null }); }}><Ruler size={14} /> Denah 2D</button>
        </div>
      </div>
    );
  }
  const adv = (fn: () => void) => () => { if (s.uiMode === 'simple') { toast('Fitur ini tersedia di Mode Advanced.', 'info', { label: 'Beralih', onClick: () => s.setUiMode('advanced') }); return; } fn(); };
  return (
    <div className="p-3 flex flex-col gap-3 overflow-y-auto h-full">
      <div className="m-tools-grid">{TOOL_TILES.map((t) => tile(t.id, t.icon, t.label, () => { s.setTool(t.id); s.ui({ mobileSheet: null }); }, s.tool === t.id, readOnly && !!t.edit))}</div>
      <div className="panel-title">Edit</div>
      <div className="m-tools-grid">
        {tile('copy', <Copy size={20} />, 'Copy', () => { s.copy(); toast('Disalin', 'info'); }, false, readOnly || !has)}
        {tile('paste', <ClipboardPaste size={20} />, 'Paste', () => s.paste(), false, readOnly || !s.clipboard.length)}
        {tile('dup', <CopyPlus size={20} />, 'Duplicate', () => s.duplicateItems(s.selectedIds), false, readOnly || !has)}
        {tile('mirror', <FlipHorizontal2 size={20} />, 'Mirror', adv(() => { s.ui({ dialog: { kind: 'mirror' }, mobileSheet: null }); }), false, readOnly || !has)}
        {tile('array', <Grid2X2 size={20} />, 'Array', adv(() => { s.ui({ dialog: { kind: 'array' }, mobileSheet: null }); }), false, readOnly || !has)}
        {tile('align', <AlignHorizontalJustifyCenter size={20} />, 'Align', () => s.ui({ mobileSheet: 'props' }), false, readOnly || s.selectedIds.length < 2)}
        {tile('del', <Trash2 size={20} />, 'Delete', () => s.removeItems(s.selectedIds), false, readOnly || !has)}
      </div>
      <Toggle label="Sematkan tools ke layar (floating, bisa digeser)" hint="Tahan & geser pegangan untuk memindah · ketuk 2× untuk reset posisi" checked={s.pinTools} onChange={(v) => { s.ui({ pinTools: v, mobileSheet: v ? null : 'tools' }); }} />
    </div>
  );
}

function ViewSheet() {
  const s = useStore();
  const isArch = s.designDomain === 'architecture';
  const focusEmpty = isArch ? !s.selectedArchIds.length : !s.selectedIds.length;
  return (
    <div className="p-3 flex flex-col gap-3 overflow-y-auto h-full">
      <div className="panel-title">Mode Kamera &amp; Eksplorasi</div>
      <div className="m-tools-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
        {VIEWS.map((v) => (
          <button
            key={v.id}
            className={`m-tile ${s.viewMode === v.id && !s.walkthroughMode ? 'active' : ''}`}
            onClick={() => {
              if (s.walkthroughMode) s.ui({ walkthroughMode: false });
              s.setViewMode(v.id);
              if (v.id !== 'top') s.ui({ mobileSheet: null });
            }}
          >
            <Eye size={18} />
            <span>{v.label}</span>
          </button>
        ))}
        {isArch && (
          <button
            className={`m-tile ${s.walkthroughMode ? 'active' : ''}`}
            onClick={() => s.ui({ walkthroughMode: !s.walkthroughMode, mobileSheet: null })}
          >
            <Footprints size={18} />
            <span>Walkthrough</span>
          </button>
        )}
        {isArch && (
          <button
            className={`m-tile ${(s.houseScene?.openings ?? []).filter((o) => o.kind.startsWith('pintu')).every((o) => s.openArchIds.includes(o.id)) && (s.houseScene?.openings ?? []).some((o) => o.kind.startsWith('pintu')) ? 'active' : ''}`}
            data-testid="m-toggle-all-doors"
            onClick={() => s.toggleAllArchDoors()}
          >
            <DoorOpen size={18} />
            <span>Buka / Tutup Pintu</span>
          </button>
        )}
      </div>
      {isArch && (
        <>
          <div className="panel-title">Preset Pencahayaan</div>
          <div className="m-tools-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            {LIGHTING_PRESETS_LIST.map((p) => (
              <button
                key={p.id}
                className={`m-tile ${s.lightingPreset === p.id ? 'active' : ''}`}
                onClick={() => s.setLightingPreset(p.id)}
              >
                <Sun size={17} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {s.viewMode === 'top' && !isArch && (<><div className="panel-title">Sub-mode 2D</div><div className="m-tools-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>{SUBS.map((v) => <button key={v.id} className={`m-tile ${s.topSubMode === v.id ? 'active' : ''}`} onClick={() => { s.setTopSubMode(v.id); s.ui({ mobileSheet: null }); }}><LayoutGrid size={18} /><span>{v.label}</span></button>)}</div></>)}
      <div className="flex gap-2">
        <button className="btn btn-secondary flex-1" onClick={() => { if (s.walkthroughMode) s.ui({ walkthroughMode: false }); s.ui({ resetViewRequest: s.resetViewRequest + 1 }); }}>Reset kamera</button>
        <button className="btn btn-secondary flex-1" disabled={focusEmpty} onClick={() => s.ui({ focusRequest: s.focusRequest + 1 })}>Fokus terpilih</button>
      </div>
      <p className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>Gestur: 1 jari putar kamera, 2 jari cubit/geser, ketuk ruang untuk lihat ukuran &amp; ganti material.</p>
    </div>
  );
}

function Sheets() {
  const s = useStore(); const sheet = s.mobileSheet;
  const [snap, setSnap] = useState<30 | 60 | 95>(60);
  const startY = useRef(0);
  if (!sheet) return null;
  const close = () => s.ui({ mobileSheet: null, showLibrary: false });
  const onHandle = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', up);
      const dy = ev.clientY - startY.current;
      if (dy > 60) { if (snap === 30) close(); else setSnap(snap === 95 ? 60 : 30); } else if (dy < -60) setSnap(snap === 30 ? 60 : 95);
    };
    window.addEventListener('pointerup', up);
  };
  const title = s.designDomain === 'architecture'
    ? { parts: 'Komponen', props: 'Ruang & Fasad', layers: 'Layers', tools: 'Alat 3D', view: 'Tampilan & Cahaya' }[sheet]
    : { parts: 'Komponen', props: 'Properties', layers: 'Layers', tools: 'Tools', view: 'Tampilan' }[sheet];
  return (<>
    <div className="fixed inset-0 z-[390]" style={{ background: 'rgba(0,0,0,0.28)', backdropFilter: 'blur(2px)' }} onClick={close} />
    <div className="m-sheet" style={{ height: `${snap}vh` }}>
      <div onPointerDown={onHandle} style={{ touchAction: 'none' }}><div className="sheet-handle" /></div>
      <div className="px-4 pb-1 text-[12px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>{title}</div>
      <div className="flex-1 min-h-0 overflow-y-auto">{sheet === 'parts' ? <ComponentLibrary embedded /> : sheet === 'props' ? (s.designDomain === 'architecture' ? <ArchInspectorPanel /> : <PropertiesPanel embedded />) : sheet === 'layers' ? <LayersPanel embedded /> : sheet === 'tools' ? <ToolsGrid /> : <ViewSheet />}</div>
    </div>
  </>);
}

function Fab() {
  const s = useStore(); const [open, setOpen] = useState(false);
  const item = (icon: ReactNode, label: string, onClick: () => void, active = false) => <div className="m-fab-item" key={label}><span className="m-fab-label">{label}</span><button className={`m-fab-btn ${active ? 'active' : ''}`} onClick={() => { onClick(); setOpen(false); }} aria-label={label}>{icon}</button></div>;
  return (
    <div className="m-fab-wrap">
      {open && (<div className="m-fab-stack">
        {item(<Eye size={19} />, 'Mode tampilan', () => s.ui({ mobileSheet: 'view' }))}
        {item(<Ruler size={19} />, s.showDimensions ? 'Sembunyikan dimensi' : 'Tampilkan dimensi', () => { s.setDim({ showDimensions: !s.showDimensions }); s.ui({ showDimPanel: !s.showDimensions }); }, s.showDimensions)}
        {item(<Smartphone size={19} />, 'AR Preview', () => s.ui({ showAr: true }))}
        {item(s.theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />, s.theme === 'dark' ? 'Tema terang' : 'Tema gelap', () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark'))}
        {item(<Wrench size={19} />, s.uiMode === 'simple' ? 'Mode Simple → Advanced' : 'Mode Advanced → Simple', () => s.setUiMode(s.uiMode === 'simple' ? 'advanced' : 'simple'))}
      </div>)}
      <button className="m-fab" onClick={() => setOpen(!open)} aria-label="Aksi cepat">{open ? <X size={22} /> : <MoreVertical size={22} />}</button>
    </div>
  );
}

function useThreeFingerCycle() {
  useEffect(() => {
    let t0 = 0, active = false;
    const modes: ViewMode[] = ['perspective', 'top', 'front'];
    const ts = (e: TouchEvent) => { if (e.touches.length === 3) { t0 = performance.now(); active = true; } else if (e.touches.length > 3) active = false; };
    const te = (e: TouchEvent) => {
      if (active && e.touches.length === 0) {
        if (performance.now() - t0 < 350) { const st = useStore.getState(); const next = modes[(modes.indexOf(st.viewMode) + 1) % modes.length]; st.setViewMode(next); toast(`Tampilan: ${next}`, 'info'); }
        active = false;
      }
    };
    window.addEventListener('touchstart', ts, { passive: true }); window.addEventListener('touchend', te, { passive: true });
    return () => { window.removeEventListener('touchstart', ts); window.removeEventListener('touchend', te); };
  }, []);
}

export function MobileChrome() {
  const s = useStore();
  useThreeFingerCycle();
  const isArch = s.designDomain === 'architecture';
  const hasUndo = canUndo(s) || (isArch && s.archPast.length > 0);
  const hasRedo = canRedo(s) || (isArch && s.archFuture.length > 0);
  const shell = isSimpleShellActive(s.uiMode);
  if (isArch && s.houseScene) {
    const sheet = s.mobileSheet;
    return (<>
      <Sheets />
      <Fab />
      <nav className="m-bnav" aria-label="Navigasi Arsitek Rumah 3D">
        <button type="button" className={`m-tab ${sheet === 'props' ? 'active' : ''}`} onClick={() => s.ui({ mobileSheet: sheet === 'props' ? null : 'props' })}><Settings2 size={21} /><span>Ruang &amp; Fasad</span></button>
        <button type="button" className={`m-tab ${sheet === 'tools' ? 'active' : ''}`} onClick={() => s.ui({ mobileSheet: sheet === 'tools' ? null : 'tools' })}><Wrench size={21} /><span>Alat 3D</span></button>
        <button type="button" className="m-open" style={{ background: 'var(--brand-primary)' }} onClick={() => s.ui({ showHouseWizard: true })} aria-label="Wizard Rumah"><Wand2 size={25} /></button>
        <button type="button" className={`m-tab ${s.showAiChat ? 'active' : ''}`} onClick={() => s.ui({ showAiChat: !s.showAiChat })}><Box size={21} /><span>AI Arsitek</span></button>
        <button type="button" className={`m-tab ${sheet === 'view' ? 'active' : ''}`} onClick={() => s.ui({ mobileSheet: sheet === 'view' ? null : 'view' })}><Eye size={21} /><span>Tampilan</span></button>
      </nav>
      <Drawers />
    </>);
  }
  if (shell && s.appMode !== 'production') {
    return (
      <nav className="m-bnav" aria-label="Mode ringkas">
        <button type="button" className="m-tab" onClick={() => s.undo()} disabled={!hasUndo} aria-label="Undo"><Undo2 size={21} /><span>Undo</span></button>
        <button type="button" className="m-tab" onClick={() => s.redo()} disabled={!hasRedo} aria-label="Redo"><Redo2 size={21} /><span>Redo</span></button>
        <button type="button" className="m-tab" onClick={() => s.ui({ showAiChat: !s.showAiChat })} aria-label="AI Edit"><Wand2 size={21} /><span>AI</span></button>
        <button type="button" className="m-tab" onClick={() => s.setAppMode('production')} aria-label="Produksi"><Factory size={21} /><span>Produksi</span></button>
        <button type="button" className="m-tab" onClick={() => s.setUiMode('advanced')} aria-label="Mode Advanced"><Wrench size={21} /><span>Advanced</span></button>
      </nav>
    );
  }
  const sheet = s.mobileSheet;
  const tab = (id: 'parts' | 'tools' | 'layers' | 'props', icon: ReactNode, label: string) => (
    <button key={id} className={`m-tab ${sheet === id ? 'active' : ''}`} onClick={() => s.ui({ mobileSheet: sheet === id ? null : id, showLibrary: id === 'parts' && sheet !== id })}>{icon}<span>{label}</span></button>
  );
  const production = s.appMode === 'production';
  return (<>
    {!production && <Sheets />}
    {!production && <Fab />}
    {!production && (
      <nav className="m-bnav" data-tour="mobile-nav">
        {tab('parts', <Package size={21} />, 'Parts')}
        {tab('tools', <Wrench size={21} />, 'Tools')}
        <button data-tour="open-btn" className="m-open" style={{ background: s.openIds.length ? 'var(--brand-primary-active)' : 'var(--brand-primary)' }} onClick={openToggle} aria-label="Open/Close pintu kabinet"><DoorOpen size={27} /></button>
        {tab('layers', <Layers size={21} />, 'Layers')}
        {tab('props', <Settings2 size={21} />, 'Props')}
      </nav>
    )}
    <Drawers />
  </>);
}
