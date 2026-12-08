import React, { useState } from 'react';
import {
  BookOpen, Code2, KeyRound, Radio, Bot,
  CheckCircle2, Copy, Check, ArrowRight, Layers, ShieldCheck, Server
} from 'lucide-react';
import { cn } from '../utils/cn';

type DocTab = 'overview' | 'ai' | 'embed' | 'react' | 'api' | 'auth' | 'events' | 'checklist';

const tabs: { id: DocTab; label: string; icon: React.ElementType }[] = [
  { id: 'overview', label: 'Ringkasan', icon: BookOpen },
  { id: 'ai', label: 'AI Agent', icon: Bot },
  { id: 'embed', label: 'Embed Iframe', icon: Layers },
  { id: 'react', label: 'React Module', icon: Code2 },
  { id: 'api', label: 'REST / Data', icon: Server },
  { id: 'auth', label: 'Auth & Tenant', icon: KeyRound },
  { id: 'events', label: 'Events / Webhook', icon: Radio },
  { id: 'checklist', label: 'Checklist Wiring', icon: CheckCircle2 },
];

const CodeBlock = ({ title, code }: { title: string; code: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-900 shadow-sm">
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10 bg-white/[0.03]">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{title}</span>
        <button onClick={copy} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 hover:text-emerald-400 transition-colors">
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Tersalin' : 'Salin'}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[11px] leading-relaxed text-slate-200 font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const Section = ({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) => (
  <section className="space-y-2.5">
    <div>
      <h3 className="text-sm font-black text-slate-900">{title}</h3>
      {desc && <p className="text-[11px] text-slate-500 leading-relaxed mt-0.5">{desc}</p>}
    </div>
    {children}
  </section>
);

const InfoCard = ({ icon: Icon, title, body, tone = 'emerald' }: { icon: React.ElementType; title: string; body: string; tone?: string }) => (
  <div className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-sm">
    <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center mb-2',
      tone === 'emerald' ? 'bg-emerald-50 text-emerald-600' : tone === 'blue' ? 'bg-blue-50 text-blue-600' : 'bg-amber-50 text-amber-600')}>
      <Icon size={14} />
    </div>
    <p className="text-[11px] font-black text-slate-800 uppercase tracking-wide">{title}</p>
    <p className="text-[11px] text-slate-500 leading-relaxed mt-1">{body}</p>
  </div>
);

