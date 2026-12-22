import { useEffect, useMemo, useState } from 'react';
import AttendanceSettingsPanel from './AttendanceSettingsPanel';
import {
  computeDailySummaries,
  describeAttendanceStatus,
  formatAttendanceTime,
  getOrgAttendanceForMonth,
  getPartialDays,
  type AttendanceRecord,
} from '../../services/attendanceService';
import type { DailyLog } from '../../services/dailyLogService';
import type { OrgMember } from '../../types/onboarding';
import { showToast } from '../../store/uiStore';

type TodayAttendanceMap = Map<
  string,
  { name: string; checkIn?: string; checkOut?: string; status: 'in' | 'out' | 'none' }
>;

type Props = {
  orgId: string;
  canInvite: boolean;
  demoActive: boolean;
  timeZone?: string;
  actorId?: string;
  hoursPerDay: number;
  members: OrgMember[];
  todayAttendance: TodayAttendanceMap;
  recentAttendance: AttendanceRecord[];
  workerLogs: DailyLog[];
  projectNameMap: Record<string, string>;
};

function formatDateId(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('id-ID', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(Date.UTC(y, m - 1, 1, 12)).toLocaleDateString('id-ID', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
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

function monthKeyOffset(baseMonthKey: string, offset: number): string {
  const [y, m] = baseMonthKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m - 1) - offset, 1, 12));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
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

export default function AttendanceMonthlyTab({
  orgId,
  canInvite,
  demoActive,
  timeZone,
  actorId,
  hoursPerDay,
  members,
  todayAttendance,
  recentAttendance,
  workerLogs,
  projectNameMap,
}: Props) {
  const attTz = timeZone;
  const [attMonth, setAttMonth] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState<'all' | 'valid' | 'offsite' | 'low_gps' | 'wifi' | 'manual'>('all');
  const [attEmployeeFilter, setAttEmployeeFilter] = useState<string>('all');
  const [attPage, setAttPage] = useState(1);
  const [attDetail, setAttDetail] = useState<{ userId: string; date: string } | null>(null);
  const [monthRecords, setMonthRecords] = useState<AttendanceRecord[]>([]);
  const [monthLoading, setMonthLoading] = useState(false);

  const attMonthKeys = useMemo(() => {
    const currentKey = orgDateKey(new Date().toISOString(), attTz).slice(0, 7);
    return Array.from({ length: 12 }, (_, i) => monthKeyOffset(currentKey, i));
  }, [attTz]);
  const activeAttMonth = attMonth || attMonthKeys[0] || '';

  useEffect(() => {
    let cancelled = false;
    if (!orgId || !activeAttMonth || demoActive) {
      setMonthRecords([]);
      setMonthLoading(false);
      return;
    }
    setMonthLoading(true);
    getOrgAttendanceForMonth(orgId, activeAttMonth, attTz || 'Asia/Jakarta')
      .then(records => {
        if (!cancelled) setMonthRecords(records);
      })
      .catch(e => {
        if (!cancelled) {
          setMonthRecords([]);
          showToast(e instanceof Error ? e.message : 'Gagal memuat absensi bulanan', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setMonthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, activeAttMonth, attTz, demoActive]);

  const attMonthRecords = useMemo(
    () => monthRecords.filter(r => orgDateKey(r.timestamp, attTz).slice(0, 7) === activeAttMonth),
    [monthRecords, activeAttMonth, attTz],
  );
  const attDaysInMonth = useMemo(() => {
    if (!activeAttMonth) return 0;
    const [y, m] = activeAttMonth.split('-').map(Number);
    return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 0;
  }, [activeAttMonth]);
  const attDailyByUser = useMemo(() => {
    const map = new Map<string, Map<string, { hoursWorked: number; isComplete: boolean; isPartial: boolean; checkIn?: string; checkOut?: string }>>();
    for (const m of members) {
      const recs = attMonthRecords.filter(r => r.user_id === m.user_id);
      const summaries = computeDailySummaries(recs, hoursPerDay, new Date(), attTz);
      map.set(m.user_id, new Map(summaries.map(s => [s.date, s])));
    }
    return map;
  }, [members, attMonthRecords, hoursPerDay, attTz]);
  const attPartialByUser = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getPartialDays>>();
    for (const m of members) {
      const recs = attMonthRecords.filter(r => r.user_id === m.user_id);
      const partial = getPartialDays(recs, hoursPerDay, new Date(), attTz);
      if (partial.length) map.set(m.user_id, partial);
    }
    return map;
  }, [members, attMonthRecords, hoursPerDay, attTz]);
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
    return attMonthRecords
      .filter(r => orgDateKey(r.timestamp, attTz).slice(0, 7) === activeAttMonth)
      .filter(r => attEmployeeFilter === 'all' || r.user_id === attEmployeeFilter)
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
  }, [attMonthRecords, activeAttMonth, attEmployeeFilter, attStatusFilter, attTz]);
  const ATT_PAGE_SIZE = 20;
  const attTotalPages = Math.max(1, Math.ceil(attFilteredRecords.length / ATT_PAGE_SIZE));
  const attSafePage = Math.min(attPage, attTotalPages);
  const attPageRecords = attFilteredRecords.slice(
    (attSafePage - 1) * ATT_PAGE_SIZE,
    attSafePage * ATT_PAGE_SIZE,
  );
  const attDetailRecords = useMemo(() => {
    if (!attDetail) return [];
    return attMonthRecords
      .filter(r => r.user_id === attDetail.userId && orgDateKey(r.timestamp, attTz) === attDetail.date)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, [attDetail, attMonthRecords, attTz]);

  return (
    <div className="space-y-4">
      {!demoActive && canInvite && orgId && (
        <AttendanceSettingsPanel orgId={orgId} canEdit={canInvite} actorId={actorId} />
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Hadir hari ini', value: attKpi.presentToday, sub: `dari ${members.length} karyawan`, cls: 'text-emerald-700' },
          { label: 'Belum absen', value: attKpi.notYetToday, sub: 'hari ini', cls: 'text-slate-900' },
          { label: 'Di luar area', value: attKpi.offsite30, sub: 'check-in 35 hari', cls: 'text-rose-700' },
          { label: 'GPS lemah', value: attKpi.lowGps30, sub: 'check-in 35 hari', cls: 'text-amber-700' },
          { label: 'Jam kurang', value: attKpi.partialCount, sub: activeAttMonth ? formatMonthLabel(activeAttMonth) : '—', cls: 'text-amber-800' },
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
              Ketuk sel untuk melihat jam masuk/keluar dan status verifikasi. Target {hoursPerDay} jam/hari.
            </p>
          </div>
          <select
            value={activeAttMonth}
            onChange={e => { setAttMonth(e.target.value); setAttDetail(null); }}
            className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
            aria-label="Pilih bulan absensi"
          >
            {attMonthKeys.map(k => (
              <option key={k} value={k}>
                {formatMonthLabel(k)}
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
            Hari dengan jam kerja kurang {activeAttMonth ? `(${formatMonthLabel(activeAttMonth)})` : ''}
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
            <div className="font-bold text-slate-900 text-sm">Riwayat Absensi ({formatMonthLabel(activeAttMonth)})</div>
            <div className="text-xs text-slate-600">
              {monthLoading ? 'Memuat...' : `${attFilteredRecords.length} catatan · menampilkan ${attPageRecords.length}`}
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
          <div className="p-8 text-center text-slate-600 text-sm">
            {monthLoading ? 'Memuat catatan absensi...' : 'Tidak ada catatan absensi yang cocok.'}
          </div>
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
  );
}
