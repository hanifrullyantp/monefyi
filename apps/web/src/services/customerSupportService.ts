import { cariPengetahuanAplikasi } from '@agent-core/appKnowledgeSearch';

export const ADMIN_CS_WHATSAPP_NUMBER = '6282112345163';
export const ADMIN_CS_WHATSAPP_DISPLAY = '082112345163';

export interface CSMessage {
  id: string;
  sender: 'user' | 'cs';
  text: string;
  timestamp: Date;
  suggestedActions?: {
    label: string;
    action: 'ask' | 'link_whatsapp' | 'link_upgrade' | 'navigate' | 'escalate_telegram';
    payload: string;
  }[];
}

export const CS_AGENT_PROFILE = {
  name: 'Mbak Esti',
  title: 'Customer Concierge & Support Froyek',
  avatar: '👩‍💼',
  badge: 'Orang Rumah Froyek',
  status: 'Online Siap Membantu',
  greeting:
    'Halo Mas/Mbak! Saya Esti dari Froyek. Anggap aja rumah sendiri ya 😊 Mau tanya seputar akun/password, cara pakai aplikasi, pengelolaan proyek, atau paket langganan? Esti siap pandu santai sampai beres!',
};

export const POPULAR_CS_QUESTIONS = [
  'Bagaimana cara ganti password?',
  'Cara kirim PDF penawaran berlogo sendiri?',
  'Apa bedanya paket Standard vs Pro?',
  'Bagaimana cara undang mandor & tim lapangan?',
  'Hubungkan saya ke WhatsApp Support',
];

export function getCustomerSupportReply(
  query: string,
  options?: { allowEstimatorInfo?: boolean },
): {
  text: string;
  suggestedActions?: {
    label: string;
    action: 'ask' | 'link_whatsapp' | 'link_upgrade' | 'navigate' | 'escalate_telegram';
    payload: string;
  }[];
} {
  const q = query.toLowerCase().trim();
  const allowEstimatorInfo = options?.allowEstimatorInfo ?? false;

  // Rute cepat Estimator saat belum berlisensi (menjaga agar menu & info Estimator tidak bocor)
  if (!allowEstimatorInfo && /\b(pdf|penawaran|estimator|rab|hitung hpp|survei|quotation)\b/i.test(q)) {
    return {
      text: `Di Froyek, Mas/Mbak bisa menyusun rencana anggaran biaya (RAP), memantau progres & jadwal Gantt proyek, serta mengekspor laporan ke PDF atau Excel langsung dari halaman Proyek.\n\n💡 *Tips:* Mas/Mbak bisa atur warna brand perusahaan sendiri di menu **Pengaturan ➔ Organisasi**!`,
      suggestedActions: [
        { label: 'Buka Daftar Proyek', action: 'navigate', payload: '/app?tab=projects' },
        { label: 'Atur Logo & Warna Brand', action: 'navigate', payload: '/app?tab=settings&st=organisasi' },
      ],
    };
  }

  // Pencarian tunggal ke Basis Pengetahuan Aplikasi (sama dengan GM AI)
  const kbResult = cariPengetahuanAplikasi(query, { allowEstimatorInfo, limit: 2 });

  if (kbResult.found && kbResult.matches.length > 0) {
    const primary = kbResult.matches[0].entry;
    const stepsText = primary.steps.map((s, idx) => `${idx + 1}. ${s}`).join('\n');
    const isWa = primary.id === 'kb-cs-whatsapp';

    const suggestedActions: CSMessage['suggestedActions'] = [
      {
        label: `Buka ${primary.domain}`,
        action: 'navigate',
        payload: primary.route,
      },
      {
        label: `💬 Hubungi Admin CS (${ADMIN_CS_WHATSAPP_DISPLAY})`,
        action: 'link_whatsapp',
        payload: `https://wa.me/${ADMIN_CS_WHATSAPP_NUMBER}?text=${encodeURIComponent(`Halo Admin CS Froyek, saya butuh bantuan: ${query}`)}`,
      },
    ];

    if (isWa) {
      return {
        text: `${primary.summary}\n\n${stepsText}\n\n_${kbResult.sourceCitation}_`,
        suggestedActions: [suggestedActions[1]],
      };
    }

    return {
      text: `**${primary.title}**\n\n${primary.summary}\n\n${stepsText}\n\n_${kbResult.sourceCitation}_`,
      suggestedActions,
    };
  }

  // Fallback jujur jika pertanyaan asing
  return {
    text: `Maaf ya Mas/Mbak, Esti belum begitu menangkap maksud pertanyaan Anda soal: *"${query}"*.\n\nBiar ga salah paham, apakah maksud Mas/Mbak salah satu dari topik berikut ini?\n\n1. **Akun & Akses:** Cara ganti password, lupa login, atau tambah anggota tim.\n2. **Proyek & Laporan:** Cara kelola jadwal, RAP, atau unduh laporan PDF/Excel.\n3. **Paket & Pembayaran:** Info upgrade Froyek Pro atau kendala tagihan.\n\nAtau Mas/Mbak bisa langsung hubungi **Admin CS kami di WhatsApp ${ADMIN_CS_WHATSAPP_DISPLAY}** via tombol di bawah ya!`,
    suggestedActions: [
      { label: '🔑 Cara Ganti Password', action: 'ask', payload: 'Bagaimana cara ganti password?' },
      ...(allowEstimatorInfo
        ? [{ label: '📄 Cara Buat RAB & PDF', action: 'ask' as const, payload: 'Cara bikin PDF penawaran berlogo sendiri?' }]
        : [{ label: '📁 Lihat Daftar Proyek', action: 'navigate' as const, payload: '/app?tab=projects' }]),
      { label: '🚀 Info Upgrade Paket Pro', action: 'ask', payload: 'Apa bedanya paket Standard vs Pro?' },
      { label: `💬 Hubungi Admin CS (${ADMIN_CS_WHATSAPP_DISPLAY})`, action: 'link_whatsapp', payload: `https://wa.me/${ADMIN_CS_WHATSAPP_NUMBER}?text=Halo%20Admin%20CS%20Froyek,%20saya%20mau%20tanya:%20${encodeURIComponent(query)}` },
    ],
  };
}