const Dokumentasi: React.FC = () => {
  const [tab, setTab] = useState<DocTab>('overview');

  return (
    <div className="space-y-4 max-w-[1100px]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-900 uppercase tracking-tight">Dokumentasi & Wiring</h1>
          <p className="text-[11px] text-slate-500">Panduan integrasi modul keuangan <strong>Froyek</strong> ke aplikasi yang sudah berjalan.</p>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg w-fit">
          <ShieldCheck size={12} /> v2.0 · Multi-tenant ready
        </div>
      </div>

      <div className="flex gap-1 bg-slate-100 rounded-xl p-1 overflow-x-auto no-scrollbar">
        {tabs.map(t => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={cn('flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all',
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>
              <Icon size={13} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5">
            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide mb-1">Froyek sebagai Fitur Keuangan Bisnis</h2>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Froyek adalah modul <em>Finance & Business Intelligence</em> yang dapat ditempelkan ke aplikasi apa pun
              (ERP, POS, aplikasi proyek, portal klien) sebagai menu “Keuangan”. Semua modul membaca satu sumber data
              yang sama sehingga neraca, laporan, budgeting, dan pajak selalu konsisten.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
              <InfoCard icon={Layers} title="3 opsi wiring" body="Iframe (paling cepat), React module (paling terintegrasi), atau REST bridge (headless)." />
              <InfoCard icon={KeyRound} title="Tenant isolation" body="Satu deployment melayani banyak bisnis lewat business_id dan JWT claim." tone="blue" />
              <InfoCard icon={Radio} title="Event driven" body="Host app dapat bereaksi saat transaksi dibuat, tagihan dibayar, atau project ditutup." tone="amber" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <h3 className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2.5">Cakupan Modul</h3>
              <div className="space-y-1.5">
                {[
                  ['Dashboard & Neraca', 'Auto-balance, drill-down per akun'],
                  ['Transaksi', 'Grid Excel-like, import/export, quick input'],
                  ['Kas & Akun', 'Kas bisnis, kas proyek, transfer, tutup project'],
                  ['Aset', 'Stok, properti + penyusutan, pra bayar'],
                  ['Piutang & Hutang', 'Jatuh tempo, pelunasan, cicilan'],
                  ['Budgeting', 'Anggaran vs realisasi + template'],
                  ['Tax Center', 'PPh final/21/23/4(2), laporan, pricelist jasa'],
                  ['Analisa Usaha', 'Business plan, proyeksi, evaluasi, rekomendasi'],
                  ['Laporan', 'Laba rugi, neraca, arus kas, per project, investor'],
                ].map(([t, d]) => (
                  <div key={t} className="flex items-start gap-2">
                    <CheckCircle2 size={12} className="text-emerald-500 mt-0.5 shrink-0" />
                    <p className="text-[11px] text-slate-600"><span className="font-bold text-slate-800">{t}</span> — {d}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-slate-900 rounded-2xl p-4 text-white">
              <h3 className="text-[11px] font-black uppercase tracking-widest text-emerald-400 mb-2.5">Arsitektur Integrasi</h3>
              <pre className="text-[10.5px] leading-relaxed text-slate-300 font-mono overflow-x-auto">{`Host App (Froyek client)
  │  JWT + business_id
  ▼
Froyek Shell  ──► Finance Module (React)
  │                   │
  │           Browser Store (state)
  │                   │
  └──► REST Bridge / BFF  ──► Database
                          (PostgreSQL)
        ▲
        └── Webhooks / events → Host App`}</pre>
              <p className="text-[10.5px] text-slate-400 leading-relaxed mt-3">
                Jika host sudah punya tabel keuangan sendiri, gunakan <strong className="text-white">adapter</strong> pada
                lapisan bridge. Kontrak di halaman ini tidak berubah — hanya implementasi penyimpanannya.
              </p>
            </div>
          </div>

          <Section title="Nama & Branding" desc="Gunakan nama Froyek secara konsisten pada menu host app.">
            <CodeBlock title="menu.json" code={`{
  "key": "finance",
  "label": "Keuangan",
  "icon": "wallet",
  "children": [
    { "key": "finance.dashboard", "label": "Dashboard Keuangan", "path": "/finance" },
    { "key": "finance.transactions", "label": "Transaksi", "path": "/finance/transactions" },
    { "key": "finance.reports", "label": "Laporan", "path": "/finance/reports" }
  ]
}`} />
          </Section>
        </div>
      )}

      {tab === 'ai' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5">
            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide mb-1">Integrasi Froyek AI Utama</h2>
            <p className="text-[12px] text-slate-600 leading-relaxed">
              Seluruh pengetahuan dan kemampuan analisa modul Keuangan Bisnis (neraca F1, kas, piutang, hutang, budget opex, stok/aset, estimasi PPh Final 0,5%, dan skor kesehatan) kini terintegrasi langsung ke <strong>Chat AI Utama Froyek</strong> (<code className="bg-slate-100 px-1 rounded">openChat</code> &amp; <code className="bg-slate-100 px-1 rounded">chatCommandEngine.ts</code>) serta basis pengetahuan aplikasi tunggal (<code className="bg-slate-100 px-1 rounded">appKnowledgeSearch.ts</code>). Tidak ada lagi widget AI terpisah di pojok kanan bawah.
            </p>
          </div>

          <Section title="Daftar perintah agent" desc="Bahasa Indonesia natural; nominal menerima bentuk seperti 500rb, 5,5jt, 2m.">
            <CodeBlock title="command matrix" code={`READ
  ringkasan | kas | piutang | hutang | stok | budget | laba | pajak | proyek | neraca

ANALYZE
  analisa keuangan | cek kesehatan | apa yang salah | rekomendasi | audit

WRITE (butuh konfirmasi)
  catat pengeluaran 500rb listrik dari kas utama
  catat pemasukan 25jt termin project dari kas utama
  buat anggaran sewa kantor 3jt
  realisasi gaji 10jt dari kas utama
  catat piutang PT Maju 15jt tempo 2026-03-01
  catat hutang supplier semen 8jt tempo 2026-03-05

NAVIGASI
  buka laporan | buka transaksi | buka budget | buka pajak`} />
          </Section>

          <Section title="Kontrak tool untuk host (opsional)" desc="Bila host ingin memakai LLM sendiri, gunakan agent sebagai tool yang deterministik.">
            <CodeBlock title="agent tool schema" code={`{
  "name": "froyek_finance_agent",
  "description": "Baca, analisa, dan tulis data keuangan Froyek",
  "parameters": {
    "type": "object",
    "properties": {
      "command": { "type": "string", "description": "perintah natural, mis. catat pengeluaran 500rb listrik" },
      "confirm": { "type": "boolean", "description": "false = hanya rencana (dry-run)" }
    },
    "required": ["command"]
  }
}`} />
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Dry-run mengembalikan <code className="bg-slate-100 px-1 rounded">AgentReply</code> berisi ringkasan
              baris data + rencana aksi. Dengan <code className="bg-slate-100 px-1 rounded">confirm: true</code>,
              host meneruskan perintah ke endpoint tulis resmi sehingga aturan double-entry tetap dijalankan server.
            </p>
          </Section>

          <Section title="Batas keamanan yang disarankan">
            <ul className="space-y-1.5 text-[11px] text-slate-600">
              {[
                'Agent hanya menampilkan data tenant aktif (business_id dari JWT).',
                'Semua write ditampilkan sebagai rencana + tombol Jalankan; tidak ada auto-post tanpa konfirmasi.',
                'Transaksi hasil agent diberi penanda created_by = "Froyek Agent" untuk audit.',
                'Nominal negatif / melebihi saldo ditandai peringatan merah sebelum eksekusi.',
                'Agent tidak dapat menutup project, menghapus data, atau mengubah pajak tanpa alur khusus.',
              ].map(x => <li key={x} className="flex items-start gap-2"><CheckCircle2 size={12} className="text-emerald-500 mt-0.5 shrink-0" />{x}</li>)}
            </ul>
          </Section>
        </div>
      )}

      {tab === 'embed' && (
        <div className="space-y-5">
          <Section title="1 · Embed sebagai iframe (rekomendasi untuk aplikasi existing)">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Tempel Froyek sebagai halaman terpisah di dalam aplikasi host. Isolasi style terjamin, tidak perlu menyentuh build host.
            </p>
            <CodeBlock title="host-app/ForecastPage.tsx" code={`const FROYEK_URL = "https://finance.froyek.app";

export function FinancePage({ session }) {
  const ref = useRef(null);

  // Kirim konteks tenant + token ke Froyek setelah iframe siap
  function handleLoad() {
    ref.current?.contentWindow?.postMessage(
      {
        type: "FROYEK_INIT",
        payload: {
          businessId: session.businessId,
          businessName: session.businessName,
          token: session.financeToken,        // JWT berumur pendek
          locale: "id-ID",
          currency: "IDR",
          theme: "light",
          initialRoute: "/dashboard"
        }
      },
      FROYEK_URL
    );
  }

  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== FROYEK_URL) return;
      const { type, payload } = e.data ?? {};
      if (type === "FROYEK_READY") handleLoad();
      if (type === "FROYEK_TXN_CREATED") refetchHostProjection(payload);
      if (type === "FROYEK_NAVIGATE") router.push("/finance");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <iframe
      ref={ref}
      title="Froyek Finance"
      src={FROYEK_URL}
      onLoad={handleLoad}
      style={{ width: "100%", height: "calc(100vh - 64px)", border: 0 }}
      allow="clipboard-write"
    />
  );
}`} />
          </Section>
          <Section title="2 · Kontrak postMessage">
            <CodeBlock title="postMessage contract" code={`// Host  →  Froyek
{ type: "FROYEK_INIT",        payload: { businessId, token, locale, theme, initialRoute } }
{ type: "FROYEK_NAVIGATE",    payload: { route: "/reports" } }
{ type: "FROYEK_REFRESH" }
{ type: "FROYEK_LOGOUT" }

// Froyek  →  Host
{ type: "FROYEK_READY" }
{ type: "FROYEK_INITIALIZED", payload: { businessId, version } }
{ type: "FROYEK_TXN_CREATED", payload: { id, amount, type, kasId, occurredAt } }
{ type: "FROYEK_NAVIGATE",    payload: { route } }
{ type: "FROYEK_ERROR",       payload: { code, message } }`} />
            <p className="text-[11px] text-slate-500">Selalu validasi <code className="bg-slate-100 px-1 rounded">event.origin</code> dan gunakan targetOrigin eksplisit saat mengirim pesan.</p>
          </Section>
        </div>
      )}

      {tab === 'react' && (
        <div className="space-y-5">
          <Section title="Mount sebagai modul React" desc="Cocok jika host dan Froyek berada dalam satu monorepo / satu bundel.">
            <CodeBlock title="host/src/pages/Finance.tsx" code={`import { FroyekApp } from "@froyek/finance";

export default function Finance() {
  const { user, business } = useFroyekSession();

  return (
    <FroyekApp
      config={{
        businessId: business.id,
        businessName: business.name,
        apiBaseUrl: "/api/finance",   // bridge milik host
        token: () => getShortLivedToken(),
        locale: "id-ID",
        currency: "IDR",
        initialPage: "dashboard",
        navMode: "sidebar",           // "sidebar" | "tabs"
        brand: { name: "Froyek", tagline: "Kelola. Analisa. Berkembang." }
      }}
      onNavigate={(page) => history.pushState({}, "", "/finance/" + page)}
      onTransactionCreated={(txn) => {
        invalidateQueries(["finance", "balance-sheet"]);
        toast.success("Transaksi tersimpan di Froyek");
      }}
    />
  );
}`} />
          </Section>
          <Section title="Menyembunyikan menu yang tidak dipakai host" desc="Semua modul bisa diaktifkan/nonaktifkan per tenant.">
            <CodeBlock title="config.ts" code={`modules: {
  dashboard: true,
  analisa: true,
  transaksi: true,
  "tax-center": false,   // host menangani pajak sendiri
  kas: true,
  aset: true,
  "piutang-hutang": true,
  operasional: true,
  investor: false,
  laporan: true,
  pengaturan: false,
}`} />
          </Section>
        </div>
      )}

      {tab === 'api' && (
        <div className="space-y-5">
          <Section title="Kontrak REST minimum" desc="Base path disarankan: /api/finance. Semua request membawa Authorization: Bearer <JWT>.">
            <CodeBlock title="Endpoints" code={`GET    /balance-sheet?asOf=2026-02-01
GET    /cash-accounts
POST   /cash-accounts
POST   /cash-transfers
GET    /transactions?from=&to=&type=&cashAccountId=&page=1&limit=50
POST   /transactions
PATCH  /transactions/:id
GET    /receivables?status=unpaid
POST   /receivables/:id/settle
GET    /payables?status=unpaid
POST   /payables/:id/pay
GET    /assets?type=stock|property|prepaid
GET    /budgets?period=2026-02
POST   /budgets/:posId/realizations
POST   /projects/:id/close
GET    /tax/summary?year=2026
GET    /reports/income-statement?from=&to=
GET    /reports/cash-flow?from=&to=
GET    /reports/per-project?from=&to=`} />
          </Section>
          <Section title="Contoh transaksi (double-entry otomatis)">
            <CodeBlock title="POST /transactions" code={`// Request
{
  "businessId": "biz_01H...",
  "cashAccountId": "kas_utama_bca",
  "date": "2026-02-10",
  "description": "Termin 2 Renovasi Rumah A",
  "category": "income_project",
  "amount": 45000000,
  "projectId": "proj_renovasi_a",
  "tax": { "type": "pph_final_05", "auto": true }
}

// Response 201
{
  "id": "txn_01H...",
  "amount": 45000000,
  "postings": [
    { "account": "kas_utama", "side": "debit",  "amount": 45000000 },
    { "account": "laba_berjalan", "side": "credit", "amount": 45000000 }
  ],
  "balanceSheet": { "totalAktiva": 269910000, "totalPasiva": 269910000, "isBalanced": true }
}`} />
            <p className="text-[11px] text-slate-500">Semua mutasi wajib menghasilkan dua posting. Server menolak (HTTP 409) bila hasilnya tidak seimbang di luar toleransi.</p>
          </Section>
          <Section title="Peta data bila host sudah punya tabel sendiri" desc="Implementasikan adapter, bukan mengubah kontrak.">
            <CodeBlock title="adapter interface" code={`export interface FroyekAdapter {
  listCashAccounts(businessId: string): Promise<CashAccount[]>;
  createTransaction(input: TransactionInput): Promise<TransactionResult>;
  getBalanceSheet(businessId: string, asOf: string): Promise<BalanceSheet>;
  listReceivables(businessId: string): Promise<Receivable[]>;
  listPayables(businessId: string): Promise<Payable[]>;
  listAssets(businessId: string): Promise<Asset[]>;
  listBudgets(businessId: string, period: string): Promise<BudgetLine[]>;
  closeProject(projectId: string, targetCashId: string): Promise<void>;
  // tabel yang disarankan:
  // cash_accounts, transactions, transaction_postings,
  // receivables, payables, assets, prepaids,
  // budgets, budget_realizations, investors, dividends, tax_records
}`} />
          </Section>
        </div>
      )}

      {tab === 'auth' && (
        <div className="space-y-5">
          <Section title="Token & tenant" desc="Jangan pernah menghardcode businessId di frontend.">
            <CodeBlock title="JWT payload" code={`{
  "sub": "usr_8821",
  "biz": "biz_01HX...",          // tenant aktif
  "biz_role": "finance_admin",    // finance_admin | finance_staff | viewer
  "scopes": ["finance:read", "finance:write", "finance:approve"],
  "exp": 1770000000,
  "iss": "https://auth.hostapp.com"
}`} />
          </Section>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <InfoCard icon={ShieldCheck} title="Isolasi data" body="Setiap query difilter business_id dari token, bukan dari body request." />
            <InfoCard icon={KeyRound} title="Token pendek" body="Umur 5–15 menit; refresh via endpoint host. Jangan simpan di localStorage bila memungkinkan." tone="blue" />
            <InfoCard icon={Server} title="RBAC" body="viewer: read-only; staff: transaksi & realisasi; admin: tutup project, pajak, investor." tone="amber" />
          </div>
          <Section title="Checklist keamanan">
            <ul className="space-y-1.5 text-[11px] text-slate-600">
              {[
                'Tolak request tanpa tenant claim yang valid (401/403).',
                'Audit trail: simpan user_id, business_id, before/after untuk setiap mutasi.',
                'Transaksi keuangan harus atomik; gunakan DB transaction + rollback.',
                'Tutup project tidak boleh menghapus riwayat kas — gunakan transfer + arsip.',
                'Rate limit endpoint tulis (mis. 60 req/menit per tenant).',
                'Enkripsi lampiran bukti bayar; signed URL berumur pendek.',
              ].map(x => (
                <li key={x} className="flex items-start gap-2"><CheckCircle2 size={12} className="text-emerald-500 mt-0.5 shrink-0" />{x}</li>
              ))}
            </ul>
          </Section>
        </div>
      )}

      {tab === 'events' && (
        <div className="space-y-5">
          <Section title="Webhook keluar" desc="Dikirim ke endpoint host dengan HMAC-SHA256 pada header X-Froyek-Signature.">
            <CodeBlock title="event envelope" code={`{
  "id": "evt_01H...",
  "type": "transaction.created",
  "version": 1,
  "businessId": "biz_01HX...",
  "occurredAt": "2026-02-10T08:12:44Z",
  "data": { /* payload sesuai tipe */ }
}`} />
          </Section>
          <Section title="Daftar event">
            <CodeBlock title="events" code={`transaction.created        { id, amount, type, cashAccountId, category }
transaction.updated        { id, changed: ["amount"] }
receivable.settled         { id, amount, cashAccountId }
payable.paid               { id, amount, cashAccountId }
stock.low                  { stockId, quantity, minimum }
project.closed             { projectId, transferredAmount, targetCashAccountId }
dividend.paid              { investorId, amount, projectId }
budget.realized            { posId, amount, period }
balance.unbalanced         { selisih, detectedAt }   // peringatan untuk host
report.exported            { type, format, period }`} />
          </Section>
          <Section title="Penerimaan webhook di host">
            <CodeBlock title="POST /webhooks/froyek" code={`app.post("/webhooks/froyek", express.raw({ type: "application/json" }), (req, res) => {
  const signature = req.header("X-Froyek-Signature");
  const expected = hmac("sha256", process.env.FROYEK_SECRET, req.body);
  if (!timingSafeEqual(signature, expected)) return res.sendStatus(401);

  const event = JSON.parse(req.body.toString());
  if (event.type === "project.closed") {
    projectionService.syncProjectProfit(event.data.projectId);
  }
  res.sendStatus(200);
});`} />
          </Section>
        </div>
      )}

      {tab === 'checklist' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5">
            <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide mb-1">Checklist Go-Live</h2>
            <p className="text-[11px] text-slate-500 mb-3">Urutan yang disarankan saat mem-wiring Froyek ke aplikasi yang sudah berjalan.</p>
            <div className="space-y-2">
              {[
                ['1', 'Tentukan mode integrasi', 'Iframe untuk go-live cepat; React module bila ingin single-spa & cache bersama.'],
                ['2', 'Sediakan tenant & token', 'Endpoint host menerbitkan JWT berisi business_id + role finance.'],
                ['3', 'Petakan menu', 'Tambahkan menu “Keuangan” yang membuka route /finance (atau embed FroyekApp).'],
                ['4', 'Hubungkan data master', 'Kas, project, vendor, klien di-map ke ID Froyek lewat adapter.'],
                ['5', 'Aktifkan event', 'Daftarkan webhook: transaksi, pelunasan, tutup project, ketidakseimbangan neraca.'],
                ['6', 'Uji alur kritis', 'Terima pembayaran → neraca berubah; bayar hutang → kas turun; tutup project → transfer kas.'],
                ['7', 'Uji laporan', 'Laba rugi, neraca, arus kas, per project, dan evaluasi budgeting 1 periode.'],
                ['8', 'Rollout bertahap', 'Aktifkan untuk 1 bisnis pilot, pantau audit trail & error before wide release.'],
              ].map(([n, t, d]) => (
                <div key={n} className="flex items-start gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="w-5 h-5 rounded-md bg-emerald-500 text-white text-[10px] font-black flex items-center justify-center shrink-0">{n}</span>
                  <div>
                    <p className="text-[11px] font-bold text-slate-800">{t}</p>
                    <p className="text-[10.5px] text-slate-500 leading-relaxed">{d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 mb-1">Rumus yang dijamin</p>
              <p className="text-[12px] font-black text-emerald-900">Aset = Kewajiban + Modal</p>
              <p className="text-[11px] text-emerald-800 mt-1 leading-relaxed">Neraca dihitung ulang dari posting transaksi. Selisih &gt; toleransi ditandai <em>unbalanced</em> dan dikirim sebagai event.</p>
            </div>
            <div className="bg-slate-900 rounded-2xl p-4 text-white">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Dukungan</p>
              <p className="text-[11px] text-slate-300 leading-relaxed">Dokumentasi teknis lengkap tersedia di repository pada folder <code className="bg-white/10 px-1 rounded">docs/</code>:</p>
              <ul className="mt-2 space-y-1 text-[10.5px] text-slate-400 font-mono">
                <li>docs/INTEGRATION.md</li>
                <li>docs/API-CONTRACT.md</li>
                <li>docs/EVENTS.md</li>
              </ul>
            </div>
          </div>

          <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div>
              <p className="text-[11px] font-black text-slate-800">Siap di-wire</p>
              <p className="text-[10.5px] text-slate-500">Froyek v2.0 · modul keuangan bisnis yang dapat ditanam ke aplikasi Anda.</p>
            </div>
            <ArrowRight size={16} className="text-emerald-500" />
          </div>
        </div>
      )}
    </div>
  );
};

export default Dokumentasi;
