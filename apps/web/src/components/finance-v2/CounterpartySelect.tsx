import React, { useState } from 'react';
import {
  counterpartyKindLabel,
  createExternalCounterparty,
  type CounterpartyKind,
  type CounterpartyOption,
} from '../../services/financeV2/counterpartyService';

interface Props {
  orgId: string;
  options: CounterpartyOption[];
  value: string;
  onChange: (party: CounterpartyOption | null) => void;
  onExternalCreated?: (created: CounterpartyOption) => void;
  label?: string;
  required?: boolean;
  className?: string;
}

const KIND_ORDER: CounterpartyKind[] = [
  'karyawan',
  'proyek',
  'pelanggan',
  'vendor',
  'pemilik',
  'pihak_luar',
];

/**
 * Dropdown wajib memilih subjek/counterparty dari daftar resmi.
 * Opsi "Lainnya (pihak luar)" membuka form singkat 1x pembuatan counterparty baru.
 */
export default function CounterpartySelect({
  orgId,
  options,
  value,
  onChange,
  onExternalCreated,
  label = 'Subjek (Counterparty)',
  required = true,
  className = '',
}: Props) {
  const [addingExternal, setAddingExternal] = useState(false);
  const [extName, setExtName] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const grouped = KIND_ORDER.map((kind) => ({
    kind,
    label: counterpartyKindLabel(kind),
    items: options.filter((o) => o.kind === kind),
  })).filter((g) => g.items.length > 0);

  const handleSelectChange = (raw: string) => {
    setErr(null);
    if (raw === '__new_external__') {
      setAddingExternal(true);
      onChange(null);
      return;
    }
    setAddingExternal(false);
    const found = options.find((o) => o.id === raw) || null;
    onChange(found);
  };

  const handleCreateExternal = async () => {
    const trimmed = extName.trim();
    if (!trimmed) {
      setErr('Nama pihak luar wajib diisi.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const created = await createExternalCounterparty(orgId, trimmed);
      setAddingExternal(false);
      setExtName('');
      onExternalCreated?.(created);
      onChange(created);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal membuat pihak luar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={className}>
      {label && (
        <label className="block text-sm font-semibold text-gray-700 mb-1">
          {label} {required && <span className="text-rose-600">*</span>}
        </label>
      )}
      <select
        required={required && !addingExternal}
        value={addingExternal ? '__new_external__' : value}
        onChange={(e) => handleSelectChange(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
      >
        <option value="">-- Pilih Subjek --</option>
        {grouped.map((g) => (
          <optgroup key={g.kind} label={g.label}>
            {g.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.displayName}{item.needsReview ? ' (Perlu Tinjau)' : ''}
              </option>
            ))}
          </optgroup>
        ))}
        <option value="__new_external__">+ Lainnya (pihak luar)</option>
      </select>

      {addingExternal && (
        <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-950">
            Buat Counterparty Baru (Pihak Luar) — bisa dipilih ulang untuk transaksi berikutnya
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={extName}
              onChange={(e) => setExtName(e.target.value)}
              placeholder="Nama pihak luar / toko / vendor"
              className="flex-1 border border-amber-300 bg-white rounded-lg px-2.5 py-1.5 text-sm"
            />
            <button
              type="button"
              disabled={saving}
              onClick={handleCreateExternal}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pihak'}
            </button>
            <button
              type="button"
              onClick={() => { setAddingExternal(false); setErr(null); }}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600"
            >
              Batal
            </button>
          </div>
          {err && <p className="text-xs text-rose-700 font-medium">{err}</p>}
        </div>
      )}
    </div>
  );
}
