"use client";

import { useEffect, useState } from "react";
import { authedFetch } from "@/lib/auth/authedFetch";
import { formatDateTimeWib } from "@/lib/utils/format";

interface Lead {
  id?: string;
  email?: string;
  name?: string;
  full_name?: string;
  phone?: string;
  status?: string;
  planTier?: string;
  amount?: number;
  grand_total?: number;
  product_title?: string;
  createdAt?: string;
  created_at?: string;
}

export function FroyekOrders() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    void authedFetch("/api/crm/lead?limit=2000", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!json?.ok || !Array.isArray(json.leads)) {
          setError(json?.error || "Pesanan tidak bisa dimuat");
          return;
        }
        setLeads(json.leads);
      })
      .catch(() => setError("Pesanan tidak bisa dimuat"));
  }, []);

  function exportCsv() {
    const header = ["email", "nama", "telepon", "status", "paket", "jumlah"];
    const lines = leads.map((lead) => [
      lead.email || "",
      lead.name || lead.full_name || "",
      lead.phone || "",
      lead.status || "",
      lead.planTier || lead.product_title || "",
      String(lead.amount || lead.grand_total || ""),
    ].map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","));
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pesanan-froyek.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function remind(lead: Lead) {
    if (!lead.email) return;
    const res = await authedFetch("/api/email/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: lead.email,
        name: lead.name || lead.full_name || "Pengunjung",
        type: "froyek_help",
        resetLink: "https://froyek.com/pilih",
      }),
    });
    setNote(res.ok ? `Pengingat dikirim ke ${lead.email}` : "Pengingat gagal dikirim");
  }

  return (
    <div className="space-y-4 p-4 sm:p-6 max-w-5xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Pesanan checkout</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">Daftar pesanan dari checkout Midtrans &amp; Mayar, dipakai Estimator dan Froyek.</p>
      <button
        type="button"
        className="rounded-lg bg-emerald-700 hover:bg-emerald-600 px-3 py-2 text-sm font-semibold text-white cursor-pointer"
        onClick={exportCsv}
      >
        Ekspor CSV
      </button>
      {error ? <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p> : null}
      {note ? <p className="text-sm text-emerald-800 dark:text-emerald-400">{note}</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left text-sm text-slate-800 dark:text-slate-200">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
              <th className="p-3">Tanggal</th>
              <th className="p-3">Email</th>
              <th className="p-3">Status</th>
              <th className="p-3">Paket</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {leads.map((lead, idx) => (
              <tr
                key={lead.id || `${lead.email || "lead"}-${lead.createdAt || lead.created_at || idx}`}
                className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
              >
                <td className="p-3 whitespace-nowrap text-xs text-slate-500">
                  {formatDateTimeWib(lead.createdAt || lead.created_at).full}
                </td>
                <td className="p-3 break-all">{lead.email || "-"}</td>
                <td className="p-3">{lead.status}</td>
                <td className="p-3">{lead.planTier || lead.product_title}</td>
                <td className="p-3">
                  <button
                    type="button"
                    className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                    onClick={() => void remind(lead)}
                  >
                    Kirim pengingat
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
