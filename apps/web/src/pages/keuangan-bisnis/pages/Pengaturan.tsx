import React, { useState } from 'react';
import { Save, Building2, Bell, Shield, Database, Moon, Sun, LayoutGrid, FileCode2, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';

const Pengaturan: React.FC = () => {
  const { addToast, darkMode, toggleDarkMode, density, setDensity, setActivePage, businessName } = useApp();
  const [bisnisForm, setBisnisForm] = useState({
    nama_bisnis: businessName,
    tagline: 'Kelola. Analisa. Berkembang.',
    alamat: 'Jl. Raya Bisnis No. 88, Jakarta Selatan',
    telepon: '0812-3456-7890',
    email: 'info@froyek.id',
    npwp: '12.345.678.9-012.345',
  });

  const [alertForm, setAlertForm] = useState({
    kas_minimum: '5000000',
    piutang_alert_hari: '7',
    hutang_alert_hari: '7',
    stok_alert: true,
    prabayar_alert: true,
  });

  const handleSaveBisnis = (e: React.FormEvent) => {
    e.preventDefault();
    addToast('success', 'Profil bisnis berhasil disimpan');
  };

  const handleSaveAlert = (e: React.FormEvent) => {
    e.preventDefault();
    addToast('success', 'Pengaturan notifikasi berhasil disimpan');
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg md:text-xl font-black text-gray-900">⚙️ Pengaturan</h1>
        <p className="text-gray-500 text-sm">Konfigurasi profil bisnis dan preferensi aplikasi</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Profil Bisnis */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Building2 size={20} className="text-blue-600" />
            </div>
            <h2 className="font-bold text-gray-800">Profil Bisnis</h2>
          </div>
          <form onSubmit={handleSaveBisnis} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Nama Bisnis</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={bisnisForm.nama_bisnis} onChange={e => setBisnisForm(f => ({ ...f, nama_bisnis: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Tagline</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={bisnisForm.tagline} onChange={e => setBisnisForm(f => ({ ...f, tagline: e.target.value }))} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Alamat</label>
              <textarea className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm h-20 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={bisnisForm.alamat} onChange={e => setBisnisForm(f => ({ ...f, alamat: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Telepon</label>
                <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={bisnisForm.telepon} onChange={e => setBisnisForm(f => ({ ...f, telepon: e.target.value }))} />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Email</label>
                <input type="email" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={bisnisForm.email} onChange={e => setBisnisForm(f => ({ ...f, email: e.target.value }))} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">NPWP</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={bisnisForm.npwp} onChange={e => setBisnisForm(f => ({ ...f, npwp: e.target.value }))} />
            </div>
            <button type="submit" className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#1E3A5F] text-white rounded-xl text-sm font-semibold hover:bg-[#16304f]">
              <Save size={16} /> Simpan Profil
            </button>
          </form>
        </div>

        {/* Pengaturan Tampilan & Alert */}
        <div className="space-y-4">
          {/* Density Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 bg-emerald-50 rounded-lg flex items-center justify-center">
                <LayoutGrid size={18} className="text-emerald-600" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-gray-800">Kepadatan Informasi</h2>
                <p className="text-[11px] text-gray-500">Atur ukuran tampilan agar data lebih banyak terlihat.</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['compact', 'Compact', '13px · data padat'],
                ['comfortable', 'Standar', '15px · seimbang'],
                ['large', 'Besar', '16px · mudah dibaca'],
              ] as const).map(([value, label, hint]) => (
                <button
                  key={value}
                  onClick={() => { setDensity(value); addToast('success', `Kepadatan diatur ke ${label}`); }}
                  className={`p-3 rounded-xl border-2 text-left transition-all ${density === value ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 hover:border-slate-300'}`}
                >
                  <p className={`text-xs font-black ${density === value ? 'text-emerald-700' : 'text-slate-700'}`}>{label}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">{hint}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Docs shortcut */}
          <button
            onClick={() => setActivePage('docs')}
            className="w-full text-left bg-slate-900 rounded-2xl p-4 flex items-center justify-between hover:bg-slate-800 transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-emerald-500/15 rounded-lg flex items-center justify-center">
                <FileCode2 size={18} className="text-emerald-400" />
              </div>
              <div>
                <p className="font-black text-white text-sm">Dokumentasi & Wiring</p>
                <p className="text-[11px] text-slate-400">Panduan integrasi Froyek ke aplikasi existing</p>
              </div>
            </div>
            <ArrowRight size={16} className="text-slate-500" />
          </button>

          {/* Dark Mode Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
                  {darkMode ? <Moon size={20} className="text-indigo-600" /> : <Sun size={20} className="text-indigo-600" />}
                </div>
                <div>
                  <h2 className="font-bold text-gray-800">Mode Tampilan</h2>
                  <p className="text-xs text-gray-500">Pilih tema antarmuka aplikasi</p>
                </div>
              </div>
              <button 
                onClick={toggleDarkMode}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs transition-all
                  ${darkMode ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                {darkMode ? '🌙 Mode Gelap' : '☀️ Mode Terang'}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 bg-yellow-100 rounded-xl flex items-center justify-center">
                <Bell size={20} className="text-yellow-600" />
              </div>
              <h2 className="font-bold text-gray-800">Pengaturan Notifikasi</h2>
            </div>
            <form onSubmit={handleSaveAlert} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Batas Minimum Kas Bisnis (Rp)</label>
                <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={alertForm.kas_minimum} onChange={e => setAlertForm(f => ({ ...f, kas_minimum: e.target.value }))} />
                <p className="text-xs text-gray-400 mt-1">Alert jika saldo kas di bawah nilai ini</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Alert Piutang (hari)</label>
                  <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={alertForm.piutang_alert_hari} onChange={e => setAlertForm(f => ({ ...f, piutang_alert_hari: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">Alert Hutang (hari)</label>
                  <input type="number" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={alertForm.hutang_alert_hari} onChange={e => setAlertForm(f => ({ ...f, hutang_alert_hari: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-3 cursor-pointer">
                  <div className={`w-12 h-6 rounded-full transition-colors relative ${alertForm.stok_alert ? 'bg-blue-500' : 'bg-gray-200'}`}
                    onClick={() => setAlertForm(f => ({ ...f, stok_alert: !f.stok_alert }))}>
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow ${alertForm.stok_alert ? 'translate-x-7' : 'translate-x-1'}`} />
                  </div>
                  <span className="text-sm font-medium text-gray-700">Alert Stok Minimum</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer">
                  <div className={`w-12 h-6 rounded-full transition-colors relative ${alertForm.prabayar_alert ? 'bg-blue-500' : 'bg-gray-200'}`}
                    onClick={() => setAlertForm(f => ({ ...f, prabayar_alert: !f.prabayar_alert }))}>
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow ${alertForm.prabayar_alert ? 'translate-x-7' : 'translate-x-1'}`} />
                  </div>
                  <span className="text-sm font-medium text-gray-700">Alert Pra Bayar Hampir Habis</span>
                </label>
              </div>
              <button type="submit" className="w-full flex items-center justify-center gap-2 py-2.5 bg-yellow-500 text-white rounded-xl text-sm font-semibold hover:bg-yellow-600">
                <Save size={16} /> Simpan Pengaturan Alert
              </button>
            </form>
          </div>

          {/* Info Keamanan */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center">
                <Shield size={20} className="text-green-600" />
              </div>
              <h2 className="font-bold text-gray-800">Keamanan & Backup</h2>
            </div>
            <div className="space-y-3">
              <button onClick={() => addToast('success', 'Data berhasil di-backup')} className="w-full flex items-center justify-center gap-2 py-2.5 bg-green-100 text-green-700 rounded-xl text-sm font-semibold hover:bg-green-200">
                <Database size={16} /> Backup Data Sekarang
              </button>
              <div className="text-xs text-gray-400 text-center">Data disimpan secara lokal di browser Anda</div>
            </div>
          </div>

          {/* Info Versi */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-5 text-white">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 bg-[#FFD700] rounded-xl flex items-center justify-center">
                <span className="text-[#0F172A] font-black text-lg">F</span>
              </div>
              <div>
                <p className="font-black">Froyek</p>
                <p className="text-blue-200 text-xs">Kelola. Analisa. Berkembang.</p>
              </div>
            </div>
            <div className="space-y-1 text-sm text-blue-200">
              <p>Versi: 2.0.0</p>
              <p>Modul: Business Intelligence & ERP</p>
              <p>Stack: React + Tailwind CSS + Recharts</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Pengaturan;
