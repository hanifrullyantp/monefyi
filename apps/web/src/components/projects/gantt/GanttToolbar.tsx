import { useMemo, useState } from 'react';
import {
  Search, Filter, Minus, Plus, List, Settings2, SlidersHorizontal,
  Undo2, Redo2, Save, PanelRightClose, PanelRightOpen,
  Columns3, GanttChart, Calendar, LayoutList, Maximize2, Minimize2, Route, ChevronDown,
} from 'lucide-react';
import { useGanttStore } from '../../../store/ganttStore';
import type { GanttViewMode } from '../../../lib/gantt/types';
import { countActiveAdvancedFilters } from '../../../lib/gantt/utils';
import { computeCriticalPath } from '../../../lib/gantt/criticalPath';

type ProjectView = 'list' | 'kanban' | 'timeline' | 'calendar';

interface GanttToolbarProps {
  projectCount: number;
  projectView: ProjectView;
  onSetView: (v: ProjectView) => void;
  onScrollToToday: () => void;
  onSave: () => void;
  onRequestLeave?: () => Promise<boolean>;
}

const VIEW_MODES: { id: GanttViewMode; label: string }[] = [
  { id: 'day', label: 'Hari' },
  { id: 'week', label: 'Minggu' },
  { id: 'month', label: 'Bulan' },
];

const PAGE_VIEWS: { id: ProjectView; icon: typeof List; label: string }[] = [
  { id: 'list', icon: LayoutList, label: 'List' },
  { id: 'kanban', icon: Columns3, label: 'Kanban' },
  { id: 'timeline', icon: GanttChart, label: 'Gantt' },
  { id: 'calendar', icon: Calendar, label: 'Kalender' },
];

