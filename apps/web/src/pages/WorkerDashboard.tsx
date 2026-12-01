import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  MapPin, Clock, CheckCircle, Circle, Wallet, TrendingUp,
  Calendar, RefreshCw, Loader2, LogOut, ClipboardList, AlertTriangle, Check, Camera,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { supabase } from '../lib/supabase';
import { isDemoOrInvalidUuid } from '../lib/demo/demoMode';
import { PRIORITY_BADGE_COLOR } from '../lib/gantt/constants';
import { formatDateId } from '../utils/projectUi';
import { loadWorkItemsForOrg, updateWorkItem } from '../services/workItemService';
import type { WorkItem } from '../services/workItemService';
import {
  recordAttendance,
  getUserTodayStatus,
  getUserAttendance,
  formatAttendanceTime,
  formatCurrency,
  resolveAttendanceLocation,
  getPartialDays,
  getMonthlySummary,
  type AttendanceRecord,
} from '../services/attendanceService';
import { loadOrgDetails } from '../services/orgService';
import { parseAttendanceSettings, type AttendanceSettings } from '../utils/attendanceSettings';
import { useAttendanceAutomation } from '../hooks/useAttendanceAutomation';
import {
  getUserPayrollForMonth,
  listBonRequests,
  createBonRequest,
} from '../services/payrollService';
import type { PayrollEntry, BonRequest } from '../services/payrollService';
import WorkerWorkTimer from '../components/worker/WorkerWorkTimer';
import TeamTodoBoard from '../components/team/TeamTodoBoard';
import { listMembers } from '../services/memberService';
import type { OrgMember } from '../types/onboarding';
import { validateWorkerProgressUpdate } from '../lib/workerProgressGuard';
import { selectInitialWorkerProjectId } from '@domain/uxLightening';

export const MIN_BON_AMOUNT = 1000;

export function parseAndValidateBonAmount(
  rawInput: string,
): { ok: true; amount: number } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Masukkan nominal bon minimal Rp1.000' };
  }
  if (trimmed.includes('-')) {
    return { ok: false, error: 'Nominal bon tidak boleh negatif' };
  }
  const withoutCurrency = trimmed.replace(/^(?:rp|idr)\s*/i, '');
  if (!/^\d[\d.,\s]*$/.test(withoutCurrency)) {
    return { ok: false, error: 'Masukkan nominal bon berupa angka yang valid' };
  }
  const normalizedDigits = withoutCurrency.replace(/[.,\s]/g, '');
  const amount = Number(normalizedDigits);
  if (!Number.isFinite(amount) || amount < MIN_BON_AMOUNT) {
    return { ok: false, error: 'Nominal bon minimal Rp1.000' };
  }
  return { ok: true, amount };
}

const DEMO_WORKER_MEMBERS: OrgMember[] = [
  {
    id: 'demo-m-1',
    org_id: 'demo',
    user_id: 'demo-u-1',
    role: 'owner',
    status: 'active',
    profile: { name: 'Budi Santoso' },
  },
  {
    id: 'demo-m-2',
    org_id: 'demo',
    user_id: 'demo-u-2',
    role: 'manager',
    status: 'active',
    profile: { name: 'Sari Dewi' },
  },
  {
    id: 'demo-m-3',
    org_id: 'demo',
    user_id: 'demo-u-3',
    role: 'worker',
    status: 'active',
    profile: { name: 'Ahmad Rizky' },
  },
];

function buildDemoWorkItems(projects: Array<{ id: string; name: string }>): WorkItem[] {
  const primaryProjectId = projects[0]?.id || 'demo-proj-1';
  const secondaryProjectId = projects[1]?.id || primaryProjectId;
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const threeDaysLater = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  return [
    {
      id: 'demo-wi-1',
      project_id: primaryProjectId,
      name: 'Pekerjaan Pondasi & Sloof',
      planned_start: today,
      planned_end: threeDaysLater,
      progress_pct: 45,
      status: 'in_progress',
      priority: 'high',
      assigned_member_id: 'demo-m-3',
      sort_order: 1,
    },
    {
      id: 'demo-wi-2',
      project_id: primaryProjectId,
      name: 'Pengecoran Kolom Utama',
      planned_start: yesterday,
      planned_end: yesterday,
      progress_pct: 50,
      status: 'in_progress',
      priority: 'critical',
      assigned_member_id: 'demo-m-3',
      sort_order: 2,
    },
    {
      id: 'demo-wi-3',
      project_id: secondaryProjectId,
      name: 'Pemasangan Dinding Bata',
      planned_start: today,
      planned_end: nextWeek,
      progress_pct: 20,
      status: 'in_progress',
      priority: 'medium',
      assigned_member_id: 'demo-m-2',
      sort_order: 3,
    },
  ];
}

