import React from 'react';
import { AlertTriangle, Clock, CheckCircle, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatTanggal } from '../utils/format';

const Notifikasi: React.FC = () => {
  const { notifikasi, bacaNotifikasi, bacaSemuaNotifikasi } = useApp();

  const markAllRead = () => {
    bacaSemuaNotifikasi();
  };

  const urgent = notifikasi.filter(n => n.tipe === 'urgent');
  const warning = notifikasi.filter(n => n.tipe === 'warning');
  const info = notifikasi.filter(n => n.tipe === 'info');

  const iconMap = {
    urgent: <AlertTriangle size={18} className="text-red-500" />,
    warning: <Clock size={18} className="text-yellow-500" />,
    info: <CheckCircle size={18} className="text-green-500" />,
  };

  const bgMap = {
    urgent: 'border-red-200 bg-red-50/30',
    warning: 'border-yellow-200 bg-yellow-50/30',
    info: 'border-green-200 bg-green-50/30',
  };

  const renderGroup = (title: string, items: typeof notifikasi) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h3 className="font-bold text-sm text-gray-600 uppercase tracking-wide">{title}</h3>
        {items.map(n => (
          <div key={n.id} className={`flex items-start gap-3 p-4 rounded-2xl border-2 transition-all ${bgMap[n.tipe]} ${n.dibaca ? 'opacity-60' : ''}`}>
            <div className="mt-0.5">{iconMap[n.tipe]}</div>
            <div className="flex-1">
              <p className={`text-sm ${n.dibaca ? 'text-gray-500' : 'text-gray-800 font-medium'}`}>{n.pesan}</p>
              <p className="text-xs text-gray-400 mt-1">{formatTanggal(n.tanggal)}</p>
            </div>
            {!n.dibaca && (
              <button onClick={() => bacaNotifikasi(n.id)} className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 bg-white rounded-lg px-2 py-1 border border-gray-200 flex-shrink-0">
                <Check size={12} /> Tandai Baca
              </button>
            )}
            {n.dibaca && <span className="text-xs text-gray-300 flex-shrink-0">✓ Dibaca</span>}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg md:text-xl font-black text-gray-900">🔔 Notifikasi</h1>
          <p className="text-gray-500 text-sm">{notifikasi.filter(n => !n.dibaca).length} notifikasi belum dibaca</p>
        </div>
        <button onClick={markAllRead} className="px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50">
          Tandai Semua Dibaca
        </button>
      </div>

      <div className="space-y-5">
        {renderGroup('🔴 Urgent — Perlu Tindakan Segera', urgent)}
        {renderGroup('🟡 Perhatian', warning)}
        {renderGroup('🟢 Informasi', info)}
        {notifikasi.length === 0 && (
          <div className="text-center py-16">
            <CheckCircle size={48} className="text-green-400 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">Tidak ada notifikasi</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Notifikasi;
