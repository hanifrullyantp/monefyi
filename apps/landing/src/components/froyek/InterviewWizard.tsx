"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { FroyekContent, FroyekPlanId } from "@/lib/froyek/schema";
import { isPlaceholder } from "@/lib/froyek/schema";
import { recommendPlan, resolveFroyekCharge, type WizardAnswers } from "@/lib/froyek/pricing";
import { trackFroyek } from "@/lib/froyek/track";
import { emitFroyekToast } from "./FroyekToasts";
import { payWithMidtransSnap } from "@/lib/checkout/midtransSnapClient";

const STORAGE = "froyek_wizard_v1";
const STEPS = ["role", "team", "project", "scale", "problem", "features", "result", "name", "email", "phone", "summary", "pay"] as const;

const CHOICES = {
  role: [
    ["pemilik", "Pemilik usaha"],
    ["pm", "Pengelola proyek"],
    ["lapangan", "Tim lapangan"],
    ["keuangan", "Keuangan"],
  ],
  team: [
    ["solo", "Saya sendiri"],
    ["2-5", "2 sampai 5 orang"],
    ["6+", "Lebih dari 5 orang"],
  ],
  project: [
    ["konstruksi", "Konstruksi"],
    ["interior", "Interior atau furnitur"],
    ["jasa", "Jasa proyek lain"],
  ],
  scale: [
    ["kecil", "Satu proyek kecil"],
    ["sedang", "Beberapa proyek"],
    ["banyak", "Banyak proyek sekaligus"],
  ],
  problem: [
    ["berantakan", "Data proyek berantakan"],
    ["laporan", "Laporan sering telat"],
    ["uang", "Uang proyek sulit ditelusuri"],
    ["penawaran", "Penawaran terlambat terkirim"],
  ],
  features: [
    ["penawaran", "Penawaran harga"],
    ["proyek", "Kelola proyek"],
    ["rap", "RAP dan realisasi"],
    ["keuangan", "Keuangan proyek"],
    ["laporan", "Laporan"],
    ["catat", "Catat cepat"],
  ],
} as const;

interface Draft {
  step: number;
  answers: WizardAnswers;
  name: string;
  email: string;
  phone: string;
  promo: string;
  optIn: boolean;
}

const emptyDraft: Draft = {
  step: 0,
  answers: { role: "", team: "", projectType: "", scale: "", problem: "", features: [] },
  name: "",
  email: "",
  phone: "",
  promo: "",
  optIn: false,
};

function readDraft(): Draft {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return emptyDraft;
    return { ...emptyDraft, ...JSON.parse(raw) } as Draft;
  } catch {
    return emptyDraft;
  }
}

