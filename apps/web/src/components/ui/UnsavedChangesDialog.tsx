import { Loader2 } from 'lucide-react';

interface Props {
  open: boolean;
  title?: string;
  message?: string;
  saving?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export default function UnsavedChangesDialog({
  open,
  title = 'Perubahan belum disimpan',
  message = 'Ada perubahan yang belum disimpan. Simpan sebelum keluar?',
  saving = false,
  onSave,
  onDiscard,
  onCancel,
}: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]"
        aria-label="Tutup"
        onClick={onCancel}
      />
      <div className="relative bg-white rounded-[20px] shadow-[0_16px_48px_-12px_rgba(15,23,42,.28)] border border-[#E5EAE8] max-w-md w-full p-6 space-y-4">
        <div>
          <h3 className="text-lg font-extrabold text-[#162B23]">{title}</h3>
          <p className="text-sm text-[#5B6B7A] mt-1">{message}</p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5EAE8] text-sm font-semibold text-[#5B6B7A] hover:bg-[#FAFCFB] disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onDiscard}
            disabled={saving}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50"
          >
            Buang perubahan
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#157F5F] text-white text-sm font-bold hover:bg-[#11694F] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Simpan & keluar
          </button>
        </div>
      </div>
    </div>
  );
}
