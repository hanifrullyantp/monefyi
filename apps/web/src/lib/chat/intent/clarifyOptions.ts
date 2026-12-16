import type { ChatPromptOptionsBlock } from '@/lib/chat/chatBlocks';
import { sanitizeUntrustedData } from '@/services/chatCommandEngine';

export interface ClarifyContextInput {
  domainOrTarget?: string | null;
  message?: string;
}

export function buildDomainClarifyBlock(input: ClarifyContextInput): ChatPromptOptionsBlock {
  const key = String(input.domainOrTarget ?? '').toLowerCase();
  const safeHint = sanitizeUntrustedData(input.message ?? '', 60);

  if (key === 'hutang' || key === 'piutang' || key === 'keuangan' || key === 'realisasi' || key === 'pemasukan' || key === 'kas') {
    return {
      v: 1,
      type: 'pertanyaan_dengan_tombol',
      question: 'Tindakan keuangan mana yang Anda maksud?',
      options: [
        { id: 'opt-data', label: 'Lihat data keuangan', prompt: 'Tampilkan posisi kas, piutang, dan hutang aktif', variant: 'primary' },
        { id: 'opt-catat', label: 'Catat pengeluaran / DP', prompt: safeHint ? `Catat pengeluaran ${safeHint}` : 'Cara mencatat realisasi pengeluaran' },
        { id: 'opt-cara', label: 'Cara memakai fitur keuangan', prompt: 'Bagaimana cara menggunakan menu Keuangan Bisnis di Froyek?' },
      ],
    };
  }

  if (key === 'estimator') {
    return {
      v: 1,
      type: 'pertanyaan_dengan_tombol',
      question: 'Maksud Anda terkait Estimator yang mana?',
      options: [
        { id: 'opt-data', label: 'Lihat daftar Estimator', prompt: 'Ada estimasi apa aja dan total penawaran + profitnya brp?', variant: 'primary' },
        { id: 'opt-catat', label: 'Catat / tambah item penawaran', prompt: safeHint ? `Masukkan ke Estimator: ${safeHint}` : 'Bagaimana cara menambah item Estimator?' },
        { id: 'opt-cara', label: 'Cara memakai Estimator', prompt: 'Bagaimana cara membuat dan mengekspor penawaran di Estimator?' },
      ],
    };
  }

  if (key === 'sdm' || key === 'absensi' || key === 'kasbon') {
    return {
      v: 1,
      type: 'pertanyaan_dengan_tombol',
      question: 'Data SDM atau absensi mana yang Anda maksud?',
      options: [
        { id: 'opt-data', label: 'Lihat data absensi & tim', prompt: 'Cek absensi dan kasbon tim hari ini', variant: 'primary' },
        { id: 'opt-catat', label: 'Catat tugas tim', prompt: safeHint ? `Buatkan tugas ${safeHint}` : 'Buatkan tugas kerja baru' },
        { id: 'opt-cara', label: 'Cara memakai modul SDM', prompt: 'Bagaimana cara mencatat absensi dan kasbon pekerja di Froyek?' },
      ],
    };
  }

  if (key === 'stok' || key === 'master' || key === 'pricelist') {
    return {
      v: 1,
      type: 'pertanyaan_dengan_tombol',
      question: 'Data stok atau pricelist mana yang Anda maksud?',
      options: [
        { id: 'opt-data', label: 'Lihat stok gudang', prompt: 'Cek stok gudang sekarang', variant: 'primary' },
        { id: 'opt-catat', label: 'Catat belanja material', prompt: safeHint ? `Catat biaya pembelian ${safeHint}` : 'Cara mencatat belanja material proyek' },
        { id: 'opt-cara', label: 'Cara mengelola material', prompt: 'Bagaimana cara mengelola stok dan pricelist material di Froyek?' },
      ],
    };
  }

  return {
    v: 1,
    type: 'pertanyaan_dengan_tombol',
    question: 'Pilih tindakan yang paling dekat:',
    options: [
      { id: 'opt-data', label: 'Lihat data proyek', prompt: 'Tampilkan ringkasan dan status proyek aktif', variant: 'primary' },
      { id: 'opt-catat', label: 'Catat pengeluaran / tugas', prompt: safeHint ? `Catat pengeluaran ${safeHint}` : 'Bagaimana cara mencatat realisasi pengeluaran?' },
      { id: 'opt-cara', label: 'Cara memakai Froyek', prompt: 'Kamu bisa bantu apa saja di Froyek?' },
    ],
  };
}