export default function WorkerDashboard() {
  const navigate = useNavigate();
  const {
    user,
    tenant,
    projects,
    todos,
    isDemoMode,
    activeTab,
    setActiveTab,
    setCommandModalOpen,
    setSelectedProjectId,
    setCommandPrefill,
    logout,
  } = useAppStore();
  const isDemo = isDemoMode || tenant?.id === 'demo';
  const showToast = useUiStore(s => s.showToast);
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof getUserTodayStatus>>>({
    checkedIn: false,
    checkInTime: undefined,
    checkOutTime: undefined,
    checkInAtIso: undefined,
    checkOutAtIso: undefined,
  });
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [payroll, setPayroll] = useState<PayrollEntry | null>(null);
  const [bonRequests, setBonRequests] = useState<BonRequest[]>([]);
  const [bonAmount, setBonAmount] = useState('');
  const [bonReason, setBonReason] = useState('');
  const [bonError, setBonError] = useState<string | null>(null);
  const [bonSubmitting, setBonSubmitting] = useState(false);
  const [cancelingBonId, setCancelingBonId] = useState<string | null>(null);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [attendanceSettings, setAttendanceSettings] = useState<AttendanceSettings | null>(null);
  const [partialDays, setPartialDays] = useState<ReturnType<typeof getPartialDays>>([]);
  const [monthDaysPresent, setMonthDaysPresent] = useState(0);
  const [chosenProjectId, setChosenProjectId] = useState<string>('');
  const [proofModalWorkItemId, setProofModalWorkItemId] = useState<string | null>(null);
  const [proofPhotoUrl, setProofPhotoUrl] = useState('');
  const [proofPhotoHash, setProofPhotoHash] = useState('');
  const [proofPhotoFileName, setProofPhotoFileName] = useState('');
  const [proofError, setProofError] = useState<string | null>(null);

  const workerTab = (['home', 'attendance', 'payroll', 'todos'] as const).includes(
    activeTab as 'home' | 'attendance' | 'payroll' | 'todos',
  )
    ? (activeTab as 'home' | 'attendance' | 'payroll' | 'todos')
    : 'home';

  const dateStr = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  const refreshStatus = useCallback(async () => {
    if (!user?.id || !tenant?.id || isDemo || tenant.id === 'demo') return;
    const timeZone = tenant.timezone || 'Asia/Jakarta';
    setAttendanceLoading(true);
    try {
      const [todayStatusRes, recordsRes, payRes, bonsRes, orgDetailsRes] =
        await Promise.allSettled([
          getUserTodayStatus(user.id, tenant.id, timeZone),
          getUserAttendance(user.id, tenant.id, 31),
          getUserPayrollForMonth(tenant.id, user.id),
          listBonRequests(tenant.id),
          loadOrgDetails(tenant.id),
        ]);

      const orgDetails = orgDetailsRes.status === 'fulfilled' ? orgDetailsRes.value : null;
      const attSettings = parseAttendanceSettings(orgDetails?.settings as Record<string, unknown>);
      setAttendanceSettings(attSettings);

      if (todayStatusRes.status === 'fulfilled') {
        setStatus(todayStatusRes.value);
      }

      if (recordsRes.status === 'fulfilled') {
        const records = recordsRes.value;
        setHistory(records);
        setPartialDays(getPartialDays(records, attSettings.hours_per_day, new Date(), timeZone));
      }

      try {
        const summary = await getMonthlySummary(user.id, tenant.id, attSettings.hours_per_day, timeZone);
        setMonthDaysPresent(summary.daysPresent);
      } catch (summaryErr) {
        console.warn('Gagal memuat ringkasan absensi bulanan:', summaryErr);
      }

      if (payRes.status === 'fulfilled') {
        setPayroll(payRes.value);
      }
      if (bonsRes.status === 'fulfilled') {
        setBonRequests(bonsRes.value.filter(b => b.user_id === user.id));
      }

      if (todayStatusRes.status === 'rejected' && recordsRes.status === 'rejected') {
        const reason = todayStatusRes.reason ?? recordsRes.reason;
        showToast(reason instanceof Error ? reason.message : 'Gagal memuat absensi', 'error');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat absensi', 'error');
    } finally {
      setAttendanceLoading(false);
    }
  }, [user?.id, tenant?.id, tenant?.timezone, isDemo, showToast]);

  const loadTasks = useCallback(async () => {
    if (!tenant?.id) return;
    if (isDemo || tenant.id === 'demo') {
      setWorkItems(prev => (prev.length > 0 ? prev : buildDemoWorkItems(projects)));
      return;
    }
    setLoading(true);
    try {
      const items = await loadWorkItemsForOrg(tenant.id);
      setWorkItems(items);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, isDemo, projects]);

  useEffect(() => {
    refreshStatus();
    loadTasks();
    if (isDemo || tenant?.id === 'demo') {
      setMembers(DEMO_WORKER_MEMBERS);
    } else if (tenant?.id) {
      void listMembers(tenant.id).then(setMembers).catch(() => setMembers([]));
    }
  }, [refreshStatus, loadTasks, isDemo, tenant?.id]);

  const projectName = (projectId: string) => projects.find(p => p.id === projectId)?.name || 'Proyek';

  const myMemberIds = useMemo(() => {
    const ids = new Set<string>();
    const userEmail = user?.email?.trim().toLowerCase();
    for (const m of members) {
      if (user?.id && m.user_id === user.id) ids.add(m.id);
      if (userEmail && m.email?.trim().toLowerCase() === userEmail) ids.add(m.id);
    }
    return ids;
  }, [members, user?.id, user?.email]);

  const todayIso = useMemo(() => {
    try {
      return new Date().toLocaleDateString('en-CA', {
        timeZone: tenant?.timezone || 'Asia/Jakarta',
      });
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [tenant?.timezone]);

  const initialProjectResolution = useMemo(
    () =>
      selectInitialWorkerProjectId({
        workerId: user?.id || 'worker',
        memberIds: Array.from(myMemberIds),
        workDate: todayIso,
        projects,
        workItems,
      }),
    [user?.id, myMemberIds, todayIso, projects, workItems],
  );

  const effectiveProjectId = chosenProjectId || initialProjectResolution.projectId || '';
  const defaultProject = projects.find(p => p.id === effectiveProjectId);
  const defaultProjectName = defaultProject?.name;
  const scopedWorkItems = effectiveProjectId
    ? workItems.filter(wi => wi.project_id === effectiveProjectId)
    : workItems;

  const myAssignedTasks = useMemo(() => {
    if (myMemberIds.size === 0) return [];
    return scopedWorkItems
      .filter(wi => Boolean(wi.assigned_member_id && myMemberIds.has(wi.assigned_member_id)))
      .sort((a, b) => {
        const aDone = (Number(a.progress_pct) || 0) >= 100 ? 1 : 0;
        const bDone = (Number(b.progress_pct) || 0) >= 100 ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (a.planned_end || '').localeCompare(b.planned_end || '');
      });
  }, [scopedWorkItems, myMemberIds]);

  const activeTasks = scopedWorkItems.filter(wi => (Number(wi.progress_pct) || 0) < 100);
  const doneTasks = scopedWorkItems.filter(wi => (Number(wi.progress_pct) || 0) >= 100);

  const handleCheckIn = async () => {
    if (!user?.id || !tenant?.id) return;
    if (projects.length > 0 && !defaultProject) {
      showToast('Pilih lokasi proyek hari ini terlebih dahulu', 'error');
      return;
    }
    if (isDemo || tenant.id === 'demo') {
      const nowIso = new Date().toISOString();
      const timeLabel = formatAttendanceTime(nowIso);
      setStatus({
        checkedIn: true,
        checkInTime: timeLabel,
        checkOutTime: undefined,
        checkInAtIso: nowIso,
        checkOutAtIso: undefined,
      });
      setHistory(prev => [
        {
          id: `demo-att-${Date.now()}`,
          user_id: user.id,
          user_name: user.name || 'Karyawan',
          org_id: tenant.id,
          type: 'check_in',
          timestamp: nowIso,
          project_id: defaultProject?.id,
          project_name: defaultProjectName,
        },
        ...prev,
      ]);
      setMonthDaysPresent(prev => Math.max(prev, 1));
      showToast('Check-in demo tercatat', 'success');
      return;
    }
    setAttendanceLoading(true);
    try {
      const settings = attendanceSettings || parseAttendanceSettings(null);
      const loc = await resolveAttendanceLocation(settings);
      if (loc.message && loc.isOffsite && settings.warn_offsite) {
        showToast(loc.message, 'info');
      } else if (loc.message && !loc.isOffsite) {
        showToast(loc.message, 'info');
      }
      const created = await recordAttendance({
        user_id: user.id,
        user_name: user.name || 'Karyawan',
        org_id: tenant.id,
        type: 'check_in',
        project_id: defaultProject?.id,
        project_name: defaultProjectName,
        latitude: loc.position?.latitude,
        longitude: loc.position?.longitude,
        location_accuracy: loc.position?.accuracy,
        is_offsite: loc.isOffsite,
        source: loc.isOffsite ? 'manual' : (settings.geofence_enabled ? 'geofence' : 'manual'),
      });
      setStatus({
        checkedIn: true,
        checkInTime: new Date(created.timestamp).toLocaleTimeString('id-ID', {
          timeZone: tenant.timezone || 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        }),
        checkOutTime: undefined,
        checkInAtIso: created.timestamp,
        checkOutAtIso: undefined,
      });
      setHistory(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      await refreshStatus();
      showToast(loc.isOffsite ? 'Check-in tercatat (luar lokasi)' : 'Check-in tercatat', loc.isOffsite ? 'info' : 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal check-in', 'error');
    } finally {
      setAttendanceLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!user?.id || !tenant?.id) return;
    if (isDemo || tenant.id === 'demo') {
      const nowIso = new Date().toISOString();
      const timeLabel = formatAttendanceTime(nowIso);
      setStatus(prev => ({
        ...prev,
        checkedIn: false,
        checkOutTime: timeLabel,
        checkOutAtIso: nowIso,
      }));
      setHistory(prev => [
        {
          id: `demo-att-${Date.now()}`,
          user_id: user.id,
          user_name: user.name || 'Karyawan',
          org_id: tenant.id,
          type: 'check_out',
          timestamp: nowIso,
          project_id: defaultProject?.id,
          project_name: defaultProjectName,
        },
        ...prev,
      ]);
      showToast('Check-out demo tercatat', 'success');
      return;
    }
    setAttendanceLoading(true);
    try {
      const settings = attendanceSettings || parseAttendanceSettings(null);
      const loc = await resolveAttendanceLocation(settings);
      if (loc.isOffsite && settings.warn_offsite) {
        showToast('Check-out di luar lokasi kerja.', 'info');
      }
      const created = await recordAttendance({
        user_id: user.id,
        user_name: user.name || 'Karyawan',
        org_id: tenant.id,
        type: 'check_out',
        project_id: defaultProject?.id,
        project_name: defaultProjectName,
        latitude: loc.position?.latitude,
        longitude: loc.position?.longitude,
        location_accuracy: loc.position?.accuracy,
        is_offsite: loc.isOffsite,
      });
      setStatus(prev => ({
        ...prev,
        checkedIn: false,
        checkOutTime: new Date(created.timestamp).toLocaleTimeString('id-ID', {
          timeZone: tenant.timezone || 'Asia/Jakarta',
          hour: '2-digit',
          minute: '2-digit',
        }),
        checkOutAtIso: created.timestamp,
      }));
      setHistory(prev => [created, ...prev.filter(item => item.id !== created.id)]);
      await refreshStatus();
      showToast('Check-out tercatat', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal check-out', 'error');
    } finally {
      setAttendanceLoading(false);
    }
  };

  useAttendanceAutomation({
    enabled: !isDemo && !!tenant?.id && tenant.id !== 'demo',
    orgId: tenant?.id || '',
    userId: user?.id || '',
    userName: user?.name,
    settings: attendanceSettings || parseAttendanceSettings(null),
    checkedIn: status.checkedIn,
    projectId: defaultProject?.id,
    projectName: defaultProjectName,
    onStatusChange: refreshStatus,
    onNotify: (message, type) => showToast(message, type),
  });

  const handleProgressChange = async (
    wi: WorkItem,
    rawPct: number,
    proof?: {
      photoAttachmentHash?: string | null;
      photoUrl?: string | null;
      photoFileName?: string | null;
    },
  ) => {
    const decision = validateWorkerProgressUpdate({
      workItem: wi,
      requestedProgressPct: rawPct,
      actorId: user?.id || 'worker',
      actorRole: user?.role || 'worker',
      photoAttachmentHash: proof?.photoAttachmentHash,
      photoUrl: proof?.photoUrl,
      photoFileName: proof?.photoFileName,
      asOfDate: todayIso,
    });

    if (!decision.allowedToPersist) {
      if (decision.requiresPhotoModal) {
        setProofModalWorkItemId(wi.id);
        setProofError(decision.evaluation.message);
      }
      showToast(decision.evaluation.message, 'error');
      return;
    }

    setUpdatingId(wi.id);
    try {
      let nextUpdatedAt = wi.updated_at;
      const patch: Partial<WorkItem> = {
        progress_pct: decision.nextProgressPct,
        status: decision.nextStatus,
        ...(decision.nextAttachments ? { attachments: decision.nextAttachments } : {}),
        ...(decision.nextNotes ? { notes: decision.nextNotes } : {}),
      };
      if (!isDemo && tenant?.id !== 'demo' && !isDemoOrInvalidUuid(wi.id)) {
        const updated = await updateWorkItem(wi.id, patch);
        if (updated?.updated_at) nextUpdatedAt = updated.updated_at;
      }
      setWorkItems(prev =>
        prev.map(w =>
          w.id === wi.id
            ? {
                ...w,
                ...patch,
                updated_at: nextUpdatedAt,
              }
            : w,
        ),
      );
      if (proofModalWorkItemId === wi.id) {
        setProofModalWorkItemId(null);
        setProofPhotoUrl('');
        setProofPhotoHash('');
        setProofPhotoFileName('');
        setProofError(null);
      }
      if (decision.evaluation.status === 'pending_supervisor_verification') {
        showToast(decision.evaluation.message, 'info');
      } else {
        showToast(`Progress ${wi.name}: ${decision.nextProgressPct}%`, 'success');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal update', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleProofFileSelect = async (file: File | null) => {
    if (!file) return;
    setProofPhotoFileName(file.name);
    setProofError(null);
    try {
      const buf = await file.arrayBuffer();
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const digest = await crypto.subtle.digest('SHA-256', buf);
        const hex = Array.from(new Uint8Array(digest))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
        setProofPhotoHash(`sha256-${hex}`);
        return;
      }
    } catch {
      // Fallback deterministik berbasis metadata file bila SubtleCrypto tidak tersedia
    }
    setProofPhotoHash(`file-${file.name}-${file.size}-${file.lastModified}`);
  };

  const handleBonRequest = async () => {
    if (!user?.id || !tenant?.id) return;
    const parsed = parseAndValidateBonAmount(bonAmount);
    if (!parsed.ok) {
      setBonError(parsed.error);
      showToast(parsed.error, 'error');
      return;
    }
    setBonError(null);
    setBonSubmitting(true);
    try {
      if (isDemo || tenant.id === 'demo') {
        const newDemoBon: BonRequest = {
          id: `demo-bon-${Date.now()}`,
          org_id: tenant.id,
          user_id: user.id,
          amount: parsed.amount,
          reason: bonReason.trim() || null,
          status: 'pending',
          created_at: new Date().toISOString(),
        };
        setBonRequests(prev => [newDemoBon, ...prev]);
        setBonAmount('');
        setBonReason('');
        showToast('Pengajuan bon demo terkirim', 'success');
        return;
      }
      await createBonRequest(tenant.id, user.id, parsed.amount, bonReason.trim() || undefined);
      setBonAmount('');
      setBonReason('');
      await refreshStatus();
      showToast('Pengajuan bon terkirim', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mengajukan bon', 'error');
    } finally {
      setBonSubmitting(false);
    }
  };

  const handleCancelBonRequest = async (bonId: string) => {
    if (!user?.id || !tenant?.id) return;
    setCancelingBonId(bonId);
    try {
      if (isDemo || tenant.id === 'demo') {
        setBonRequests(prev => prev.filter(b => b.id !== bonId));
        showToast('Pengajuan bon dibatalkan', 'success');
        return;
      }
      const { data, error } = await supabase
        .from('planner_bon_requests')
        .delete()
        .eq('id', bonId)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .select('id');
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) {
        showToast(
          'Pengajuan bon tidak dapat dibatalkan (sudah diproses atau tidak memiliki izin hapus).',
          'error',
        );
        return;
      }
      setBonRequests(prev => prev.filter(b => b.id !== bonId));
      showToast('Pengajuan bon dibatalkan', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal membatalkan bon', 'error');
    } finally {
      setCancelingBonId(null);
    }
  };

  const handleWorkerLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderProofPanel = (wi: WorkItem, isBusy: boolean) => {
    if (proofModalWorkItemId !== wi.id) return null;
    return (
      <div className="mt-2 p-3 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
          <Camera className="w-4 h-4 shrink-0" />
          <span>Bukti Foto Wajib untuk Ajukan Selesai 100%</span>
        </div>
        {proofError && (
          <p className="text-[11px] text-rose-700 font-medium">{proofError}</p>
        )}
        <input
          type="file"
          accept="image/*"
          onChange={e => void handleProofFileSelect(e.target.files?.[0] || null)}
          className="block w-full text-xs text-slate-700 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white"
        />
        <input
          type="url"
          value={proofPhotoUrl}
          onChange={e => {
            setProofPhotoUrl(e.target.value);
            if (proofError) setProofError(null);
          }}
          placeholder="Atau tempel URL foto bukti (https://...)"
          className="w-full h-9 px-3 rounded-lg border border-amber-300 bg-white text-xs text-[#0F172A] focus:border-[#059669] focus:outline-none"
        />
        {proofPhotoHash && (
          <div className="text-[11px] text-emerald-800 font-medium truncate">
            Hash bukti siap: {proofPhotoHash}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              void handleProgressChange(wi, 100, {
                photoAttachmentHash: proofPhotoHash || null,
                photoUrl: proofPhotoUrl || null,
                photoFileName: proofPhotoFileName || null,
              })
            }
            className="flex-1 min-h-11 px-3 py-1.5 rounded-lg bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
          >
            Kirim Bukti & Ajukan 100%
          </button>
          <button
            type="button"
            onClick={() => {
              setProofModalWorkItemId(null);
              setProofError(null);
            }}
            className="min-h-11 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
          >
            Batal
          </button>
        </div>
      </div>
    );
  };

  const pendingBon = bonRequests.filter(b => b.status === 'pending').length;
  const hoursPerDay = attendanceSettings?.hours_per_day ?? 8;

  return (
    <div className="min-h-screen bg-[#F4F7F5] pb-24 md:pb-12 text-[#0F172A]">
      <div className="p-4 space-y-5 max-w-lg mx-auto">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#71847A]">FROYEK · LAPANGAN</div>
              <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-[#162B23] mt-0.5">Halo, {user?.name?.split(' ')[0]}</h1>
              <div className="text-xs text-[#5B6B7A] mt-0.5">{dateStr}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { refreshStatus(); loadTasks(); }}
                className="min-h-11 min-w-11 flex items-center justify-center border border-[#E5EAE8] bg-white rounded-xl hover:border-[#C9D9CC] transition-colors"
                aria-label="Refresh data"
              >
                <RefreshCw className={`w-4 h-4 text-[#5B6B7A] ${loading || attendanceLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => void handleWorkerLogout()}
                className="min-h-11 px-3 flex items-center justify-center gap-1.5 border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] rounded-xl hover:bg-[#FEE2E2] transition-colors text-xs font-bold"
                aria-label={isDemo ? 'Keluar Demo' : 'Keluar'}
              >
                <LogOut className="w-4 h-4" />
                <span>{isDemo ? 'Keluar Demo' : 'Keluar'}</span>
              </button>
            </div>
          </div>
        </motion.div>

        <div className="flex gap-0.5 overflow-x-auto p-[3px] rounded-[10px] bg-[#E9EEEA] no-scrollbar">
          {[
            { id: 'home', label: 'Home' },
            { id: 'attendance', label: 'Absensi' },
            { id: 'payroll', label: 'Gaji' },
            { id: 'todos', label: 'Task' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] flex-1 px-3 py-1.5 text-xs font-semibold rounded-[7px] border transition-all ${workerTab === tab.id
                  ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                  : 'border-transparent text-[#64756B] hover:text-[#162B23]'
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {workerTab === 'home' && (
          <div className="space-y-4">
            {projects.length > 0 && (
              <div className="bg-white border border-[#E5EAE8] rounded-[18px] p-3.5 space-y-1.5 soft-shadow">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#5B6B7A]">Lokasi Proyek Hari Ini</span>
                  <select
                    value={defaultProject?.id || ''}
                    onChange={e => setChosenProjectId(e.target.value)}
                    aria-label="Lokasi Proyek Hari Ini"
                    className="min-h-11 text-xs font-bold border border-[#E5EAE8] rounded-xl px-3 bg-white text-[#0F172A] max-w-[65%] focus:border-[#A7D7C6] focus:outline-none"
                  >
                    <option value="">-- Pilih Proyek Hari Ini --</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                {initialProjectResolution.autoFilledFromPlan &&
                  (!chosenProjectId || chosenProjectId === initialProjectResolution.projectId) && (
                    <p className="text-[11px] font-medium text-[#157F5F]">
                      Terisi otomatis dari jadwal tugas Anda hari ini
                    </p>
                  )}
                {!defaultProject && (
                  <p className="text-[11px] font-medium text-[#B45309]">
                    Belum ada jadwal tugas hari ini — silakan pilih proyek terlebih dahulu
                  </p>
                )}
              </div>
            )}
            <WorkerWorkTimer
              checkedIn={status.checkedIn}
              checkInAtIso={status.checkInAtIso}
              checkOutAtIso={status.checkOutAtIso}
              checkInTimeLabel={status.checkInTime}
              checkOutTimeLabel={status.checkOutTime}
              projectName={defaultProjectName}
              loading={attendanceLoading}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              shiftStart={tenant?.workHours?.start}
              shiftEnd={tenant?.workHours?.end}
            />

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-[#E5EAE8] rounded-[18px] p-4 text-center soft-shadow">
                <div className="text-2xl font-extrabold text-[#157F5F] tabular-nums">{activeTasks.length}</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Task Aktif</div>
              </div>
              <div className="bg-white border border-[#E5EAE8] rounded-[18px] p-4 text-center soft-shadow">
                <div className="text-2xl font-extrabold text-[#157F5F] tabular-nums">{monthDaysPresent}</div>
                <div className="text-xs text-[#5B6B7A] mt-0.5">Hari Hadir (bulan ini)</div>
              </div>
            </div>

            {partialDays.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 shadow-sm">
                <div className="font-bold mb-1">Jam kerja kurang dari {hoursPerDay} jam</div>
                {partialDays.slice(0, 4).map(d => (
                  <div key={d.date}>{d.date}: {d.hoursWorked}j{d.checkIn ? ` (${d.checkIn}` : ''}{d.checkOut ? `–${d.checkOut})` : d.checkIn ? ')' : ''}</div>
                ))}
              </div>
            )}

            {attendanceSettings?.auto_wifi_checkin && (
              <p className="text-[11px] text-[#5B6B7A] text-center font-medium">Auto absensi WiFi kantor aktif</p>
            )}

            <section aria-labelledby="worker-my-tasks-heading" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ClipboardList className="w-5 h-5 text-[#059669] shrink-0" />
                  <h2 id="worker-my-tasks-heading" className="font-bold text-[#0F172A] text-base">
                    Tugas Saya
                  </h2>
                </div>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                  {myAssignedTasks.length}
                </span>
              </div>

              {loading && myAssignedTasks.length === 0 ? (
                <div className="flex justify-center py-6">
                  <Loader2 className="w-6 h-6 animate-spin text-[#059669]" />
                </div>
              ) : myAssignedTasks.length === 0 ? (
                <p className="text-sm text-[#5B6B7A] bg-white border border-[#E5EAE8] rounded-2xl p-4 text-center shadow-sm">
                  Belum ada tugas khusus yang ditugaskan ke Anda saat ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {myAssignedTasks.map(wi => {
                    const pct = Math.min(100, Math.max(0, Math.round(Number(wi.progress_pct) || 0)));
                    const isDone = pct >= 100 || wi.status === 'completed';
                    const prioMeta = PRIORITY_BADGE_COLOR[wi.priority || 'medium'] ?? PRIORITY_BADGE_COLOR.medium;
                    const endIso = (wi.planned_end || '').slice(0, 10);
                    const isOverdue = Boolean(!isDone && endIso && endIso < todayIso);
                    const isBusy = updatingId === wi.id;

                    return (
                      <div
                        key={wi.id}
                        className={`bg-white border rounded-2xl p-4 shadow-sm space-y-3 ${
                          isOverdue
                            ? 'border-rose-300'
                            : isDone
                              ? 'border-emerald-200 bg-emerald-50/30'
                              : 'border-[#E5EAE8]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-sm text-[#0F172A] break-words [overflow-wrap:anywhere]">
                              {wi.name}
                            </div>
                            <div className="text-xs text-[#5B6B7A] mt-0.5 truncate">
                              {projectName(wi.project_id)}
                            </div>
                          </div>
                          <span className="font-black text-base text-[#059669] shrink-0 tabular-nums">
                            {pct}%
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center text-[11px] font-bold px-2 py-0.5 rounded-full border ${prioMeta.badgeClass}`}
                          >
                            {prioMeta.label}
                          </span>
                          {endIso && (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                isOverdue
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : isDone
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isOverdue ? (
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                              ) : (
                                <Calendar className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                Tenggat: {formatDateId(endIso)}
                                {isOverdue ? ' · Terlambat' : ''}
                              </span>
                            </span>
                          )}
                          {isDone && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              <Check className="w-3 h-3" />
                              Selesai
                            </span>
                          )}
                          {!isDone &&
                            wi.notes?.some(n => n.text.includes('[MENUNGGU VERIFIKASI MANDOR/PM]')) && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                <Camera className="w-3 h-3" />
                                Menunggu Verifikasi Mandor/PM
                              </span>
                            )}
                        </div>

                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isDone ? 'bg-emerald-500' : isOverdue ? 'bg-rose-500' : 'bg-[#059669]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isBusy || pct >= 100}
                            onClick={() => void handleProgressChange(wi, Math.min(100, pct + 25))}
                            className="min-h-11 py-2 px-3 rounded-xl border border-[#D5DDDA] bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold disabled:opacity-50 transition-colors"
                          >
                            +25%
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || pct >= 100}
                            onClick={() => void handleProgressChange(wi, 100)}
                            className="min-h-11 py-2 px-3 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Selesai 100%</span>
                          </button>
                        </div>

                        {renderProofPanel(wi, isBusy)}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section aria-labelledby="worker-all-tasks-heading" className="pt-2 border-t border-[#E5EAE8]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 id="worker-all-tasks-heading" className="font-bold text-[#0F172A] text-base">
                  Semua Pekerjaan Proyek
                </h2>
                <span className="text-xs font-semibold text-[#5B6B7A]">
                  {activeTasks.length} aktif
                </span>
              </div>
              {loading && activeTasks.length === 0 ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-[#059669]" /></div>
              ) : activeTasks.length === 0 ? (
                <p className="text-sm text-[#5B6B7A] bg-white border border-[#E5EAE8] rounded-2xl p-5 text-center shadow-sm">
                  Belum ada pekerjaan dari proyek. Owner/manager perlu menambahkan work items.
                </p>
              ) : (
                activeTasks.slice(0, 5).map(wi => (
                  <div key={wi.id} className="bg-white border border-[#E5EAE8] rounded-2xl p-4 mb-3 shadow-sm">
                    <div className="flex justify-between mb-2">
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-sm text-[#0F172A] break-words [overflow-wrap:anywhere]">{wi.name}</div>
                        <div className="text-xs text-[#5B6B7A]">{projectName(wi.project_id)}</div>
                      </div>
                      <span className="font-black text-[#059669] shrink-0">{Number(wi.progress_pct) || 0}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Number(wi.progress_pct) || 0}
                      disabled={updatingId === wi.id}
                      onChange={e => handleProgressChange(wi, Number(e.target.value))}
                      className="w-full accent-[#059669] mb-2"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(wi.project_id);
                        setCommandPrefill(`update progress ${wi.name} `);
                        setCommandModalOpen(true);
                      }}
                      className="min-h-11 w-full py-2.5 border border-[#E5EAE8] text-[#059669] bg-emerald-50/50 hover:bg-emerald-50 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <TrendingUp className="w-4 h-4" /> Update Progres via Asisten
                    </button>
                    {renderProofPanel(wi, updatingId === wi.id)}
                  </div>
                ))
              )}
            </section>
          </div>
        )}

        {workerTab === 'attendance' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5EAE8] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Calendar className="w-5 h-5 text-[#059669]" />
                <h3 className="font-bold text-[#0F172A]">Riwayat Absensi</h3>
              </div>
              {attendanceLoading && history.length === 0 ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-[#059669]" /></div>
              ) : history.length === 0 ? (
                <p className="text-sm text-[#5B6B7A] text-center py-4">Belum ada riwayat. Check-in dari tab Home.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {history.slice(0, 30).map(r => (
                    <div key={r.id} className="flex items-center justify-between py-2 border-b border-[#E5EAE8] last:border-0 text-sm">
                      <div>
                        <div className="font-medium text-[#0F172A]">{r.type === 'check_in' ? 'Check In' : 'Check Out'}</div>
                        <div className="text-xs text-[#5B6B7A]">
                          {formatAttendanceTime(r.timestamp)}
                          {r.project_name ? ` · ${r.project_name}` : ''}
                        </div>
                      </div>
                      <Clock className={`w-4 h-4 ${r.type === 'check_in' ? 'text-[#059669]' : 'text-[#8A99A6]'}`} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {workerTab === 'payroll' && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5EAE8] rounded-2xl p-5 shadow-sm">
              <Wallet className="w-8 h-8 text-[#059669] mx-auto mb-2" />
              <h3 className="font-bold text-[#0F172A] text-center">Payroll & Bon</h3>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                <div className="bg-slate-50 border border-[#E5EAE8] rounded-xl p-3">
                  <div className="text-lg font-black text-[#059669]">
                    {payroll ? formatCurrency(payroll.net_amount) : '—'}
                  </div>
                  <div className="text-xs text-[#5B6B7A]">Gaji Bulan Ini</div>
                  {payroll && (
                    <div className="text-[10px] text-[#5B6B7A] mt-1">
                      {payroll.days_present} hari hadir · {payroll.status}
                    </div>
                  )}
                </div>
                <div className="bg-slate-50 border border-[#E5EAE8] rounded-xl p-3">
                  <div className="text-lg font-black text-amber-600">{pendingBon}</div>
                  <div className="text-xs text-[#5B6B7A]">Bon Pending</div>
                </div>
              </div>

              <div className="mt-4 space-y-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={bonAmount}
                  onChange={e => {
                    setBonAmount(e.target.value);
                    if (bonError) setBonError(null);
                  }}
                  placeholder="Nominal bon (Rp, min. 1.000)"
                  aria-invalid={bonError ? 'true' : 'false'}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5EAE8] text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
                {bonError && (
                  <p role="alert" className="text-xs font-medium text-rose-600">
                    {bonError}
                  </p>
                )}
                <input
                  type="text"
                  value={bonReason}
                  onChange={e => setBonReason(e.target.value)}
                  placeholder="Alasan (opsional)"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E5EAE8] text-sm text-[#0F172A] focus:border-[#059669] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleBonRequest}
                  disabled={bonSubmitting}
                  className="min-h-11 w-full py-2.5 bg-[#059669] hover:bg-emerald-700 text-white font-bold rounded-xl text-sm disabled:opacity-60 shadow-sm transition-colors"
                >
                  Ajukan Bon / Pinjaman
                </button>
              </div>

              {bonRequests.length > 0 && (
                <div className="mt-4 pt-4 border-t border-[#E5EAE8] space-y-2">
                  <p className="text-xs font-semibold text-[#5B6B7A]">Riwayat pengajuan</p>
                  {bonRequests.slice(0, 5).map(b => (
                    <div key={b.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#0F172A]">{formatCurrency(b.amount)}</span>
                      <div className="flex items-center gap-2">
                        <span className="capitalize text-[#5B6B7A]">{b.status}</span>
                        {b.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelBonRequest(b.id)}
                            disabled={cancelingBonId === b.id}
                            className="min-h-11 px-3 py-1 text-[11px] font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg disabled:opacity-60 transition-colors"
                          >
                            {cancelingBonId === b.id ? 'Membatalkan...' : 'Batalkan'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {workerTab === 'todos' && tenant?.id && user?.id && (
          isDemo ? (
            <div className="bg-white border border-[#E5EAE8] rounded-2xl p-5 shadow-sm space-y-3">
              <h3 className="font-bold text-[#0F172A]">Task Saya (Mode Demo)</h3>
              {todos.length === 0 ? (
                <p className="text-sm text-[#5B6B7A] text-center py-4">Belum ada task demo.</p>
              ) : (
                <div className="space-y-2">
                  {todos.map(t => (
                    <div key={t.id} className="flex items-center justify-between py-2 border-b border-[#E5EAE8] last:border-0 text-sm">
                      <span className="font-medium text-[#0F172A]">{t.title}</span>
                      <span className="text-xs capitalize text-[#5B6B7A]">{t.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <TeamTodoBoard
              orgId={tenant.id}
              members={members}
              title="Task Saya"
              filterUserId={user.id}
              hideAssigneeFilter
            />
          )
        )}
      </div>
    </div>
  );
}
