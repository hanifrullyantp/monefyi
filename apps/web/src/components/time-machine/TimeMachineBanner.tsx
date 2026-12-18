import { Clock, GitCompare, X } from 'lucide-react';
import { useTimeMachineStore } from '../../store/timeMachineStore';

export default function TimeMachineBanner({ previewLabel }: { previewLabel?: string }) {
  const { active, displayTimestampLabel, setShowDiffModal, exitTimeMachine } = useTimeMachineStore();
  const effectiveActive = active || Boolean(previewLabel);
  const label = previewLabel || displayTimestampLabel;

  if (!effectiveActive) return null;

  return (
    <div
      role="status"
      data-testid="time-machine-banner"
      className="bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
    >
      <div className="flex items-center gap-2 font-medium">
        <Clock className="w-4 h-4 text-amber-700 shrink-0" />
        <span>
          Anda melihat data per <strong>{label}</strong>. Mode lihat saja. Tidak ada yang berubah.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowDiffModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 transition-colors"
        >
          <GitCompare className="w-3.5 h-3.5" />
          Bandingkan dengan sekarang
        </button>
        <button
          type="button"
          onClick={exitTimeMachine}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold hover:bg-amber-800 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
          Kembali ke data sekarang
        </button>
      </div>
    </div>
  );
}