export default function GanttToolbar({
  projectCount,
  projectView,
  onSetView,
  onScrollToToday,
  onSave,
}: GanttToolbarProps) {
  const {
    tasks, dependencies,
    searchQuery, setSearchQuery, filterStatus, setFilterStatus,
    viewMode, setViewMode, zoomIn, zoomOut, zoomScale,
    detailOpen, toggleDetailOpen,
    undo, redo, undoStack, redoStack,
    isDirty, isSaving, advancedFilters, setShowAdvancedFilters,
    hasDraft, expandedView, toggleExpandedView,
    showCriticalPath, toggleCriticalPath,
  } = useGanttStore();

  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const advCount = countActiveAdvancedFilters(advancedFilters);
  const cpm = useMemo(() => computeCriticalPath(tasks, dependencies), [tasks, dependencies]);
  const mobileActiveCount =
    advCount + (filterStatus !== 'all' ? 1 : 0) + (showCriticalPath ? 1 : 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3">
      <div className="flex flex-col md:flex-row md:flex-wrap gap-2.5 items-stretch md:items-center">
        <div className="relative w-full sm:w-52 md:w-60 shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Cari nama, klien, atau kode..."
            aria-label="Cari nama proyek, klien, atau kode"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        {/* Mobile compact bar (<768px): keeps height small and prevents 5 stacked rows */}
        <div className="flex md:hidden items-center justify-between gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setMobileControlsOpen(v => !v)}
            aria-expanded={mobileControlsOpen}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
              mobileControlsOpen || mobileActiveCount > 0
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Filter & Opsi</span>
            {mobileActiveCount > 0 && (
              <span className="bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {mobileActiveCount}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${mobileControlsOpen ? 'rotate-180' : ''}`}
            />
          </button>

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onSave}
              disabled={!isDirty || isSaving}
              className={`flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-black transition-all ${
                isDirty
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Menyimpan...' : isDirty ? 'Simpan *' : 'Tersimpan'}</span>
            </button>

            <div className="flex bg-slate-100 p-0.5 rounded-xl">
              {PAGE_VIEWS.map(v => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSetView(v.id)}
                  title={v.label}
                  aria-label={v.label}
                  className={`p-1.5 rounded-lg ${
                    projectView === v.id ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <v.icon className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          className={`${
            mobileControlsOpen ? 'flex flex-wrap' : 'hidden md:flex md:flex-nowrap'
          } items-center gap-1.5 md:flex-1 md:min-w-0`}
        >
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            aria-label="Filter status proyek"
            className="px-2.5 h-9 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-slate-700 shrink-0"
          >
            <option value="all">Semua ({projectCount})</option>
            <option value="active">Aktif</option>
            <option value="planning">Planning</option>
            <option value="at_risk">Perhatian</option>
            <option value="completed">Selesai</option>
          </select>

          <div className="flex bg-slate-100 p-0.5 rounded-xl shrink-0">
            {VIEW_MODES.map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                  viewMode === v.id ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onScrollToToday}
            className="px-2.5 h-9 rounded-xl border border-slate-200 text-xs font-bold text-rose-600 hover:bg-rose-50 whitespace-nowrap shrink-0"
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={toggleCriticalPath}
            aria-pressed={showCriticalPath}
            title="Sorot Jalur Kritis (Critical Path Method)"
            className={`flex items-center gap-1 px-2.5 h-9 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              showCriticalPath
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Route className="w-3.5 h-3.5 shrink-0" />
            <span>CPM</span>
            {cpm.criticalTaskIds.size > 0 && (
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full ${
                  showCriticalPath ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {cpm.criticalTaskIds.size}
              </span>
            )}
          </button>

          {/* Opsi dikelompokkan (Filter Lanjut, Zoom, Panel Detail) agar tetap 1 baris */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOptionsOpen(v => !v)}
              aria-expanded={optionsOpen}
              className={`flex items-center gap-1 px-2.5 h-9 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
                advCount > 0 || !detailOpen
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Opsi</span>
              {advCount > 0 && (
                <span className="bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{advCount}</span>
              )}
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {optionsOpen && (
              <div className="absolute right-0 top-11 z-30 w-60 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Zoom Timeline</span>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1 py-0.5">
                    <button type="button" onClick={zoomOut} className="p-1 rounded hover:bg-white" aria-label="Zoom out">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-bold text-slate-700 min-w-[38px] text-center">
                      {Math.round(zoomScale * 100)}%
                    </span>
                    <button type="button" onClick={zoomIn} className="p-1 rounded hover:bg-white" aria-label="Zoom in">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOptionsOpen(false);
                    setShowAdvancedFilters(true);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <span className="flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-slate-500" />
                    Filter Lainnya
                  </span>
                  {advCount > 0 && (
                    <span className="bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{advCount}</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    toggleDetailOpen();
                    setOptionsOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <span className="flex items-center gap-1.5">
                    {detailOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
                    {detailOpen ? 'Sembunyikan Detail' : 'Tampilkan Detail'}
                  </span>
                  <Settings2 className="w-3.5 h-3.5 text-slate-400" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 ml-auto shrink-0">
            <button
              type="button"
              onClick={undo}
              disabled={!undoStack.length}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!redoStack.length}
              className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onSave}
              disabled={!isDirty || isSaving}
              className={`hidden md:flex items-center gap-1 px-3 h-9 rounded-xl text-xs font-black whitespace-nowrap transition-all ${
                isDirty
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              {isSaving ? 'Menyimpan...' : isDirty ? 'Simpan *' : 'Tersimpan'}
            </button>

            {hasDraft && (
              <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg whitespace-nowrap">Draft</span>
            )}

            <div className="hidden md:flex bg-slate-100 p-0.5 rounded-xl">
              {PAGE_VIEWS.map(v => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSetView(v.id)}
                  title={v.label}
                  aria-label={v.label}
                  className={`p-1.5 rounded-lg ${projectView === v.id ? 'bg-white text-emerald-600 shadow-xs' : 'text-slate-500'}`}
                >
                  <v.icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={toggleExpandedView}
              className={`p-2 rounded-xl border text-xs transition-colors ${
                expandedView
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={expandedView ? 'Keluar layar penuh (Esc)' : 'Layar penuh Gantt'}
              aria-label={expandedView ? 'Keluar layar penuh' : 'Layar penuh Gantt'}
            >
              {expandedView ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