export function InterviewWizard({ content }: { content: FroyekContent }) {
  const params = useSearchParams();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState("");
  const [paymentId, setPaymentId] = useState("");
  const [paymentProvider, setPaymentProvider] = useState<string>("midtrans");
  const [snapState, setSnapState] = useState<{ snapToken: string; clientKey: string; isProduction: boolean } | null>(null);
  const [reminded, setReminded] = useState(false);

  useEffect(() => {
    const saved = readDraft();
    const preset = params.get("paket");
    if (preset && content.pricing.plans.some((plan) => plan.id === preset)) {
      saved.step = STEPS.indexOf("result");
    }
    setDraft(saved);
    setReady(true);
    trackFroyek("wizard_step_viewed", { step: STEPS[saved.step] || "role" });
  }, [content.pricing.plans, params]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE, JSON.stringify(draft));
  }, [draft, ready]);

  const recommendation = useMemo(
    () => recommendPlan(draft.answers, content.wizard.rules),
    [content.wizard.rules, draft.answers],
  );
  const preset = params.get("paket");
  const planId = (preset && content.pricing.plans.some((plan) => plan.id === preset)
    ? preset
    : recommendation.planId) as FroyekPlanId;
  const plan = content.pricing.plans.find((item) => item.id === planId) || content.pricing.plans[0];
  const charge = resolveFroyekCharge(planId, draft.promo, content.promos);
  const stepName = STEPS[draft.step] || "role";
  const progress = Math.round(((draft.step + 1) / STEPS.length) * 100);

  function save(next: Draft) {
    setDraft(next);
    setError("");
  }

  function go(nextStep: number) {
    const bounded = Math.max(0, Math.min(STEPS.length - 1, nextStep));
    save({ ...draft, step: bounded });
    trackFroyek("wizard_step_viewed", { step: STEPS[bounded] });
  }

  function answer(partial: Partial<WizardAnswers>, next = true) {
    const answers = { ...draft.answers, ...partial };
    save({ ...draft, answers, step: next ? draft.step + 1 : draft.step });
    trackFroyek("wizard_step_answered", { step: stepName });
    if (next) trackFroyek("wizard_step_viewed", { step: STEPS[draft.step + 1] || "result" });
    emitFroyekToast("progress_saved");
  }

  async function remindOnce() {
    if (!draft.optIn || reminded || !draft.email.includes("@")) return;
    setReminded(true);
    await fetch("/api/email/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: draft.email,
        name: draft.name || "Pengunjung",
        type: "froyek_help",
        resetLink: `${window.location.origin}/pilih`,
      }),
    }).catch(() => undefined);
  }

  async function verifyAndRedirectSuccess(id: string, providerName: string) {
    const endpoint = providerName === "midtrans" || id.startsWith("FYK-")
      ? `/api/checkout/midtrans?id=${encodeURIComponent(id)}`
      : `/api/checkout/mayar?id=${encodeURIComponent(id)}`;
    const status = await fetch(endpoint).then((res) => res.json()).catch(() => null);
    if (status?.isPaid) {
      trackFroyek("payment_success", { plan: planId });
      emitFroyekToast("payment_ok");
      window.location.href = "/pilih/sukses";
      return true;
    }
    return false;
  }

  useEffect(() => {
    if (!paymentId || stepName !== "pay") return;
    const timer = setInterval(() => {
      void verifyAndRedirectSuccess(paymentId, paymentProvider);
    }, 5000);
    return () => clearInterval(timer);
  }, [paymentId, paymentProvider, stepName]);

  async function pay() {
    if (!charge.ok || charge.contact) {
      setError(charge.ok ? "Paket ini tidak dibayar otomatis." : charge.error);
      return;
    }
    setPaying(true);
    setError("");
    trackFroyek("checkout_started", { plan: planId });
    const response = await fetch("/api/checkout/midtrans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brand: "froyek",
        froyekPlan: planId,
        promoCode: draft.promo,
        product: charge.product,
        customerName: draft.name,
        email: draft.email,
        mobile: draft.phone,
        bumpTaken: false,
        amount: charge.amount,
        paymentMethod: "qris",
      }),
    });
    const json = await response.json().catch(() => ({}));
    setPaying(false);
    if (!response.ok || !json.ok) {
      setError(json.error || "Pembayaran belum bisa dibuat. Kamu bisa mencoba lagi.");
      trackFroyek("payment_failed", { plan: planId });
      emitFroyekToast("payment_fail");
      return;
    }
    const resolvedId = String(json.orderId || json.paymentId || "");
    const resolvedProvider = String(json.provider || "midtrans");
    setPaymentId(resolvedId);
    setPaymentProvider(resolvedProvider);
    if (json.redirectUrl) {
      setPaymentUrl(json.redirectUrl);
    }
    if (resolvedProvider === "midtrans" && json.snapToken) {
      const snapCfg = {
        snapToken: String(json.snapToken),
        clientKey: String(json.clientKey || ""),
        isProduction: Boolean(json.isProduction),
      };
      setSnapState(snapCfg);
      void payWithMidtransSnap(snapCfg.snapToken, {
        clientKey: snapCfg.clientKey,
        isProduction: snapCfg.isProduction,
        onSuccess: () => {
          void verifyAndRedirectSuccess(resolvedId, "midtrans");
        },
      });
    }
  }

  if (!ready) return <p className="p-8 text-slate-600">Menyiapkan pertanyaan…</p>;

  return (
    <div className="min-h-screen bg-[#F4F7F5] blueprint-grid px-4 py-8">
    <main className="mx-auto flex max-w-xl flex-col rounded-[20px] border border-[#E5EAE8] bg-white p-6 sm:p-8 soft-shadow">
      <Link href="/" className="text-xs font-bold uppercase tracking-[0.12em] text-[#157F5F] hover:underline">← Kembali ke beranda</Link>
      <p className="mt-5 text-xs font-semibold text-[#5B6B7A] tabular-nums">Langkah {draft.step + 1} dari {STEPS.length}</p>
      <div className="mt-2 h-2 rounded-full bg-[#E8EEEB]" aria-hidden>
        <div className="h-2 rounded-full bg-[#157F5F] transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="mt-8 flex-1">
        {stepName === "role" ? <Choice title="Kamu mengerjakan proyek sebagai apa?" options={CHOICES.role} onPick={(value) => answer({ role: value })} /> : null}
        {stepName === "team" ? <Choice title="Berapa orang yang perlu masuk ke akun yang sama?" options={CHOICES.team} onPick={(value) => answer({ team: value })} /> : null}
        {stepName === "project" ? <Choice title="Proyek seperti apa yang paling sering kamu kerjakan?" options={CHOICES.project} onPick={(value) => answer({ projectType: value })} /> : null}
        {stepName === "scale" ? <Choice title="Berapa skala pekerjaan yang ingin kamu kelola?" options={CHOICES.scale} onPick={(value) => answer({ scale: value })} /> : null}
        {stepName === "problem" ? <Choice title="Masalah mana yang paling mengganggu sekarang?" options={CHOICES.problem} onPick={(value) => answer({ problem: value })} /> : null}
        {stepName === "features" ? (
          <fieldset>
            <legend className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">Fitur mana yang paling kamu butuhkan?</legend>
            <div className="mt-4 grid gap-2">
              {CHOICES.features.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2.5 rounded-xl border border-[#E5EAE8] bg-white p-3.5 text-sm font-medium text-[#162B23] hover:border-[#A7D7C6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.answers.features.includes(value)}
                    onChange={(event) => {
                      const features = event.target.checked
                        ? [...draft.answers.features, value]
                        : draft.answers.features.filter((item) => item !== value);
                      save({ ...draft, answers: { ...draft.answers, features } });
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
            <button type="button" className="mt-5 min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors" onClick={() => answer({})}>Lanjut</button>
          </fieldset>
        ) : null}
        {stepName === "result" ? (
          <div>
            <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">{plan.name}</h1>
            <p className="mt-2 text-lg font-bold text-[#157F5F]">{plan.priceLabel} · {plan.period}</p>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-[#5B6B7A]">
              {(preset === planId ? [plan.summary] : recommendation.reasons).map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
            <p className="mt-4 text-sm text-[#71847A]">{plan.summary}</p>
            {plan.contactOnly ? (
              <p className="mt-4 text-sm text-[#5B6B7A]">
                {isPlaceholder(content.branding.contactEmail)
                  ? "Harga Enterprise belum diisi. Hubungi admin lewat kontak di beranda."
                  : `Hubungi ${content.branding.contactEmail} untuk paket ini.`}
              </p>
            ) : (
              <button type="button" className="mt-6 min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors" onClick={() => go(draft.step + 1)}>Lanjut isi data</button>
            )}
          </div>
        ) : null}
        {stepName === "name" ? <Field label="Nama yang akan tercatat di akun" value={draft.name} onChange={(name) => save({ ...draft, name })} onNext={() => draft.name.trim().length >= 2 ? go(draft.step + 1) : setError("Isi nama, minimal 2 huruf.")} /> : null}
        {stepName === "email" ? <Field label="Email untuk akses dan tanda terima" value={draft.email} type="email" onChange={(email) => save({ ...draft, email })} onNext={() => draft.email.includes("@") ? go(draft.step + 1) : setError("Isi email yang bisa dihubungi.")} /> : null}
        {stepName === "phone" ? <Field label="Nomor WhatsApp" value={draft.phone} onChange={(phone) => save({ ...draft, phone })} onNext={() => draft.phone.replace(/\D/g, "").length >= 9 ? go(draft.step + 1) : setError("Isi nomor yang bisa dihubungi.")} /> : null}
        {stepName === "summary" ? (
          <div>
            <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">Ringkasan</h1>
            <p className="mt-3 font-semibold text-[#162B23]">{plan.name} untuk {draft.name}</p>
            <p className="text-lg font-extrabold text-[#157F5F] tabular-nums">{charge.ok && !charge.contact ? `Rp ${charge.amount.toLocaleString("id-ID")}` : plan.priceLabel}</p>
            <label className="mt-4 block text-xs font-bold text-[#405160]">Kode promo, kalau ada
              <input className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#E5EAE8] px-3.5 py-2 text-sm focus:border-[#A7D7C6] focus:outline-none focus:ring-3 focus:ring-[#DCF3E9]" value={draft.promo} onChange={(event) => save({ ...draft, promo: event.target.value })} />
            </label>
            <p className="mt-2 text-xs text-[#71847A]">Periode yang tertera: {plan.period}. Tidak ada harga tahunan sampai admin mengisinya.</p>
            <label className="mt-4 flex gap-2 text-sm text-[#5B6B7A]">
              <input type="checkbox" checked={draft.optIn} onChange={(event) => save({ ...draft, optIn: event.target.checked })} />
              Kirim satu pengingat bantuan jika saya belum selesai. Bukan diskon.
            </label>
            <button type="button" className="mt-6 min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors" onClick={() => go(draft.step + 1)}>Lanjut bayar</button>
          </div>
        ) : null}
        {stepName === "pay" ? (
          <div>
            <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">Pembayaran</h1>
            <p className="mt-2 text-sm text-[#5B6B7A]">Pembayaran diproses aman via Midtrans (QRIS, Virtual Account, E-Wallet, &amp; Kartu) langsung di halaman ini. Lisensi Froyek otomatis aktif setelah terkonfirmasi.</p>
            {(paymentUrl || snapState) ? (
              <div className="mt-4 space-y-3">
                {snapState ? (
                  <button
                    type="button"
                    className="block w-full min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors"
                    onClick={() => {
                      void payWithMidtransSnap(snapState.snapToken, {
                        clientKey: snapState.clientKey,
                        isProduction: snapState.isProduction,
                        onSuccess: () => {
                          void verifyAndRedirectSuccess(paymentId, "midtrans");
                        },
                      });
                    }}
                  >
                    Buka Popup Pembayaran Midtrans
                  </button>
                ) : null}
                {paymentUrl ? (
                  <a className="block text-sm font-semibold text-[#157F5F] hover:underline" href={paymentUrl}>Buka halaman bayar</a>
                ) : null}
                <button
                  type="button"
                  className="mt-2 block min-h-[44px] rounded-xl border border-[#A7D7C6] bg-[#EAF7F1] px-4 py-2 font-semibold text-[#0D6B50]"
                  onClick={async () => {
                    if (!paymentId) return;
                    const paid = await verifyAndRedirectSuccess(paymentId, paymentProvider);
                    if (paid) return;
                    setError("Pembayaran belum masuk. Kamu bisa mencoba lagi atau mengganti metode di popup bayar.");
                    trackFroyek("payment_failed", { plan: planId });
                    emitFroyekToast("payment_fail");
                  }}
                >
                  Saya sudah membayar
                </button>
              </div>
            ) : (
              <button type="button" className="mt-6 min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors" disabled={paying} onClick={pay}>
                {paying ? "Menyiapkan…" : "Buat pembayaran"}
              </button>
            )}
            <button type="button" className="mt-4 block text-sm text-[#71847A] hover:text-[#162B23]" onClick={() => { trackFroyek("wizard_abandoned", { step: "pay" }); void remindOnce(); }}>
              Berhenti dulu
            </button>
          </div>
        ) : null}
        {error ? <p className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]" role="alert">{error}</p> : null}
      </div>
      {draft.step > 0 ? (
        <button type="button" className="mt-6 self-start text-sm font-semibold text-[#5B6B7A] hover:text-[#162B23]" onClick={() => go(draft.step - 1)}>← Kembali</button>
      ) : null}
    </main>
    </div>
  );
}

function Choice({
  title,
  options,
  onPick,
}: {
  title: string;
  options: readonly (readonly [string, string])[];
  onPick: (value: string) => void;
}) {
  return (
    <div>
      <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">{title}</h1>
      <div className="mt-4 grid gap-2.5">
        {options.map(([value, label]) => (
          <button key={value} type="button" className="min-h-[48px] rounded-[14px] border border-[#E5EAE8] bg-white px-4 py-3 text-left text-sm font-semibold text-[#162B23] hover:border-[#A7D7C6] hover:bg-[#EAF7F1] hover:text-[#0D6B50] transition-colors" onClick={() => onPick(value)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  type = "text",
  onChange,
  onNext,
}: {
  label: string;
  value: string;
  type?: string;
  onChange: (value: string) => void;
  onNext: () => void;
}) {
  return (
    <form onSubmit={(event) => { event.preventDefault(); onNext(); }}>
      <label className="text-2xl font-extrabold tracking-[-0.03em] text-[#162B23]">{label}
        <input className="mt-4 min-h-[44px] w-full rounded-xl border border-[#E5EAE8] px-3.5 py-2.5 text-base font-normal text-[#0F172A] focus:border-[#A7D7C6] focus:outline-none focus:ring-3 focus:ring-[#DCF3E9]" type={type} value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      <button type="submit" className="mt-4 min-h-[44px] rounded-xl bg-[#157F5F] hover:bg-[#11694F] px-5 py-2.5 text-sm font-semibold text-white transition-colors">Lanjut</button>
    </form>
  );
}
