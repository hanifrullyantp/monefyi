import { useEffect, useState, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Users, UserPlus, Loader2, RefreshCw, Clock, Wallet, Briefcase,
  CheckCircle2, XCircle, AlertCircle, Search, UserCheck, Bot, Sparkles,
  Grid, List, ArrowUpDown,
} from 'lucide-react';
import AiHrdPayrollModal from '../components/hr/AiHrdPayrollModal';
import { useAppStore } from '../store/appStore';
import { listMembers, changeMemberRole, removeMember, transferOwnership, updateOrgAccessSettings } from '../services/memberService';
import { listJoinRequests, approveJoinRequest, rejectJoinRequest } from '../services/joinRequestService';
import { listInvitations, revokeInvitation } from '../services/invitationService';
import {
  listAuditLogs, exportAuditCsv, formatAuditTimestampId, formatAuditActionLabel, formatAuditSummary, logAudit,
} from '../services/auditService';
import { invalidateEntitlementCache } from '../hooks/useEntitlement';
import { loadWorkerLogsForOrg } from '../services/dailyLogService';
import { loadWorkItemsForOrg } from '../services/workItemService';
import {
  groupTodayByUser, getOrgAttendance, formatAttendanceTime, formatCurrency,
  summarizeMonthlyByUser, formatSalaryLabel, getPartialDays, computeDailySummaries,
  describeAttendanceStatus,
  type AttendanceRecord,
} from '../services/attendanceService';
import { loadOrgDetails } from '../services/orgService';
import { parseAttendanceSettings, type AttendanceSettings } from '../utils/attendanceSettings';
import AttendanceSettingsPanel from '../components/hr/AttendanceSettingsPanel';
import {
  listPayrollEntries, listBonRequests, listCompensation, upsertCompensation,
  generatePayrollForOrg, updatePayrollStatus, reviewBonRequest, monthStartIso,
  type PayrollEntry, type BonRequest, type MemberCompensation,
} from '../services/payrollService';
import InviteMemberModal from '../components/team/InviteMemberModal';
import TeamTodoBoard from '../components/team/TeamTodoBoard';
import EmployeeDetailSheet from '../components/hr/EmployeeDetailSheet';
import { showToast, useUiStore } from '../store/uiStore';
import { RabEditorialAside, RabEditorialHero } from '../components/common/RabEditorialShell';
import { useUndoableAction } from '../hooks/useUndoableAction';
import { listRecentUndoable, actionTypeLabel, undoReversibleAction, type ReversibleAction } from '../services/undoService';
import type { OrgMember, JoinRequest, AuditLogEntry, InvitationRecord, MemberRole } from '../types/onboarding';
import type { DailyLog } from '../services/dailyLogService';

type HrTab = 'overview' | 'karyawan' | 'absensi' | 'payroll' | 'laporan' | 'requests' | 'audit' | 'access';
type RoleFilter = 'all' | 'worker' | 'manager' | 'owner';

