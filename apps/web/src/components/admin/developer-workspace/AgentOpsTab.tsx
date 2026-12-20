import { Activity, Coins, Database, ExternalLink, ShieldAlert } from 'lucide-react';
import type { ReadinessModule } from '../AdminHelicopterReadinessTab';
import AdminAgentAiPanel from '../AdminAgentAiPanel';
import DeveloperBackupAuditWidget from '../DeveloperBackupAuditWidget';
import { Card, SectionTitle } from './workspaceUi';

interface AgentOpsTabProps {
  module08?: ReadinessModule;
  onOpenDoc: (path: string, title: string, category: string) => void;
  onOpenBackupSettings?: () => void;
  onOpenAiIncidents?: () => void;
  onOpenAiUsage?: () => void;
}

export default function AgentOpsTab({
  module08,
  onOpenDoc,
  onOpenBackupSettings,
  onOpenAiIncidents,
  onOpenAiUsage,
}: AgentOpsTabProps) {
  const quickLinks = [
    {
      id: 'ai-usage',
      label: 'Pemakaian & Biaya AI',
      description: 'Pantau konsumsi token, biaya per fitur/agen, dan kuota tenant di tab Super Admin.',
      icon: Coins,
      onClick: onOpenAiUsage,
    },
    {
      id: 'ai-incidents',
      label: 'Laporan Kesalahan AI',
      description: 'Daftar insiden AI yang gagal/ditolak/dibatalkan beserta status backup otomatis.',
      icon: ShieldAlert,
      onClick: onOpenAiIncidents,
    },
    {
      id: 'backup-uji',
      label: 'Cadangan & Uji / Time Machine',
      description: 'Status backup, audit restore, dan pemulihan terverifikasi untuk data tenant.',
      icon: Database,
      onClick: onOpenBackupSettings,
    },
  ];

  return (
    <div className="space-y-5">
      <SectionTitle
        title="Monitor Agen AI & Operasional"
        subtitle="Semua telemetri AI, insiden, dan cadangan dalam satu zona. Gunakan kartu navigasi cepat untuk berpindah ke tab Super Admin terkait tanpa mencari-cari."
      />

      <div className="grid gap-3 md:grid-cols-3">
        {quickLinks.map((link) => {
          const Icon = link.icon;
          const disabled = !link.onClick;
          return (
            <button
              key={link.id}
              type="button"
              disabled={disabled}
              onClick={link.onClick}
              className={`rounded-2xl border p-4 text-left transition ${
                disabled
                  ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                  : 'border-slate-200 bg-white text-slate-900 shadow-sm hover:border-slate-500 hover:shadow'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon className="h-5 w-5" aria-hidden="true" />
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <p className="mt-2 text-sm font-bold">{link.label}</p>
              <p className="mt-1 text-xs leading-relaxed opacity-80">{link.description}</p>
              <p className="mt-2 text-[11px] font-semibold opacity-70">
                {disabled ? 'Navigasi cepat tersedia dari halaman Super Admin.' : 'Buka di tab Super Admin →'}
              </p>
            </button>
          );
        })}
      </div>

      <Card className="border-slate-200">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Telemetri live agen AI</p>
        </div>
        <div className="mt-3 -mx-1 overflow-x-auto">
          <AdminAgentAiPanel module08={module08} onOpenDoc={onOpenDoc} />
        </div>
      </Card>

      <div>
        <DeveloperBackupAuditWidget
          onOpenBackupSettings={onOpenBackupSettings}
          onOpenAiIncidents={onOpenAiIncidents}
        />
      </div>
    </div>
  );
}
