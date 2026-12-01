"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { defaultFroyekContent } from "@/lib/froyek/defaultContent";
import { froyekContentSchema, type FroyekContent } from "@/lib/froyek/schema";
import { getSupabaseClient } from "@/lib/supabase/client";

export function FroyekAdminEditor() {
  const [published, setPublished] = useState<FroyekContent>(defaultFroyekContent);
  const [draft, setDraft] = useState(JSON.stringify(defaultFroyekContent, null, 2));
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    void fetch("/api/landing/froyek")
      .then((res) => res.json())
      .then((json) => {
        const parsed = froyekContentSchema.safeParse(json.content);
        if (!parsed.success) return;
        setPublished(parsed.data);
        setDraft(JSON.stringify(parsed.data, null, 2));
      })
      .catch(() => undefined);
  }, []);

  const parsed = useMemo(() => froyekContentSchema.safeParse(safeJson(draft)), [draft]);

  function edit(next: string) {
    setHistory((items) => [...items, draft].slice(-30));
    setDraft(next);
    setError("");
  }

  async function publish() {
    if (!parsed.success) {
      setError("Perbaiki JSON sebelum terbit.");
      return;
    }
    const supabase = getSupabaseClient();
    const session = await supabase?.auth.getSession();
    const token = session?.data.session?.access_token;
    if (!token) {
      setError("Masuk sebagai admin.");
      return;
    }
    const res = await fetch("/api/landing/froyek", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ content: parsed.data }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Gagal menerbitkan");
      return;
    }
    setPublished(parsed.data);
    setInfo("Terbit.");
  }

  const diff = parsed.success
    ? Object.keys(parsed.data).filter(
        (key) => JSON.stringify(parsed.data[key as keyof FroyekContent]) !== JSON.stringify(published[key as keyof FroyekContent]),
      )
    : [];

  return (
    <div className="space-y-6 p-4 sm:p-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Landing Froyek</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
          Panel ini satu tempat dengan admin Estimator. Konten Estimator tetap di menu yang sudah ada. Halaman ini menyimpan slug froyek.
          Alamat kanonis admin adalah froyek.com/admin.
        </p>
      </div>
      {parsed.success ? (
        <fieldset className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 text-sm text-slate-800 dark:text-slate-200">
          <legend className="font-semibold mb-2">Section</legend>
          {parsed.data.sectionOrder.map((id) => (
            <label key={id} className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={parsed.data.sectionVisibility[id] !== false}
                onChange={(event) => {
                  const next = {
                    ...parsed.data,
                    sectionVisibility: { ...parsed.data.sectionVisibility, [id]: event.target.checked },
                  };
                  edit(JSON.stringify(next, null, 2));
                }}
              />
              <span className="truncate">{id}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-rose-700 dark:text-rose-400">JSON belum valid.</p>
      )}
      <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">JSON
        <textarea
          className="mt-2 h-80 sm:h-96 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 p-3 font-mono text-xs"
          value={draft}
          onChange={(event) => edit(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2 text-sm">
        <button
          type="button"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-2 cursor-pointer"
          onClick={() => {
            const prev = history.at(-1);
            if (!prev) return;
            setHistory((items) => items.slice(0, -1));
            setDraft(prev);
          }}
        >
          Urungkan
        </button>
        <button
          type="button"
          className="rounded-lg bg-emerald-700 hover:bg-emerald-600 px-3 py-2 font-semibold text-white cursor-pointer"
          onClick={publish}
        >
          Terbitkan
        </button>
        <Link
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-2"
          href="/admin/froyek/pesanan"
        >
          Pesanan
        </Link>
        <Link
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 px-3 py-2"
          href="/admin/konten"
        >
          Konten Estimator
        </Link>
      </div>
      {diff.length > 0 ? <p className="text-sm text-slate-600 dark:text-slate-400">Berbeda dari yang terbit: {diff.join(", ")}</p> : null}
      {error ? <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p> : null}
      {info ? <p className="text-sm text-emerald-800 dark:text-emerald-400">{info}</p> : null}
    </div>
  );
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