function lastSeenLabel(iso?: string) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 300000) return 'Online';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m lalu`;
  return `${Math.floor(mins / 60)}j lalu`;
}

function roleBadge(role: string) {
  const map: Record<string, string> = {
    owner: 'bg-emerald-100 text-emerald-800',
    manager: 'bg-blue-100 text-blue-700',
    worker: 'bg-amber-100 text-amber-800',
  };
  return map[role] || 'bg-slate-100 text-slate-600';
}

function formatDateId(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function orgDateKey(iso: string, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

const ATT_STATUS_TONE: Record<string, string> = {
  ok: 'bg-emerald-100 text-emerald-800',
  warn: 'bg-amber-100 text-amber-900',
  danger: 'bg-rose-100 text-rose-800',
  neutral: 'bg-slate-100 text-slate-700',
};

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function HrEmployees() {
  const { tenant, user, projects, isDemoMode } = useAppStore();
  const demoActive = isDemoMode || tenant?.id === 'demo';
  const [tab, setTab] = useState<HrTab>('karyawan');
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditLogEntry[]>([]);
  const [workerLogs, setWorkerLogs] = useState<DailyLog[]>([]);
  const [workItemCount, setWorkItemCount] = useState(0);
  const [todayAttendance, setTodayAttendance] = useState<
    Map<string, { name: string; checkIn?: string; checkOut?: string; status: 'in' | 'out' | 'none' }>
  >(new Map());
  const [recentAttendance, setRecentAttendance] = useState<AttendanceRecord[]>([]);
  const [payrollEntries, setPayrollEntries] = useState<PayrollEntry[]>([]);
  const [bonRequests, setBonRequests] = useState<BonRequest[]>([]);
  const [compensation, setCompensation] = useState<MemberCompensation[]>([]);
  const [payrollBusy, setPayrollBusy] = useState(false);
  const [salaryDraft, setSalaryDraft] = useState<Record<string, string>>({});
  const [salaryTypeDraft, setSalaryTypeDraft] = useState<Record<string, 'daily' | 'monthly'>>({});
  const [monthAttendanceStats, setMonthAttendanceStats] = useState<
    Map<string, { daysPresent: number; effectiveDays: number; partialCount: number }>
  >(new Map());
  const [attendanceSettings, setAttendanceSettings] = useState<AttendanceSettings | null>(null);
  const [monthAttendanceRecords, setMonthAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [attMonth, setAttMonth] = useState<string>('');
  const [attStatusFilter, setAttStatusFilter] = useState<'all' | 'valid' | 'offsite' | 'low_gps' | 'wifi' | 'manual'>('all');
  const [attEmployeeFilter, setAttEmployeeFilter] = useState<string>('all');
  const [attPage, setAttPage] = useState(1);
  const [attDetail, setAttDetail] = useState<{ userId: string; date: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<OrgMember | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [attendanceFilter, setAttendanceFilter] = useState<'all' | 'checked_in' | 'not_checked_in'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'attendance' | 'recent'>('name');
  const [viewLayout, setViewLayout] = useState<'card' | 'list'>('card');
  const [access, setAccess] = useState({
    allow_join_request: true,
    allow_email_domain_signup: false,
    allowed_email_domains: '',
    default_role_for_domain: 'worker',
    is_public_discoverable: false,
  });
  const [undoableActions, setUndoableActions] = useState<ReversibleAction[]>([]);
  const [showAiHrdModal, setShowAiHrdModal] = useState(false);

  const { notifyUndoable } = useUndoableAction();

  const isOwner = user?.role === 'owner';
  const canInvite = isOwner || user?.role === 'manager';

  const load = useCallback(async () => {
    if (!tenant?.id) return;
    if (demoActive) {
      // Mode demo memakai data anggota lokal tanpa query UUID ke Supabase ('demo' -> 22P02).
      setMembers([
        { id: 'demo-m-1', org_id: 'demo', user_id: 'demo-u-1', role: 'owner', status: 'active', position: 'Direktur Utama', department: 'Manajemen', profile: { name: 'Indra Pratama' } },
        { id: 'demo-m-2', org_id: 'demo', user_id: 'demo-u-2', role: 'manager', status: 'active', position: 'Project Manager', department: 'Operasional', profile: { name: 'Budi Santoso' } },
        { id: 'demo-m-3', org_id: 'demo', user_id: 'demo-u-3', role: 'worker', status: 'active', position: 'Pelaksana Lapangan', department: 'Lapangan', profile: { name: 'Andi Wijaya' } },
      ]);
      setRequests([]);
      setInvitations([]);
      setAudit(await listAuditLogs(tenant.id));
      setWorkerLogs([]);
      setWorkItemCount(0);
      setTodayAttendance(new Map());
      setRecentAttendance([]);
      setMonthAttendanceRecords([]);
      setMonthAttendanceStats(new Map());
      setPayrollEntries([]);
      setBonRequests([]);
      setCompensation([]);
      setUndoableActions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [m, r, invs, a, logs, items, todayMap, attendance, payroll, bons, comp, orgDetails] = await Promise.all([
        listMembers(tenant.id),
        canInvite ? listJoinRequests(tenant.id) : Promise.resolve([]),
        canInvite ? listInvitations(tenant.id).catch(() => []) : Promise.resolve([]),
        isOwner ? listAuditLogs(tenant.id) : Promise.resolve([]),
        loadWorkerLogsForOrg(tenant.id, 30),
        loadWorkItemsForOrg(tenant.id),
        groupTodayByUser(tenant.id),
        getOrgAttendance(tenant.id, 35),
        canInvite ? listPayrollEntries(tenant.id) : Promise.resolve([]),
        canInvite ? listBonRequests(tenant.id) : Promise.resolve([]),
        canInvite ? listCompensation(tenant.id) : Promise.resolve([]),
        loadOrgDetails(tenant.id).catch(() => null),
      ]);
      const attSettings = parseAttendanceSettings(orgDetails?.settings as Record<string, unknown>);
      setAttendanceSettings(attSettings);
      setMonthAttendanceRecords(attendance);
      setMonthAttendanceStats(summarizeMonthlyByUser(attendance, attSettings.hours_per_day));
      setMembers(m);
      setSelectedMember(prev => (prev ? m.find(item => item.id === prev.id) ?? null : null));
      setRequests(r);
      setInvitations(invs);
      setAudit(a);
      setWorkerLogs(logs);
      setWorkItemCount(items.length);
      setTodayAttendance(todayMap);
      setRecentAttendance(attendance);
      setPayrollEntries(payroll);
      setBonRequests(bons);
      setCompensation(comp);
      if (canInvite || isOwner) {
        listRecentUndoable(tenant.id, isOwner ? 20 : 3).then(setUndoableActions).catch(() => setUndoableActions([]));
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat', 'error');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, canInvite, isOwner, demoActive]);

  useEffect(() => { load(); }, [load]);

  const workers = members.filter(m => m.role === 'worker');
  const managers = members.filter(m => m.role === 'manager');
  const checkedInToday = [...todayAttendance.values()].filter(v => v.status === 'in').length;
  const currentMonthPayroll = payrollEntries.filter(e => e.period_month === monthStartIso());
  const totalPayrollNet = currentMonthPayroll.reduce((s, e) => s + e.net_amount, 0);
  const pendingBon = bonRequests.filter(b => b.status === 'pending');
  const compByUser = useMemo(
    () => Object.fromEntries(compensation.map(c => [c.user_id, c])),
    [compensation],
  );

  const attTz = tenant?.timezone;
  const attMonthKeys = useMemo(() => {
    const set = new Set<string>();
    for (const r of recentAttendance) set.add(orgDateKey(r.timestamp, attTz).slice(0, 7));
    return [...set].sort().reverse();
  }, [recentAttendance, attTz]);
  const activeAttMonth = attMonth || attMonthKeys[0] || '';
  const attMonthRecords = useMemo(
    () => recentAttendance.filter(r => orgDateKey(r.timestamp, attTz).slice(0, 7) === activeAttMonth),
    [recentAttendance, activeAttMonth, attTz],
  );
  const attDaysInMonth = useMemo(() => {
    if (!activeAttMonth) return 0;
    const [y, m] = activeAttMonth.split('-').map(Number);
    return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0;
  }, [activeAttMonth]);
  const attDailyByUser = useMemo(() => {
    const hoursPerDay = attendanceSettings?.hours_per_day ?? 8;
    const map = new Map<string, Map<string, { hoursWorked: number; isComplete: boolean; isPartial: boolean; checkIn?: string; checkOut?: string }>>();
    for (const m of members) {
      const recs = attMonthRecords.filter(r => r.user_id === m.user_id);
      const summaries = computeDailySummaries(recs, hoursPerDay, new Date(), attTz);
      map.set(m.user_id, new Map(summaries.map(s => [s.date, s])));
    }
    return map;
  }, [members, attMonthRecords, attendanceSettings, attTz]);
  const attPartialByUser = useMemo(() => {
    const hoursPerDay = attendanceSettings?.hours_per_day ?? 8;
    const map = new Map<string, ReturnType<typeof getPartialDays>>();
    for (const m of members) {
      const recs = attMonthRecords.filter(r => r.user_id === m.user_id);
      const partial = getPartialDays(recs, hoursPerDay, new Date(), attTz);
      if (partial.length) map.set(m.user_id, partial);
    }
    return map;
  }, [members, attMonthRecords, attendanceSettings, attTz]);
  const attKpi = useMemo(() => {
    const presentToday = [...todayAttendance.values()].filter(v => v.status === 'in').length;
    const offsite30 = recentAttendance.filter(r => r.type === 'check_in' && r.is_offsite).length;
    const lowGps30 = recentAttendance.filter(
      r => r.type === 'check_in' && (r.geofence_status === 'gps_low_accuracy' || r.geofence_status === 'offline_no_gps'),
    ).length;
    const partialCount = [...attPartialByUser.values()].reduce((a, l) => a + l.length, 0);
    return {
      presentToday,
      notYetToday: Math.max(0, members.length - presentToday),
      offsite30,
      lowGps30,
      partialCount,
    };
  }, [todayAttendance, recentAttendance, attPartialByUser, members.length]);
  const attFilteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentAttendance
      .filter(r => attEmployeeFilter === 'all' || r.user_id === attEmployeeFilter)
      .filter(r => !q || (r.user_name || '').toLowerCase().includes(q))
      .filter(r => {
        if (attStatusFilter === 'all') return true;
        const info = describeAttendanceStatus(r);
        if (attStatusFilter === 'valid') return info.autoApproved;
        if (attStatusFilter === 'offsite') return Boolean(r.is_offsite);
        if (attStatusFilter === 'low_gps') {
          return r.geofence_status === 'gps_low_accuracy' || r.geofence_status === 'offline_no_gps';
        }
        if (attStatusFilter === 'wifi') return r.source === 'wifi_auto';
        if (attStatusFilter === 'manual') return r.source === 'manual' || r.source === 'admin_manual';
        return true;
      })
      .slice()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [recentAttendance, attEmployeeFilter, attStatusFilter, search]);
  const ATT_PAGE_SIZE = 20;
  const attTotalPages = Math.max(1, Math.ceil(attFilteredRecords.length / ATT_PAGE_SIZE));
  const attSafePage = Math.min(attPage, attTotalPages);
  const attPageRecords = attFilteredRecords.slice(
    (attSafePage - 1) * ATT_PAGE_SIZE,
    attSafePage * ATT_PAGE_SIZE,
  );
  const attDetailRecords = useMemo(() => {
    if (!attDetail) return [];
    return recentAttendance
      .filter(r => r.user_id === attDetail.userId && orgDateKey(r.timestamp, attTz) === attDetail.date)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, [attDetail, recentAttendance, attTz]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = members.filter(m => {
      const matchSearch =
        !q ||
        m.profile?.name?.toLowerCase().includes(q) ||
        m.position?.toLowerCase().includes(q) ||
        m.department?.toLowerCase().includes(q);
      const matchRole = roleFilter === 'all' || m.role === roleFilter;
      const att = todayAttendance.get(m.user_id);
      const isIn = att?.status === 'in';
      const matchAtt =
        attendanceFilter === 'all' ||
        (attendanceFilter === 'checked_in' && isIn) ||
        (attendanceFilter === 'not_checked_in' && !isIn);
      return matchSearch && matchRole && matchAtt;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'attendance') {
        const da = monthAttendanceStats.get(a.user_id)?.daysPresent ?? 0;
        const db = monthAttendanceStats.get(b.user_id)?.daysPresent ?? 0;
        return db - da;
      }
      if (sortBy === 'recent') {
        return new Date(b.last_active_at || 0).getTime() - new Date(a.last_active_at || 0).getTime();
      }
      return (a.profile?.name || '').localeCompare(b.profile?.name || '', 'id-ID');
    });
  }, [members, search, roleFilter, attendanceFilter, sortBy, todayAttendance, monthAttendanceStats]);

  const projectNameMap = useMemo(
    () => Object.fromEntries(projects.map(p => [p.id, p.name])),
    [projects],
  );

  const memberNameByUserId = useMemo(
    () =>
      Object.fromEntries(
        members
          .filter(m => m.profile?.name)
          .map(m => [m.user_id, m.profile!.name!]),
      ),
    [members],
  );

  const activeInvitations = useMemo(() => {
    const now = Date.now();
    return invitations.filter(inv => {
      if (inv.revoked_at) return false;
      if (inv.expires_at && new Date(inv.expires_at).getTime() <= now) return false;
      if (inv.max_uses >= 0 && inv.used_count >= inv.max_uses) return false;
      return true;
    });
  }, [invitations]);

  const handleRoleChange = async (memberId: string, role: string) => {
    if (!tenant?.id || !user?.id) return;
    if (demoActive) {
      showToast('Perubahan role tidak tersedia di mode demo', 'info');
      return;
    }
    try {
      const { undoActionId } = await changeMemberRole(memberId, role as 'manager' | 'worker', {
        orgId: tenant.id,
        actorId: user.id,
      });
      setSelectedMember(prev =>
        prev && prev.id === memberId ? { ...prev, role: role as MemberRole } : prev,
      );
      showToast('Role diperbarui', 'success');
      notifyUndoable('Role karyawan diperbarui', undoActionId);
      load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal', 'error');
    }
  };

  const handleRemove = async (memberId: string, skipConfirm = false): Promise<boolean> => {
    if (demoActive) {
      showToast('Hapus anggota tidak tersedia di mode demo', 'info');
      return false;
    }
    if (!skipConfirm && !confirm('Hapus anggota ini?')) return false;
    try {
      await removeMember(memberId);
      invalidateEntitlementCache();
      setSelectedMember(prev => (prev?.id === memberId ? null : prev));
      showToast('Anggota dinonaktifkan / dihapus', 'success');
      load();
      return true;
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal', 'error');
      return false;
    }
  };

  const handleRevokeInvitation = async (inv: InvitationRecord) => {
    if (!tenant?.id || demoActive) return;
    setRevokingInviteId(inv.id);
    try {
      await revokeInvitation(inv.id);
      void logAudit({
        orgId: tenant.id,
        actorId: user?.id ?? null,
        actorName: user?.name ?? null,
        action: 'invitation.revoked',
        targetType: 'invitation',
        targetId: inv.id,
        metadata: {
          invitation_id: inv.id,
          type: inv.type,
          email: inv.email,
          code: inv.code,
        },
      });
      showToast('Undangan dicabut', 'success');
      load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mencabut undangan', 'error');
    } finally {
      setRevokingInviteId(null);
    }
  };

  const tabs: { id: HrTab; label: string; show: boolean }[] = [
    { id: 'karyawan', label: 'Karyawan', show: true },
    { id: 'overview', label: 'Ringkasan', show: true },
    { id: 'absensi', label: 'Absensi', show: true },
    { id: 'payroll', label: 'Payroll', show: true },
    { id: 'laporan', label: 'Laporan', show: true },
    { id: 'requests', label: 'Join Requests', show: canInvite },
    { id: 'audit', label: 'Audit Log', show: isOwner },
    { id: 'access', label: 'Akses', show: isOwner },
  ];

  if (loading && !members.length) {
    return (
      <div className="min-h-screen bg-[#F4F7F5] flex items-center justify-center p-8">
        <Loader2 className="w-8 h-8 animate-spin text-[#059669]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7F5] pb-24 md:pb-12 text-[#0F172A]">
      <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
        {/* ─── MOBILE HEADER & KPI (TETAP RINGKAS) ─── */}
        <div className="md:hidden space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-black text-[#0F172A] flex items-center gap-2">
              <Users className="w-7 h-7 text-[#059669]" /> HR & Karyawan
            </h1>
            <p className="text-xs sm:text-sm text-[#5B6B7A]">{tenant?.name} · {members.length} anggota · {workers.length} karyawan lapangan</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={load} className="min-h-11 min-w-11 flex items-center justify-center border border-[#E5EAE8] bg-white rounded-xl hover:bg-slate-50 transition-colors" aria-label="Refresh">
              <RefreshCw className={`w-4 h-4 text-[#5B6B7A] ${loading ? 'animate-spin' : ''}`} />
            </button>
            {canInvite && (
              <button
                type="button"
                onClick={() => {
                  if (demoActive) {
                    showToast('Undang karyawan tidak tersedia di mode demo', 'info');
                    return;
                  }
                  setInviteOpen(true);
                }}
                className="min-h-11 flex items-center gap-2 px-4 py-2.5 bg-[#059669] hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm transition-colors"
              >
                <UserPlus className="w-4 h-4" /> Undang Karyawan
              </button>
            )}
          </div>
        </div>

        {/* Mobile RAB-style Gradient Hero + 2 Gradient Stat Cards */}
        <div className="space-y-3" data-testid="hr-rab-dashboard-mobile">
          <section
            className="relative overflow-hidden rounded-[20px] px-5 py-5 text-white"
            style={{
              background: 'linear-gradient(135deg, #064E3B 0%, #047857 52%, #059669 100%)',
              boxShadow: '0 10px 28px rgba(6, 78, 59, 0.22)',
            }}
          >
            <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-white/[0.08]" aria-hidden />
            <div className="pointer-events-none absolute -bottom-14 left-12 h-36 w-36 rounded-full bg-white/[0.06]" aria-hidden />
            <div className="relative flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold tracking-[0.08em] text-emerald-100/90 uppercase">
                  Kehadiran hari ini · {members.length} anggota terdaftar
                </p>
                <div className="mt-2 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-4xl sm:text-5xl font-black leading-none tabular-nums">
                    {checkedInToday}
                  </span>
                  <span className="text-xs sm:text-sm font-medium text-emerald-50/90">
                    dari {members.length} hadir hari ini
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('payroll')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold active:scale-95 transition-all backdrop-blur-xs"
                >
                  <Wallet className="w-4 h-4 text-emerald-200" />
                  <span>Payroll</span>
                </button>
                {canInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      if (demoActive) {
                        showToast('Undang karyawan tidak tersedia di mode demo', 'info');
                        return;
                      }
                      setInviteOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 rounded-full bg-white text-emerald-800 text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition-transform"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Undang</span>
                  </button>
                )}
              </div>
            </div>
            <div className="relative mt-5 h-1.5 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all"
                style={{ width: `${members.length > 0 ? Math.min(Math.round((checkedInToday / members.length) * 100), 100) : 0}%` }}
              />
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setTab('karyawan');
                setRoleFilter(roleFilter === 'worker' ? 'all' : 'worker');
                setAttendanceFilter('all');
              }}
              aria-pressed={tab === 'karyawan' && roleFilter === 'worker'}
              className="relative overflow-hidden rounded-[18px] p-4 text-left text-white transition-transform active:scale-[0.99]"
              style={{
                background: 'linear-gradient(135deg, #1E3A8A 0%, #1D4ED8 55%, #2563EB 100%)',
                boxShadow: '0 10px 24px rgba(30, 58, 138, 0.2)',
              }}
            >
              <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" aria-hidden />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-blue-100">
                  Karyawan &amp; Tim
                </span>
                <UserCheck className="w-4 h-4 text-blue-100" />
              </div>
              <div className="relative mt-1.5 text-3xl font-black tabular-nums">{members.length}</div>
              <div className="relative mt-1 text-xs font-medium text-blue-100/90">
                {workers.length} lapangan · {managers.length} manager
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTab(pendingBon.length > 0 || requests.length > 0 ? (requests.length > 0 ? 'requests' : 'payroll') : 'payroll')}
              className="relative overflow-hidden rounded-[18px] p-4 text-left text-white transition-transform active:scale-[0.99]"
              style={{
                background: 'linear-gradient(135deg, #4C1D95 0%, #7C3AED 55%, #A21CAF 100%)',
                boxShadow: '0 10px 24px rgba(76, 29, 149, 0.2)',
              }}
            >
              <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" aria-hidden />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-purple-100">
                  Payroll &amp; Pengajuan
                </span>
                <Wallet className="w-4 h-4 text-purple-100" />
              </div>
              <div className="relative mt-1.5 text-2xl sm:text-3xl font-black tabular-nums truncate">
                {formatCurrency(totalPayrollNet)}
              </div>
              <div className="relative mt-1 text-xs font-medium text-purple-100/90">
                {currentMonthPayroll.length} slip · {pendingBon.length} bon · {requests.length} join
              </div>
            </button>
          </div>
        </div>
        </div>

        {/* ─── DESKTOP EDITORIAL HERO (/app/rab style) ─── */}
        <div className="hidden md:block">
          <RabEditorialHero
            testId="hr-rab-dashboard"
            icon={Users}
            eyebrow="FROYEK · RUANG KERJA"
            title="HR & Karyawan"
            statusLabel={`${checkedInToday}/${members.length} hadir hari ini`}
            rightActions={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={load}
                  aria-label="Segarkan data HR"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5EAE8] bg-white text-[#5B6B7A] hover:bg-slate-50"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                {!demoActive && canInvite && (
                  <button
                    type="button"
                    onClick={() => setShowAiHrdModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE8] bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] shadow-2xs hover:bg-slate-50"
                  >
                    <Sparkles className="w-4 h-4 text-[#0A4D38]" />
                    <span>AI HRD</span>
                  </button>
                )}
                {canInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      if (demoActive) {
                        showToast('Undang karyawan tidak tersedia di mode demo', 'info');
                        return;
                      }
                      setInviteOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B5A42] hover:bg-[#0A3A2E] px-3.5 py-2 text-xs font-bold text-white shadow-xs"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Undang Karyawan</span>
                  </button>
                )}
              </div>
            }
            assistantOverline="MANAJEMEN SDM & PAYROLL"
            headline="Pantau tim, absensi & payroll."
            subtitle="Kelola kehadiran harian lapangan, persetujuan kasbon, slip gaji bulanan, serta kinerja seluruh anggota."
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              if (tab !== 'karyawan') setTab('karyawan');
            }}
            searchPlaceholder="Cari nama, jabatan, atau departemen..."
            onSubmitSearch={() => setTab('karyawan')}
            quickChips={[
              {
                label: `Hadir hari ini (${checkedInToday})`,
                onClick: () => {
                  setTab('karyawan');
                  setRoleFilter('all');
                  setAttendanceFilter('checked_in');
                },
              },
              {
                label: `Karyawan lapangan (${workers.length})`,
                onClick: () => {
                  setTab('karyawan');
                  setRoleFilter('worker');
                  setAttendanceFilter('all');
                },
              },
              {
                label: 'Payroll bulan ini',
                onClick: () => setTab('payroll'),
              },
              {
                label: 'Absensi',
                onClick: () => setTab('absensi'),
              },
            ]}
          />
        </div>

        {/* ─── BODY: Desktop 2-kolom ala /app/rab + Ikhtisar SDM ─── */}
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_310px] lg:gap-6 lg:items-start">
          <div className="min-w-0 space-y-5">
            <div className="hidden md:flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B6B7A] flex items-center gap-2">
                  <span className="inline-block h-[1px] w-4 bg-[#5B6B7A]" />
                  DIREKTORI SDM
                </p>
                <div className="mt-0.5 flex items-center gap-2.5">
                  <h2 className="text-xl font-black text-[#0F172A]">Tim &amp; Karyawan</h2>
                  <span className="rounded-full border border-[#E5EAE8] bg-white px-2.5 py-0.5 text-xs font-bold text-[#334155]">
                    {members.length}
                  </span>
                </div>
              </div>
              {canInvite && (
                <button
                  type="button"
                  onClick={() => {
                    if (demoActive) {
                      showToast('Undang karyawan tidak tersedia di mode demo', 'info');
                      return;
                    }
                    setInviteOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B5A42] hover:bg-[#0A3A2E] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Anggota baru</span>
                </button>
              )}
            </div>

        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {tabs.filter(t => t.show).map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-11 flex items-center px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap border transition-all ${tab === t.id
                  ? 'bg-[#059669] text-white border-[#059669] shadow-sm'
                  : 'bg-white text-[#5B6B7A] border-[#E5EAE8] hover:bg-slate-50'
                }`}
            >
              {t.label}
              {t.id === 'requests' && requests.length > 0 && (
                <span className="ml-1.5 px-2 py-0.5 bg-rose-500 text-white rounded-full text-[10px] font-bold">{requests.length}</span>
              )}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: 'Total Anggota', value: members.length, icon: Users, color: 'text-emerald-700 bg-emerald-50' },
                { label: 'Karyawan', value: workers.length, icon: Briefcase, color: 'text-emerald-700 bg-emerald-50' },
                { label: 'Manager', value: managers.length, icon: UserCheck, color: 'text-emerald-700 bg-emerald-50' },
                { label: 'Check-in Hari Ini', value: checkedInToday, icon: Clock, color: 'text-amber-700 bg-amber-50' },
                { label: 'Work Items Aktif', value: workItemCount, icon: CheckCircle2, color: 'text-sky-700 bg-sky-50' },
              ].map((kpi, i) => (
                <motion.div key={kpi.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                  className="bg-white rounded-2xl border border-[#E5EAE8] p-4 shadow-sm">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${kpi.color}`}>
                    <kpi.icon className="w-4 h-4" />
                  </div>
                  <div className="text-2xl font-black text-[#0F172A]">{kpi.value}</div>
                  <div className="text-xs text-[#5B6B7A]">{kpi.label}</div>
                </motion.div>
              ))}
            </div>

            {!demoActive && tenant?.id && (
              <TeamTodoBoard orgId={tenant.id} members={members} title="Todo Tim (Semua Proyek)" />
            )}

            <div className="grid md:grid-cols-2 gap-4">
              {canInvite && undoableActions.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#E5EAE8] p-5 md:col-span-2 shadow-sm">
                  <h3 className="font-bold text-[#0F172A] mb-3 text-sm">Aksi Terakhir (Undo)</h3>
                  <div className="space-y-2">
                    {undoableActions.map(a => (
                      <div key={a.id} className="flex items-center justify-between gap-2 text-sm border border-[#E5EAE8] rounded-xl px-3 py-2 bg-slate-50">
                        <div>
                          <div className="font-medium text-[#0F172A]">{actionTypeLabel(a.action_type)}</div>
                          <div className="text-xs text-[#5B6B7A]">{formatAuditTimestampId(a.created_at, tenant?.timezone)}</div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await undoReversibleAction(a.id, user!.id, user!.role);
                              showToast('Aksi dibatalkan', 'success');
                              load();
                            } catch (e) {
                              showToast(e instanceof Error ? e.message : 'Gagal undo', 'error');
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200"
                        >
                          Undo
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm">
                <h3 className="font-bold text-[#0F172A] mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#059669]" /> Absensi Hari Ini
                </h3>
                {todayAttendance.size === 0 ? (
                  <p className="text-sm text-[#5B6B7A]">Belum ada check-in hari ini. Karyawan dapat check-in dari aplikasi mobile.</p>
                ) : (
                  <div className="space-y-2">
                    {[...todayAttendance.entries()].slice(0, 6).map(([uid, info]) => (
                      <div key={uid} className="flex items-center justify-between text-sm py-2 border-b border-[#E5EAE8] last:border-0">
                        <span className="font-medium text-[#0F172A]">{info.name}</span>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${info.status === 'in' ? 'bg-emerald-50 text-[#059669]' : 'bg-slate-100 text-[#5B6B7A]'}`}>
                          {info.status === 'in' ? `Masuk ${info.checkIn}` : info.checkOut ? `Keluar ${info.checkOut}` : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm">
                <h3 className="font-bold text-[#0F172A] mb-3 flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#059669]" /> Laporan Harian Proyek
                </h3>
                {workerLogs.length === 0 ? (
                  <p className="text-sm text-[#5B6B7A]">Belum ada log pekerja di proyek. Catat di daily log proyek.</p>
                ) : (
                  <div className="space-y-2">
                    {workerLogs.slice(0, 5).map(log => (
                      <div key={log.id} className="text-sm py-2 border-b border-[#E5EAE8] last:border-0">
                        <div className="flex justify-between">
                          <span className="font-medium text-[#0F172A]">{projectNameMap[log.project_id] || 'Proyek'}</span>
                          <span className="text-xs text-[#5B6B7A]">{log.date}</span>
                        </div>
                        <div className="text-xs text-[#5B6B7A] mt-0.5">{log.workers_present} pekerja · {log.description?.slice(0, 60) || '—'}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {requests.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-amber-800">
                  <AlertCircle className="w-4 h-4" />
                  {requests.length} permintaan join menunggu persetujuan
                </div>
                <button type="button" onClick={() => setTab('requests')} className="text-sm font-bold text-amber-700">Review →</button>
              </div>
            )}
          </div>
        )}

        {tab === 'karyawan' && (
          <div className="space-y-4">
            {/* Toolbar ala RAB: Cari, Urutkan, Mode Kartu/Baris & Filter Pill */}
            <div className="bg-white rounded-2xl p-4 border border-[#E5EAE8] shadow-sm space-y-3">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5B6B7A]" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Cari nama, jabatan, atau departemen..."
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A] placeholder:text-[#8A99A6] focus:border-[#059669] focus:outline-none"
                  />
                </div>
                <div className="flex gap-2 shrink-0">
                  <div className="relative">
                    <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5B6B7A] pointer-events-none" />
                    <select
                      value={sortBy}
                      onChange={e => setSortBy(e.target.value as 'name' | 'attendance' | 'recent')}
                      className="h-11 pl-9 pr-4 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A] appearance-none focus:border-[#059669] focus:outline-none"
                    >
                      <option value="name">Nama A–Z</option>
                      <option value="attendance">Kehadiran Tertinggi</option>
                      <option value="recent">Aktif Terakhir</option>
                    </select>
                  </div>
                  <div className="flex bg-[#F4F7F5] border border-[#E5EAE8] p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setViewLayout('card')}
                      aria-label="Tampilan Kartu"
                      title="Kartu"
                      className={`p-2 min-h-9 min-w-9 rounded-lg flex items-center justify-center transition-colors ${
                        viewLayout === 'card' ? 'bg-white text-[#059669] shadow-xs' : 'text-[#5B6B7A] hover:text-[#0F172A]'
                      }`}
                    >
                      <Grid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewLayout('list')}
                      aria-label="Tampilan Tabel"
                      title="Tabel Ringkas"
                      className={`p-2 min-h-9 min-w-9 rounded-lg flex items-center justify-center transition-colors ${
                        viewLayout === 'list' ? 'bg-white text-[#059669] shadow-xs' : 'text-[#5B6B7A] hover:text-[#0F172A]'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {[
                  { id: 'all', label: 'Semua', count: members.length, active: roleFilter === 'all' && attendanceFilter === 'all', apply: () => { setRoleFilter('all'); setAttendanceFilter('all'); } },
                  { id: 'in', label: 'Hadir Hari Ini', count: checkedInToday, active: attendanceFilter === 'checked_in', apply: () => { setRoleFilter('all'); setAttendanceFilter(attendanceFilter === 'checked_in' ? 'all' : 'checked_in'); } },
                  { id: 'worker', label: 'Karyawan', count: workers.length, active: roleFilter === 'worker', apply: () => { setRoleFilter(roleFilter === 'worker' ? 'all' : 'worker'); setAttendanceFilter('all'); } },
                  { id: 'manager', label: 'Manager', count: managers.length, active: roleFilter === 'manager', apply: () => { setRoleFilter(roleFilter === 'manager' ? 'all' : 'manager'); setAttendanceFilter('all'); } },
                  { id: 'owner', label: 'Owner', count: members.filter(m => m.role === 'owner').length, active: roleFilter === 'owner', apply: () => { setRoleFilter(roleFilter === 'owner' ? 'all' : 'owner'); setAttendanceFilter('all'); } },
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={p.apply}
                    className={`flex items-center gap-2 h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${
                      p.active
                        ? 'bg-[#0F172A] text-white shadow-xs'
                        : 'bg-white border border-[#E5EAE8] text-[#5B6B7A] hover:bg-slate-50'
                    }`}
                  >
                    <span>{p.label}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[11px] ${p.active ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#5B6B7A]'}`}>
                      {p.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {viewLayout === 'card' ? (
              <div className="grid sm:grid-cols-2 gap-4">
                {filtered.map(m => {
                  const att = todayAttendance.get(m.user_id);
                  const comp = compByUser[m.user_id];
                  const monthAtt = monthAttendanceStats.get(m.user_id);
                  const daysPresent = monthAtt?.daysPresent ?? 0;
                  const attPct = Math.min(Math.round((daysPresent / 26) * 100), 100);
                  const userPendingBon = pendingBon.filter(b => b.user_id === m.user_id).length;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (demoActive) {
                          showToast('Detail karyawan tidak tersedia di mode demo', 'info');
                          return;
                        }
                        setSelectedMember(m);
                      }}
                      className="bg-white rounded-2xl border border-[#E5EAE8] p-4 hover:border-[#059669] hover:shadow-md transition-all text-left w-full shadow-sm flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start gap-3">
                          <div className="w-11 h-11 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-800 font-bold text-lg shrink-0">
                            {(m.profile?.name || '?')[0]?.toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-[#0F172A] truncate">{m.profile?.name || '—'}</div>
                            <div className="text-xs text-[#5B6B7A] truncate">{m.position || m.department || 'Belum ada jabatan'}</div>
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize ${roleBadge(m.role)}`}>{m.role}</span>
                              {att?.status === 'in' ? (
                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200">
                                  Hadir {att.checkIn}
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-[#5B6B7A]">
                                  Belum check-in
                                </span>
                              )}
                              {userPendingBon > 0 && (
                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                  {userPendingBon} bon
                                </span>
                              )}
                              {(monthAtt?.partialCount ?? 0) > 0 && (
                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                  {monthAtt!.partialCount} kurang jam
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-[#E5EAE8] space-y-2">
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <div className="text-[11px] text-[#5B6B7A]">Gaji / Upah</div>
                              <div className="font-bold text-[#0F172A] truncate">{formatSalaryLabel(comp)}</div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[#5B6B7A]">Hadir Bulan Ini</div>
                              <div className="font-bold text-[#0F172A]">{daysPresent} hari ({attPct}%)</div>
                            </div>
                          </div>
                          <div className="h-1.5 bg-[#F4F7F5] rounded-full overflow-hidden">
                            <div className="h-full bg-[#059669] rounded-full transition-all" style={{ width: `${attPct}%` }} />
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-[#5B6B7A]">
                        <span>Aktif: {lastSeenLabel(m.last_active_at)}</span>
                        <span className="text-[#059669] font-bold">Detail →</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E5EAE8] overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#E5EAE8] bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-[#5B6B7A]">
                        <th className="py-3 px-4">Karyawan</th>
                        <th className="py-3 px-3">Role</th>
                        <th className="py-3 px-3">Hari Ini</th>
                        <th className="py-3 px-3">Hadir (Bln)</th>
                        <th className="py-3 px-3">Gaji / Upah</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5EAE8]">
                      {filtered.map(m => {
                        const att = todayAttendance.get(m.user_id);
                        const comp = compByUser[m.user_id];
                        const monthAtt = monthAttendanceStats.get(m.user_id);
                        return (
                          <tr key={m.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4">
                              <div className="font-bold text-[#0F172A]">{m.profile?.name || '—'}</div>
                              <div className="text-xs text-[#5B6B7A]">{m.position || m.department || '—'}</div>
                            </td>
                            <td className="py-3 px-3">
                              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize ${roleBadge(m.role)}`}>{m.role}</span>
                            </td>
                            <td className="py-3 px-3 text-xs">
                              {att?.status === 'in' ? (
                                <span className="font-semibold text-[#059669]">Hadir {att.checkIn}</span>
                              ) : (
                                <span className="text-[#5B6B7A]">Belum check-in</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs font-semibold text-[#0F172A]">
                              {monthAtt?.daysPresent ?? 0} hari
                            </td>
                            <td className="py-3 px-3 text-xs font-semibold text-[#0F172A]">
                              {formatSalaryLabel(comp)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  if (demoActive) {
                                    showToast('Detail karyawan tidak tersedia di mode demo', 'info');
                                    return;
                                  }
                                  setSelectedMember(m);
                                }}
                                className="text-xs font-bold text-[#059669] hover:underline"
                              >
                                Detail →
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {filtered.length === 0 && (
              <div className="bg-white rounded-2xl border border-[#E5EAE8] p-12 text-center shadow-sm">
                <Users className="w-10 h-10 text-[#8A99A6] mx-auto mb-3" />
                <p className="text-[#5B6B7A]">Tidak ada karyawan yang sesuai filter.</p>
                {canInvite && (
                  <button type="button" onClick={() => setInviteOpen(true)} className="min-h-11 mt-3 text-[#059669] font-bold text-sm hover:underline">
                    Undang karyawan pertama →
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'absensi' && (
          <div className="space-y-4">
            {!demoActive && canInvite && tenant?.id && (
              <AttendanceSettingsPanel orgId={tenant.id} canEdit={canInvite} actorId={user?.id} />
            )}

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {[
                { label: 'Hadir hari ini', value: attKpi.presentToday, sub: `dari ${members.length} karyawan`, cls: 'text-emerald-700' },
                { label: 'Belum absen', value: attKpi.notYetToday, sub: 'hari ini', cls: 'text-slate-900' },
                { label: 'Di luar area', value: attKpi.offsite30, sub: 'check-in 35 hari', cls: 'text-rose-700' },
                { label: 'GPS lemah', value: attKpi.lowGps30, sub: 'check-in 35 hari', cls: 'text-amber-700' },
                { label: 'Jam kurang', value: attKpi.partialCount, sub: activeAttMonth ? formatDateId(`${activeAttMonth}-01`) : '—', cls: 'text-amber-800' },
              ].map(k => (
                <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4">
                  <div className={`text-2xl font-black tabular-nums ${k.cls}`}>{k.value}</div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5">{k.label}</div>
                  <div className="text-xs text-slate-600">{k.sub}</div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Matriks Kehadiran Bulanan</h3>
                  <p className="text-xs text-slate-600">
                    Ketuk sel untuk melihat jam masuk/keluar dan status verifikasi. Target {attendanceSettings?.hours_per_day ?? 8} jam/hari.
                  </p>
                </div>
                <select
                  value={activeAttMonth}
                  onChange={e => { setAttMonth(e.target.value); setAttDetail(null); }}
                  className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  aria-label="Pilih bulan absensi"
                >
                  {attMonthKeys.length === 0 && <option value="">Belum ada data</option>}
                  {attMonthKeys.map(k => (
                    <option key={k} value={k}>
                      {new Date(`${k}-01T12:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">H = hadir lengkap</span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900">K = jam kurang</span>
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800">L = di luar area</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">· = tidak ada data</span>
              </div>
              {members.length === 0 || !activeAttMonth ? (
                <p className="text-sm text-slate-600 py-6 text-center">Belum ada data kehadiran untuk ditampilkan.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50">
                        <th className="sticky left-0 z-10 bg-slate-50 text-left px-3 py-2 font-bold text-slate-700 min-w-[150px] border-b border-r border-slate-200">
                          Karyawan
                        </th>
                        {Array.from({ length: attDaysInMonth }, (_, i) => i + 1).map(d => (
                          <th key={d} className="w-8 min-w-8 text-center font-semibold text-slate-600 px-0.5 py-2 border-b border-slate-200">
                            {d}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {members.map(m => {
                        const dayMap = attDailyByUser.get(m.user_id);
                        return (
                          <tr key={m.id} className="border-t border-slate-100">
                            <td className="sticky left-0 z-10 bg-white px-3 py-1.5 border-r border-slate-200">
                              <div className="font-bold text-slate-800 truncate max-w-[140px]">{m.profile?.name || 'Karyawan'}</div>
                              <div className="text-[10px] text-slate-600">{m.role}</div>
                            </td>
                            {Array.from({ length: attDaysInMonth }, (_, i) => i + 1).map(d => {
                              const dateKey = `${activeAttMonth}-${String(d).padStart(2, '0')}`;
                              const summary = dayMap?.get(dateKey);
                              const dayRecs = attMonthRecords.filter(
                                r => r.user_id === m.user_id && orgDateKey(r.timestamp, attTz) === dateKey,
                              );
                              const checkInRec = dayRecs.find(r => r.type === 'check_in');
                              let code = '·';
                              let cls = 'text-slate-300';
                              let title = `${formatDateId(dateKey)}: tidak ada data`;
                              if (summary) {
                                if (checkInRec?.is_offsite) {
                                  code = 'L';
                                  cls = 'bg-rose-100 text-rose-800';
                                  title = `${formatDateId(dateKey)}: di luar area (${summary.hoursWorked}j)`;
                                } else if (summary.isPartial) {
                                  code = 'K';
                                  cls = 'bg-amber-100 text-amber-900';
                                  title = `${formatDateId(dateKey)}: jam kurang (${summary.hoursWorked}j)`;
                                } else {
                                  code = 'H';
                                  cls = 'bg-emerald-100 text-emerald-800';
                                  title = `${formatDateId(dateKey)}: hadir (${summary.hoursWorked}j)`;
                                }
                              }
                              const isSelected = attDetail?.userId === m.user_id && attDetail?.date === dateKey;
                              return (
                                <td key={d} className="p-0.5 text-center">
                                  <button
                                    type="button"
                                    disabled={dayRecs.length === 0}
                                    title={title}
                                    aria-label={title}
                                    onClick={() => setAttDetail({ userId: m.user_id, date: dateKey })}
                                    className={`w-7 h-7 rounded font-bold ${cls} ${isSelected ? 'ring-2 ring-emerald-500' : ''} disabled:cursor-default`}
                                  >
                                    {code}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {attDetail && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-slate-900">
                      {members.find(m => m.user_id === attDetail.userId)?.profile?.name || 'Karyawan'} · {formatDateId(attDetail.date)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAttDetail(null)}
                      className="text-xs font-bold text-slate-600 hover:underline"
                    >
                      Tutup
                    </button>
                  </div>
                  {attDetailRecords.length === 0 ? (
                    <div className="text-xs text-slate-600">Tidak ada catatan.</div>
                  ) : (
                    attDetailRecords.map(r => {
                      const info = describeAttendanceStatus(r);
                      return (
                        <div key={r.id} className="text-xs text-slate-700 flex flex-wrap items-center gap-2">
                          <span className="font-bold">
                            {r.type === 'check_in' ? 'Masuk' : 'Keluar'} {formatAttendanceTime(r.timestamp, attTz)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ATT_STATUS_TONE[info.tone]}`}>
                            {info.label}
                          </span>
                          {typeof r.location_accuracy === 'number' && (
                            <span>akurasi ±{Math.round(r.location_accuracy)} m</span>
                          )}
                          {typeof r.geofence_distance_m === 'number' && (
                            <span>jarak {r.geofence_distance_m} m</span>
                          )}
                          {r.project_name && <span>· {r.project_name}</span>}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {attPartialByUser.size > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
                <div className="font-bold text-amber-950 text-sm">
                  Hari dengan jam kerja kurang {activeAttMonth ? `(${formatDateId(`${activeAttMonth}-01`)})` : ''}
                </div>
                {[...attPartialByUser.entries()].map(([uid, days]) => {
                  const name = members.find(x => x.user_id === uid)?.profile?.name || 'Karyawan';
                  return (
                    <div key={uid} className="text-xs text-amber-950">
                      <div className="font-bold mb-1">{name} ({days.length} hari)</div>
                      <div className="grid sm:grid-cols-2 gap-1">
                        {days.map(d => (
                          <div key={d.date} className="ml-2 py-0.5">
                            <span className="font-semibold">{formatDateId(d.date)}</span>: {d.hoursWorked.toFixed(1)}j / {d.requiredHours}j
                            {d.checkIn && ` · masuk ${d.checkIn}`}
                            {d.checkOut && ` · keluar ${d.checkOut}`}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-slate-900 text-sm">Riwayat Absensi (35 hari)</div>
                  <div className="text-xs text-slate-600">
                    {attFilteredRecords.length} catatan · menampilkan {attPageRecords.length}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={attEmployeeFilter}
                    onChange={e => { setAttEmployeeFilter(e.target.value); setAttPage(1); }}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                    aria-label="Filter karyawan"
                  >
                    <option value="all">Semua karyawan</option>
                    {members.map(m => (
                      <option key={m.id} value={m.user_id}>{m.profile?.name || 'Karyawan'}</option>
                    ))}
                  </select>
                  <select
                    value={attStatusFilter}
                    onChange={e => { setAttStatusFilter(e.target.value as typeof attStatusFilter); setAttPage(1); }}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
                    aria-label="Filter status absensi"
                  >
                    <option value="all">Semua status</option>
                    <option value="valid">Sah otomatis</option>
                    <option value="offsite">Di luar area</option>
                    <option value="low_gps">GPS lemah</option>
                    <option value="wifi">WiFi kantor</option>
                    <option value="manual">Manual</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => downloadCsv(
                      `absensi-${activeAttMonth || 'riwayat'}.csv`,
                      [
                        ['Tanggal', 'Waktu', 'Nama', 'Tipe', 'Status', 'Proyek', 'Jarak (m)', 'Akurasi (m)', 'Sumber'],
                        ...attFilteredRecords.map(r => {
                          const info = describeAttendanceStatus(r);
                          return [
                            orgDateKey(r.timestamp, attTz),
                            formatAttendanceTime(r.timestamp, attTz),
                            r.user_name,
                            r.type === 'check_in' ? 'Masuk' : 'Keluar',
                            info.label,
                            r.project_name || '',
                            r.geofence_distance_m ?? '',
                            r.location_accuracy != null ? Math.round(r.location_accuracy) : '',
                            r.source || 'manual',
                          ];
                        }),
                      ],
                    )}
                    className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 hover:border-emerald-400"
                  >
                    Ekspor CSV
                  </button>
                </div>
              </div>
              {attFilteredRecords.length === 0 ? (
                <div className="p-8 text-center text-slate-600 text-sm">Tidak ada catatan absensi yang cocok.</div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100">
                    {attPageRecords.map(r => {
                      const info = describeAttendanceStatus(r);
                      return (
                        <div key={r.id} className="px-4 py-3 flex items-start justify-between gap-3 text-sm">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{r.user_name}</div>
                            <div className="text-xs text-slate-600">
                              {formatDateId(orgDateKey(r.timestamp, attTz))} · {formatAttendanceTime(r.timestamp, attTz)}
                              {r.project_name ? ` · ${r.project_name}` : ''}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className={`font-bold px-2 py-0.5 rounded-full ${ATT_STATUS_TONE[info.tone]}`}>
                                {info.label}
                              </span>
                              {typeof r.location_accuracy === 'number' && (
                                <span className="text-slate-600">akurasi ±{Math.round(r.location_accuracy)} m</span>
                              )}
                              {typeof r.geofence_distance_m === 'number' && (
                                <span className="text-slate-600">jarak {r.geofence_distance_m} m</span>
                              )}
                            </div>
                          </div>
                          <span className={`shrink-0 text-xs font-bold px-2 py-1 rounded-full ${r.type === 'check_in' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                            {r.type === 'check_in' ? 'Masuk' : 'Keluar'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="p-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-700">
                    <span>Halaman {attSafePage} dari {attTotalPages} ({attFilteredRecords.length} catatan)</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={attSafePage <= 1}
                        onClick={() => setAttPage(p => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40"
                      >
                        ← Sebelumnya
                      </button>
                      <button
                        type="button"
                        disabled={attSafePage >= attTotalPages}
                        onClick={() => setAttPage(p => Math.min(attTotalPages, p + 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40"
                      >
                        Berikutnya →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 font-bold text-slate-900 text-sm">Kehadiran dari Daily Log Proyek</div>
              {workerLogs.length === 0 ? (
                <div className="p-8 text-center text-slate-600 text-sm">Belum ada log pekerja.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="bg-slate-50 text-slate-600 text-left">
                      <tr>
                        <th className="p-3">Tanggal</th>
                        <th className="p-3">Proyek</th>
                        <th className="p-3">Pekerja</th>
                        <th className="p-3 hidden md:table-cell">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workerLogs.map(log => (
                        <tr key={log.id} className="border-t border-slate-100">
                          <td className="p-3 whitespace-nowrap">{formatDateId(log.date)}</td>
                          <td className="p-3">{projectNameMap[log.project_id] || '—'}</td>
                          <td className="p-3 font-semibold">{log.workers_present}</td>
                          <td className="p-3 hidden md:table-cell text-slate-600 truncate max-w-xs">{log.description || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'payroll' && (
          <div className="space-y-4">
            <div className="grid md:grid-cols-3 gap-4">
              {[
                {
                  label: 'Total Gaji Bulan Ini',
                  value: canInvite ? formatCurrency(totalPayrollNet) : '—',
                  sub: `${currentMonthPayroll.length} slip draft/final`,
                },
                {
                  label: 'Bon Pending',
                  value: String(pendingBon.length),
                  sub: pendingBon.length ? 'Perlu review' : 'Tidak ada pengajuan',
                },
                {
                  label: 'Karyawan dengan gaji',
                  value: String(compensation.length),
                  sub: 'Atur gaji pokok di bawah',
                },
              ].map(item => (
                <div key={item.label} className="bg-white rounded-2xl border border-slate-100 p-5">
                  <Wallet className="w-5 h-5 text-emerald-400 mb-2" />
                  <div className="text-2xl font-black text-slate-900">{item.value}</div>
                  <div className="font-semibold text-slate-700">{item.label}</div>
                  <div className="text-xs text-slate-600 mt-1">{item.sub}</div>
                </div>
              ))}
            </div>

            {canInvite && (
              <>
                {/* AI HRD Banner: Alur Saldo Manager Lapangan ➔ AI HRD Pilah & Konfirmasi ➔ Payout Rekening Mayar */}
                <div className="bg-gradient-to-r from-slate-900 via-rose-950 to-slate-900 border border-rose-500/30 rounded-2xl p-5 text-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 to-amber-500 flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/20">
                      <Bot className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-base text-white">AI HRD: Saldo Lapangan &amp; Payout Mayar</h4>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          Otomasi Mayar
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1 max-w-xl">
                        Manager HR lapangan mengirimkan saldo ➔ AI HRD menghitung, memilah potongan kasbon/lembur &amp; meminta konfirmasi kebenaran ➔ Cairkan langsung ke rekening karyawan dengan sistem Mayar.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (demoActive) {
                        showToast('AI HRD tidak tersedia di mode demo', 'info');
                        return;
                      }
                      setShowAiHrdModal(true);
                    }}
                    className="px-5 py-3 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-rose-950 flex items-center gap-2 shrink-0 transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Jalankan AI HRD Lapangan</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={payrollBusy}
                    onClick={async () => {
                      if (!tenant?.id) return;
                      if (demoActive) {
                        showToast('Generate payroll tidak tersedia di mode demo', 'info');
                        return;
                      }
                      setPayrollBusy(true);
                      try {
                        await generatePayrollForOrg(
                          tenant.id,
                          members.map(m => ({ id: m.id, user_id: m.user_id, role: m.role })),
                          undefined,
                          attendanceSettings?.hours_per_day ?? 8,
                        );
                        showToast('Payroll bulan ini di-generate', 'success');
                        load();
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : 'Gagal generate payroll', 'error');
                      } finally {
                        setPayrollBusy(false);
                      }
                    }}
                    className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold disabled:opacity-60"
                  >
                    {payrollBusy ? 'Memproses…' : 'Generate Payroll Bulan Ini'}
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
                  <div className="p-4 border-b border-slate-50 font-bold text-slate-800">Gaji Pokok Karyawan</div>
                  <div className="divide-y divide-slate-50">
                    {workers.map(w => {
                      const comp = compByUser[w.user_id];
                      const salaryType = salaryTypeDraft[w.id] ?? comp?.salary_type ?? 'monthly';
                      const defaultAmount = salaryType === 'daily'
                        ? (comp?.daily_rate || 0)
                        : (comp?.monthly_salary || 0);
                      return (
                        <div key={w.id} className="px-4 py-3 flex flex-wrap items-center gap-3 text-sm">
                          <span className="font-medium flex-1 min-w-[120px]">{w.profile?.name || '—'}</span>
                          <select
                            value={salaryType}
                            onChange={e => setSalaryTypeDraft({ ...salaryTypeDraft, [w.id]: e.target.value as 'daily' | 'monthly' })}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                          >
                            <option value="monthly">Bulanan</option>
                            <option value="daily">Harian</option>
                          </select>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder={String(defaultAmount)}
                            value={salaryDraft[w.id] ?? ''}
                            onChange={e => setSalaryDraft({ ...salaryDraft, [w.id]: e.target.value })}
                            className="w-36 px-3 py-1.5 rounded-lg border border-slate-200 text-sm"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              if (demoActive) {
                                showToast('Simpan gaji tidak tersedia di mode demo', 'info');
                                return;
                              }
                              const raw = salaryDraft[w.id] ?? String(defaultAmount);
                              const amount = Number(raw.replace(/\D/g, ''));
                              if (!amount) {
                                showToast(`Masukkan gaji ${salaryType === 'daily' ? 'harian' : 'bulanan'}`, 'error');
                                return;
                              }
                              try {
                                const { undoActionId } = await upsertCompensation({
                                  org_id: tenant!.id,
                                  member_id: w.id,
                                  user_id: w.user_id,
                                  salary_type: salaryType,
                                  monthly_salary: salaryType === 'monthly' ? amount : 0,
                                  daily_rate: salaryType === 'daily' ? amount : undefined,
                                }, user ? { actorId: user.id } : undefined);
                                showToast('Gaji disimpan', 'success');
                                notifyUndoable('Gaji pokok disimpan', undoActionId);
                                load();
                              } catch (e) {
                                showToast(e instanceof Error ? e.message : 'Gagal simpan', 'error');
                              }
                            }}
                            className="text-emerald-600 font-semibold text-xs"
                          >
                            Simpan
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
                  <div className="p-4 border-b border-slate-50 font-bold text-slate-800">Slip Gaji ({monthStartIso()})</div>
                  {currentMonthPayroll.length === 0 ? (
                    <div className="p-8 text-center text-slate-600 text-sm">Belum ada payroll. Set gaji pokok lalu generate.</div>
                  ) : (
                    <div className="divide-y divide-slate-50">
                      {currentMonthPayroll.map(p => (
                        <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <div className="font-medium">{p.profiles?.name || p.user_id.slice(0, 8)}</div>
                            <div className="text-xs text-slate-600">
                              {p.days_present} hari hadir · {formatCurrency(p.net_amount)}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            {p.status === 'draft' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const { undoActionId } = await updatePayrollStatus(p.id, 'approved', undefined, tenant && user ? { orgId: tenant.id, actorId: user.id } : undefined);
                                  showToast('Disetujui', 'success');
                                  notifyUndoable('Payroll disetujui', undoActionId);
                                  load();
                                }}
                                className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold"
                              >
                                Approve
                              </button>
                            )}
                            {p.status === 'approved' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const { undoActionId } = await updatePayrollStatus(p.id, 'paid', undefined, tenant && user ? { orgId: tenant.id, actorId: user.id } : undefined);
                                    showToast('Ditandai lunas', 'success');
                                    notifyUndoable('Payroll ditandai lunas', undoActionId);
                                    load();
                                  } catch (err: any) {
                                    showToast(err?.message || 'Gagal menandai lunas: posting jurnal gagal', 'error');
                                  }
                                }}
                                className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold"
                              >
                                Tandai Lunas
                              </button>
                            )}
                            <span className="text-xs capitalize text-slate-500">{p.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {pendingBon.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
                    <div className="p-4 border-b border-slate-50 font-bold text-slate-800">Pengajuan Bon</div>
                    <div className="divide-y divide-slate-50">
                      {pendingBon.map(b => (
                        <div key={b.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <div className="font-medium">{b.profiles?.name || 'Karyawan'}</div>
                            <div className="text-xs text-slate-600">{formatCurrency(b.amount)}{b.reason ? ` · ${b.reason}` : ''}</div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const { undoActionId } = await reviewBonRequest(b.id, 'approved', user!.id, undefined, tenant ? { orgId: tenant.id, actorId: user!.id } : undefined);
                                showToast('Bon disetujui', 'success');
                                notifyUndoable('Bon disetujui', undoActionId);
                                load();
                              }}
                              className="px-2 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const { undoActionId } = await reviewBonRequest(b.id, 'rejected', user!.id, 'Ditolak', tenant ? { orgId: tenant.id, actorId: user!.id } : undefined);
                                showToast('Bon ditolak', 'info');
                                notifyUndoable('Bon ditolak', undoActionId);
                                load();
                              }}
                              className="px-2 py-1 border rounded-lg text-xs"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {!canInvite && (
              <p className="text-sm text-slate-500">Hanya owner/manager yang dapat mengelola payroll.</p>
            )}
          </div>
        )}

        {tab === 'requests' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">Permintaan Bergabung</h3>
              {requests.map(r => (
                <div key={r.id} className="bg-white p-4 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">{r.profile?.name || r.user_id}</div>
                    {r.message && <p className="text-sm text-slate-500">{r.message}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={async () => { await approveJoinRequest(r.id); showToast('Disetujui', 'success'); load(); }} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button type="button" onClick={async () => { await rejectJoinRequest(r.id, 'Ditolak owner'); showToast('Ditolak', 'info'); load(); }} className="px-3 py-1.5 border rounded-lg text-xs flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))}
              {requests.length === 0 && <p className="text-sm text-slate-500">Tidak ada permintaan pending.</p>}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#0F172A]">Undangan Aktif ({activeInvitations.length})</h3>
              {activeInvitations.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada undangan aktif.</p>
              ) : (
                activeInvitations.map(inv => {
                  const typeLabel =
                    inv.type === 'link' ? 'Link Undangan' : inv.type === 'email' ? 'Undangan Email' : 'Kode Undangan';
                  const identifier =
                    inv.email || inv.code || (inv.token ? `Token …${inv.token.slice(-6)}` : inv.id.slice(0, 8));
                  const usageLabel =
                    inv.max_uses < 0 ? `${inv.used_count} dipakai (∞)` : `${inv.used_count}/${inv.max_uses} dipakai`;
                  const expiryLabel = inv.expires_at
                    ? `Berlaku s/d ${formatAuditTimestampId(inv.expires_at, tenant?.timezone)}`
                    : 'Tanpa kedaluwarsa';

                  return (
                    <div
                      key={inv.id}
                      className="bg-white p-4 rounded-xl border border-slate-100 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#0F172A]">{typeLabel}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${roleBadge(inv.role)}`}>
                            {inv.role}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1 truncate">
                          {identifier} · {usageLabel} · {expiryLabel}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={revokingInviteId === inv.id}
                        onClick={() => handleRevokeInvitation(inv)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        {revokingInviteId === inv.id ? 'Mencabut…' : 'Cabut'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs text-[#5B6B7A]">Menampilkan riwayat aktivitas organisasi</div>
              <button
                type="button"
                onClick={() => {
                  const csv = exportAuditCsv(audit);
                  const blob = new Blob([csv], { type: 'text/csv' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `audit_${tenant?.slug || 'org'}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="text-sm text-emerald-600 font-semibold hover:underline"
              >
                Export CSV
              </button>
            </div>
            {undoableActions.map(a => (
              <div key={a.id} className="bg-emerald-50 p-3 rounded-xl border border-emerald-100 text-sm flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#0F172A]">{actionTypeLabel(a.action_type)}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{formatAuditTimestampId(a.created_at, tenant?.timezone)}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await undoReversibleAction(a.id, user!.id, user!.role);
                      showToast('Aksi dibatalkan', 'success');
                      load();
                    } catch (e) {
                      showToast(e instanceof Error ? e.message : 'Gagal undo', 'error');
                    }
                  }}
                  className="px-2 py-1 text-xs font-bold text-emerald-700 border border-emerald-200 rounded-lg shrink-0"
                >
                  Undo
                </button>
              </div>
            ))}
            {audit.map(l => {
              const actionLower = l.action.toLowerCase();
              const badgeTone =
                actionLower.includes('delete') || actionLower.includes('remove') || actionLower.includes('revoke') || actionLower.includes('reject') || actionLower.includes('archive')
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : actionLower.includes('update') || actionLower.includes('role') || actionLower.includes('transfer')
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200';
              return (
                <div key={l.id} className="bg-white p-3.5 rounded-xl border border-slate-100 text-sm space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${badgeTone}`}>
                      {formatAuditActionLabel(l.action)}
                    </span>
                    <span className="text-xs text-[#5B6B7A]">
                      {formatAuditTimestampId(l.created_at, tenant?.timezone)}
                    </span>
                  </div>
                  <div className="text-xs sm:text-sm text-[#0F172A] font-medium">
                    {formatAuditSummary(l, memberNameByUserId)}
                  </div>
                </div>
              );
            })}
            {audit.length === 0 && undoableActions.length === 0 && (
              <div className="bg-white p-8 rounded-2xl border border-slate-100 text-center text-sm text-[#5B6B7A]">
                Belum ada aktivitas audit yang tercatat.
              </div>
            )}
          </div>
        )}

        {tab === 'access' && isOwner && (
          <div className="bg-white p-6 rounded-2xl border border-slate-100 space-y-4 max-w-lg">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={access.allow_join_request} onChange={e => setAccess({ ...access, allow_join_request: e.target.checked })} />
              Izinkan request join
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={access.is_public_discoverable} onChange={e => setAccess({ ...access, is_public_discoverable: e.target.checked })} />
              Tampilkan di public directory
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={access.allow_email_domain_signup} onChange={e => setAccess({ ...access, allow_email_domain_signup: e.target.checked })} />
              Auto-join by email domain
            </label>
            {access.allow_email_domain_signup && (
              <>
                <input value={access.allowed_email_domains} onChange={e => setAccess({ ...access, allowed_email_domains: e.target.value })} placeholder="domain.com, perusahaan.co.id" className="w-full px-4 py-2 rounded-xl border text-sm" />
                <select value={access.default_role_for_domain} onChange={e => setAccess({ ...access, default_role_for_domain: e.target.value })} className="w-full px-4 py-2 rounded-xl border text-sm">
                  <option value="worker">Default: Worker</option>
                  <option value="manager">Default: Manager</option>
                </select>
              </>
            )}
            <button
              type="button"
              onClick={async () => {
                if (demoActive) {
                  showToast('Pengaturan akses tidak tersedia di mode demo', 'info');
                  return;
                }
                const org = await loadOrgDetails(tenant!.id);
                const before = {
                  allow_join_request: org.allow_join_request,
                  allow_email_domain_signup: org.allow_email_domain_signup,
                  allowed_email_domains: org.allowed_email_domains,
                  default_role_for_domain: org.default_role_for_domain,
                  is_public_discoverable: org.is_public_discoverable,
                };
                const payload = {
                  ...access,
                  allowed_email_domains: access.allowed_email_domains.split(',').map(d => d.trim()).filter(Boolean),
                };
                await updateOrgAccessSettings(tenant!.id, payload);
                if (user?.id) {
                  const { recordReversibleAction } = await import('../services/undoService');
                  const action = await recordReversibleAction({
                    orgId: tenant!.id,
                    actorId: user.id,
                    actionType: 'org_access',
                    entityType: 'planner_organizations',
                    entityId: tenant!.id,
                    beforeState: before as Record<string, unknown>,
                    afterState: payload as Record<string, unknown>,
                  });
                  useUiStore.getState().showUndoToast('Pengaturan akses disimpan', action.id);
                }
                showToast('Pengaturan disimpan', 'success');
              }}
              className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold"
            >
              Simpan
            </button>
          </div>
        )}

        {!demoActive && inviteOpen && tenant && user && (
          <InviteMemberModal
            orgId={tenant.id}
            actorRole={user.role}
            activeMemberCount={members.length}
            onClose={() => setInviteOpen(false)}
            onCreated={load}
          />
        )}

        {tab === 'karyawan' && canInvite && (
          <button
            type="button"
            onClick={() => {
              if (demoActive) {
                showToast('Undang karyawan tidak tersedia di mode demo', 'info');
                return;
              }
              setInviteOpen(true);
            }}
            className="fixed bottom-24 md:bottom-8 right-6 z-40 w-14 h-14 bg-emerald-600 text-white rounded-full shadow-xl flex items-center justify-center hover:bg-emerald-700"
            aria-label="Tambah karyawan"
          >
            <UserPlus className="w-6 h-6" />
          </button>
        )}

        {tab === 'laporan' && (
          <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
            <h3 className="font-bold text-slate-800">Laporan HR</h3>
            <p className="text-sm text-slate-500">Export data absensi dan audit untuk arsip organisasi.</p>
            <div className="flex flex-wrap gap-3">
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    const csv = exportAuditCsv(audit);
                    const blob = new Blob([csv], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `audit_${tenant?.slug || 'org'}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-bold"
                >
                  Export Audit CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('absensi')}
                className="px-4 py-2 border border-slate-200 rounded-xl text-sm font-bold text-slate-700"
              >
                Lihat absensi lengkap
              </button>
            </div>
            <div className="text-sm text-slate-600">
              <div>Log harian proyek: {workerLogs.length} entri (30 hari)</div>
              <div>Work items aktif: {workItemCount}</div>
            </div>
          </div>
        )}
          </div>

          <div className="hidden lg:block sticky top-5">
            {(() => {
              const ownerCount = members.filter(m => m.role === 'owner').length;
              const totalCount = Math.max(members.length, 1);
              return (
                <RabEditorialAside
                  summaryTitle="Ikhtisar SDM & Payroll"
                  summarySubtitle="Total payroll net bulan ini"
                  totalLabel={formatCurrency(totalPayrollNet)}
                  parts={[
                    {
                      label: `Karyawan lapangan (${workers.length})`,
                      valueLabel: `${workers.length} orang`,
                      ratio: workers.length / totalCount,
                      color: '#237f62',
                    },
                    {
                      label: `Manager (${managers.length})`,
                      valueLabel: `${managers.length} orang`,
                      ratio: managers.length / totalCount,
                      color: '#9ec5ab',
                    },
                    {
                      label: `Owner & Pengelola (${ownerCount})`,
                      valueLabel: `${ownerCount} orang`,
                      ratio: ownerCount / totalCount,
                      color: '#e8b963',
                    },
                  ]}
                  summaryLinkLabel={pendingBon.length + requests.length > 0 ? `${pendingBon.length} bon · ${requests.length} join menunggu` : 'Kelola Payroll & Slip Gaji'}
                  onSummaryLink={() => setTab(requests.length > 0 ? 'requests' : 'payroll')}
                  shortcuts={[
                    {
                      label: 'Absensi Harian',
                      hint: `${checkedInToday} dari ${members.length} check-in hari ini`,
                      icon: Clock,
                      tone: 'green',
                      onClick: () => setTab('absensi'),
                    },
                    {
                      label: 'Payroll & Kasbon',
                      hint: `${currentMonthPayroll.length} slip · ${pendingBon.length} bon pending`,
                      icon: Wallet,
                      tone: 'blue',
                      onClick: () => setTab('payroll'),
                    },
                    {
                      label: 'Laporan Kinerja SDM',
                      hint: `${workerLogs.length} log lapangan (30 hari)`,
                      icon: Bot,
                      tone: 'purple',
                      onClick: () => setTab('laporan'),
                    },
                  ]}
                />
              );
            })()}
          </div>
        </div>

        {!demoActive && (
          <EmployeeDetailSheet
            member={selectedMember}
            orgId={tenant?.id || ''}
            open={!!selectedMember}
            canManage={canInvite}
            currentUserId={user?.id}
            currentUserRole={user?.role}
            canManageMembers={canInvite}
            compensation={selectedMember ? compByUser[selectedMember.user_id] : undefined}
            hoursPerDay={attendanceSettings?.hours_per_day ?? 8}
            onClose={() => setSelectedMember(null)}
            onUpdated={load}
            onRoleChange={handleRoleChange}
            onRemoveMember={memberId => handleRemove(memberId, true)}
          />
        )}

        {!demoActive && showAiHrdModal && (
          <AiHrdPayrollModal
            open={showAiHrdModal}
            onClose={() => setShowAiHrdModal(false)}
            orgId={tenant?.id || ''}
            actorId={user?.id || ''}
            members={members}
            attendanceRecords={monthAttendanceRecords}
            compensationList={compensation}
            bonRequests={bonRequests}
            onDisbursementCompleted={load}
          />
        )}
      </div>
    </div>
  );
}
