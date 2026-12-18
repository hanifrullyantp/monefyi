import { X, GitCompare } from 'lucide-react';
import { useTimeMachineStore } from '../../store/timeMachineStore';

export default function TimeMachineDiffModal() {
  const { active, showDiffModal, setShowDiffModal, diff, displayTimestampLabel, snapshot } =
    useTimeMachineStore();

  if (!active || !showDiffModal) return null;

  const changedRows = (diff?.tables ?? []).filter(
    (t) => t.added > 0 || t.modified > 0 || t.deleted > 0,
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden text-slate-900">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-emerald-700" />
            <div>
              <h3 className="font-bold text-base">Perbandingan Data: {displayTimestampLabel} vs Sekarang</h3>
              <p className="text-xs text-slate-600">{diff?.plainSummaryId || 'Ringkasan perbedaan data.'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowDiffModal(false)}
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600"
            aria-label="Tutup perbandingan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-xs text-emerald-800">Ditambah setelah waktu ini</div>
              <div className="text-xl font-bold text-emerald-900">{diff?.totalAdded ?? 0}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-xs text-amber-800">Berubah</div>
              <div className="text-xl font-bold text-amber-900">{diff?.totalModified ?? 0}</div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <div className="text-xs text-rose-800">Dihapus setelah waktu ini</div>
              <div className="text-xl font-bold text-rose-900">{diff?.totalDeleted ?? 0}</div>
            </div>
          </div>

          {changedRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Tidak ada perbedaan antara data pada waktu yang dibuka dan kondisi sekarang.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase text-left">
                  <tr>
                    <th className="p-3">Bagian Data</th>
                    <th className="p-3 text-right">Waktu Itu</th>
                    <th className="p-3 text-right">Sekarang</th>
                    <th className="p-3 text-right">+ Baru</th>
                    <th className="p-3 text-right">~ Ubah</th>
                    <th className="p-3 text-right">- Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {changedRows.map((row) => (
                    <tr key={row.tableName}>
                      <td className="p-3 font-medium text-slate-900">{row.displayLabel}</td>
                      <td className="p-3 text-right">{row.snapshotCount}</td>
                      <td className="p-3 text-right">{row.currentCount}</td>
                      <td className="p-3 text-right text-emerald-700 font-semibold">{row.added}</td>
                      <td className="p-3 text-right text-amber-700 font-semibold">{row.modified}</td>
                      <td className="p-3 text-right text-rose-700 font-semibold">{row.deleted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="text-xs text-slate-500 border border-slate-200 rounded-xl p-3 bg-slate-50">
            <summary className="cursor-pointer font-semibold text-slate-700">Detail teknis snapshot</summary>
            <div className="mt-2 space-y-1 font-mono break-all">
              <div>ID Snapshot: {snapshot?.id || '-'}</div>
              <div>Checksum SHA-256: {snapshot?.checksum || '-'}</div>
              <div>Total baris tersimpan: {snapshot?.total_baris ?? 0}</div>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
