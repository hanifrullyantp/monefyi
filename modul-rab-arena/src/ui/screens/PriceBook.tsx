import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Download, History, Layers, RotateCcw, Save, Search, Upload,
} from "lucide-react";
import { CONFIG } from "../../data/config";
import type { Komponen, PriceBookEntry, PriceReference, Project } from "../../data/types";
import { findRegionIkk, resolveKomponen, unitsMatch } from "../../engine/priceResolver";
import { useEstimator, useRab } from "../context";
import { Badge, Button, Card, Field, Modal, inputClass } from "../components";
import { ScreenTitle } from "../Shell";
import { formatDate, rupiah, shortRupiah } from "../format";
import { cn } from "../../utils/cn";

export function formatPriceBookCsv(entries: PriceBookEntry[], komponen: Komponen[], defaultLokasi: string): string {
  const header = "kode,lokasi,harga,satuan,catatan";
  if (entries.length > 0) {
    const rows = entries.map((e) =>
      [e.kode, e.lokasi, e.harga, e.satuan, (e.catatan ?? "").replace(/,/g, " ")].join(","),
    );
    return [header, ...rows].join("\n");
  }
  const sampleRows = komponen.slice(0, 5).map((k) =>
    [k.kode, defaultLokasi, k.harga, k.satuan, "isi harga lokal"].join(","),
  );
  return [header, ...sampleRows].join("\n");
}

function diffPercent(harga: number, ref: number): number | null {
  if (!Number.isFinite(ref) || ref <= 0) return null;
  return Math.round(((harga - ref) / ref) * 1000) / 10;
}

export function PriceBookScreen({
  loadPriceReferenceDraft,
}: {
  loadPriceReferenceDraft?: () => Promise<PriceReference[]>;
}) {
  const {
    state,
    projects,
    activeProject,
    upsertPriceBook,
    importPriceBookCsv,
    resetPriceBookEntry,
    setProjectPriceOverride,
    publishPriceReferences,
    hasRemotePublish,
    publishReferencesToRemote,
    regionIkk,
    materialIndices,
    toast,
  } = useEstimator();

  const defaultProject: Project | null = activeProject ?? projects.find((p) => !p.archived) ?? null;
  const [selectedProjectId, setSelectedProjectId] = useState<string>(defaultProject?.id ?? "");
  const targetProject = projects.find((p) => p.id === selectedProjectId) ?? defaultProject;

  const [lokasi, setLokasi] = useState<string>(targetProject?.model.location ?? "Yogyakarta");
  const [projectScopeOnly, setProjectScopeOnly] = useState(false);
  const [search, setSearch] = useState("");

  // Edit state per row
  const [editingKode, setEditingKode] = useState<string | null>(null);
  const [draftHarga, setDraftHarga] = useState("");
  const [draftSatuan, setDraftSatuan] = useState("");
  const [draftCatatan, setDraftCatatan] = useState("");
  const [draftAlasan, setDraftAlasan] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  // Version history modal
  const [historyEntry, setHistoryEntry] = useState<{ kode: string; entry: PriceBookEntry } | null>(null);

  // CSV import modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvReport, setCsvReport] = useState<{ imported: number; errors: string[] } | null>(null);

  // Admin draft references
  const [draftRefs, setDraftRefs] = useState<PriceReference[] | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [publishingRemote, setPublishingRemote] = useState(false);
  const draftFileRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);

  const { rab } = useRab(targetProject);
  const now = useMemo(() => new Date(), []);
  const priceBook = state.priceBook ?? [];
  const priceRefs = state.priceReferences ?? [];
  const activeIkk = useMemo(() => findRegionIkk(regionIkk, lokasi), [regionIkk, lokasi]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>([
      ...Object.keys(CONFIG.regionIndex).filter((x) => x !== "Lainnya"),
      "Kota Yogyakarta",
      "Sleman",
      "Kota Semarang",
      "Kota Depok",
      "Kota Malang",
      "Kota Cimahi",
      "Kab. Bandung",
      "Kota Pontianak",
      "Kota Banjarmasin",
      ...priceRefs.map((r) => r.lokasi).filter((l) => !/^nasional$/i.test(l)),
      ...(targetProject ? [targetProject.model.location] : []),
    ]);
    return [...set];
  }, [priceRefs, targetProject]);

  const rows = useMemo(() => {
    return state.catalog.komponen
      .filter((k) => `${k.kode} ${k.uraian} ${k.jenis}`.toLowerCase().includes(search.toLowerCase()))
      .map((k) => {
        const refResolved = resolveKomponen(k, {
          location: lokasi,
          now,
          staleMonths: state.settings.priceStaleMonths,
          references: priceRefs,
          regionIkk,
          materialIndices,
        });
        const bookEntry = priceBook.find(
          (e) => e.kode === k.kode && e.lokasi.toLowerCase() === lokasi.toLowerCase(),
        );
        const projOv = targetProject?.priceOverrides?.[k.kode];
        const myHarga = projectScopeOnly
          ? projOv?.harga ?? null
          : bookEntry?.harga ?? null;
        const pct = myHarga !== null ? diffPercent(myHarga, refResolved.harga) : null;
        return { k, refResolved, bookEntry, projOv, myHarga, pct };
      });
  }, [
    state.catalog.komponen,
    search,
    lokasi,
    now,
    state.settings.priceStaleMonths,
    priceRefs,
    priceBook,
    targetProject,
    projectScopeOnly,
  ]);

  const startEdit = (row: (typeof rows)[number]) => {
    setEditingKode(row.k.kode);
    const initialHarga = row.myHarga ?? row.refResolved.harga;
    setDraftHarga(String(initialHarga));
    setDraftSatuan(row.k.satuan);
    setDraftCatatan(row.bookEntry?.catatan ?? "");
    setDraftAlasan(row.projOv?.alasan ?? row.bookEntry?.alasan ?? "");
    setEditError(null);
  };

  const handleSaveEdit = (row: (typeof rows)[number]) => {
    const numHarga = Number(draftHarga.replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(numHarga) || numHarga < 0) {
      setEditError("Masukkan harga bulat yang valid (>= 0).");
      return;
    }
    if (!unitsMatch(draftSatuan, row.k.satuan)) {
      setEditError(`Satuan "${draftSatuan}" tidak cocok dengan satuan katalog "${row.k.satuan}".`);
      return;
    }
    const pct = diffPercent(numHarga, row.refResolved.harga);
    const needsAlasan = pct !== null && Math.abs(pct) > 50;
    if (needsAlasan && !draftAlasan.trim()) {
      setEditError(
        `Selisih ${pct > 0 ? "+" : ""}${pct}% melebihi ±50% dari referensi daerah. Isi alasan sebelum menyimpan.`,
      );
      return;
    }

    if (projectScopeOnly && targetProject) {
      const res = setProjectPriceOverride(targetProject.id, row.k.kode, {
        harga: Math.round(numHarga),
        satuan: draftSatuan,
        alasan: draftAlasan.trim() || undefined,
      });
      if (!res.ok) {
        setEditError(res.error ?? "Gagal menyimpan harga khusus proyek.");
        return;
      }
    } else {
      const res = upsertPriceBook({
        kode: row.k.kode,
        lokasi,
        harga: Math.round(numHarga),
        satuan: draftSatuan,
        catatan: draftCatatan.trim() || undefined,
        alasan: draftAlasan.trim() || undefined,
      });
      if (!res.ok) {
        setEditError(res.error ?? "Gagal menyimpan ke buku harga.");
        return;
      }
    }
    setEditingKode(null);
    setEditError(null);
  };

  const handleLoadDraft = async () => {
    if (!loadPriceReferenceDraft) {
      toast("Gunakan unggah JSON", "Host tidak menyertakan bundel draf bawaan; unggah referensi-draft.json.", "info");
      return;
    }
    setLoadingDraft(true);
    try {
      const list = await loadPriceReferenceDraft();
      setDraftRefs(Array.isArray(list) ? list : []);
    } catch {
      toast("Gagal memuat draf referensi", undefined, "danger");
    } finally {
      setLoadingDraft(false);
    }
  };

  const handleDraftJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!Array.isArray(parsed)) throw new Error("Format harus array JSON PriceReference");
      setDraftRefs(parsed as PriceReference[]);
    } catch (err) {
      toast("File JSON tidak valid", err instanceof Error ? err.message : undefined, "danger");
    } finally {
      e.target.value = "";
    }
  };

  const handleDownloadCsvTemplate = () => {
    const csv = formatPriceBookCsv(priceBook, state.catalog.komponen, lokasi);
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `harga-saya-${lokasi.toLowerCase().replace(/\s+/g, "-")}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
    toast("Template CSV disiapkan", "Kolom: kode,lokasi,harga,satuan,catatan");
  };

  const handleImportCsv = () => {
    const res = importPriceBookCsv(csvText);
    setCsvReport(res);
  };

  const publishedCount = priceRefs.filter((r) => r.status === "terbit").length;

  return (
    <div className="space-y-4">
      <ScreenTitle
        title="Harga Saya & Referensi Daerah"
        subtitle="Prioritas engine: harga khusus proyek → buku harga pengguna (Harga Saya) → kalibrasi → SSH daerah terbit → referensi nasional × IKK → asumsi."
        right={
          <>
            <Button variant="secondary" onClick={handleDownloadCsvTemplate}>
              <Download className="h-4 w-4" /> Ekspor / Template CSV
            </Button>
            <Button variant="secondary" onClick={() => { setCsvReport(null); setCsvOpen(true); }}>
              <Upload className="h-4 w-4" /> Impor CSV
            </Button>
          </>
        }
      />

      <div className="grid gap-2 sm:grid-cols-4">
        <Card className="p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.05em] text-label">Buku Harga Saya</p>
          <p className="text-[16px] font-extrabold text-ink">{priceBook.length} entri</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.05em] text-label">Referensi Terbit</p>
          <p className="text-[16px] font-extrabold text-ink">{publishedCount} entri</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.05em] text-label">Lokasi &amp; IKK BPS 2025</p>
          <p className="truncate text-[14px] font-extrabold text-ink">{lokasi}</p>
          <p className="truncate text-[10px] font-semibold text-accent">
            {activeIkk ? `IKK ${activeIkk.ikk.toFixed(2)} (${activeIkk.nama})` : "IKK fallback wilayah"}
          </p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.05em] text-label">Dampak Proyek</p>
          <p className="truncate text-[14px] font-extrabold text-ink">
            {rab && targetProject ? shortRupiah(rab.total) : "—"}
          </p>
        </Card>
      </div>

      {/* Filter & mode bar */}
      <Card className="p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1">
            <label htmlFor="pb-search" className="block text-[10px] font-bold text-label">Cari komponen</label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-label" />
              <input
                id="pb-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode atau uraian…"
                className={cn(inputClass, "pl-9")}
              />
            </div>
          </div>

          <div className="min-w-[180px]">
            <label htmlFor="pb-lokasi" className="block text-[10px] font-bold text-label">Lokasi buku harga</label>
            <select
              id="pb-lokasi"
              value={lokasi}
              onChange={(e) => setLokasi(e.target.value)}
              className={cn(inputClass, "mt-1")}
            >
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>

          {projects.length > 0 && (
            <div className="min-w-[200px]">
              <label htmlFor="pb-proj" className="block text-[10px] font-bold text-label">Proyek aktif</label>
              <select
                id="pb-proj"
                value={targetProject?.id ?? ""}
                onChange={(e) => {
                  const p = projects.find((x) => x.id === e.target.value);
                  setSelectedProjectId(e.target.value);
                  if (p) setLokasi(p.model.location);
                }}
                className={cn(inputClass, "mt-1")}
              >
                {projects.filter((p) => !p.archived).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}

          {targetProject && (
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-line bg-[#fbfdfc] px-3 py-1.5 text-[11px] font-bold text-ink">
              <input
                type="checkbox"
                checked={projectScopeOnly}
                onChange={(e) => setProjectScopeOnly(e.target.checked)}
              />
              <span>Harga khusus proyek ini</span>
            </label>
          )}
        </div>
      </Card>

      {/* Main component price table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[11px]">
            <thead className="border-b border-line bg-[#f7faf8] text-[10px] font-extrabold uppercase tracking-[0.06em] text-label">
              <tr>
                <th className="px-3 py-2.5">Komponen</th>
                <th className="px-3 py-2.5 text-right">Harga Referensi</th>
                <th className="px-3 py-2.5 text-right">Harga Saya</th>
                <th className="px-3 py-2.5 text-right">Selisih %</th>
                <th className="px-3 py-2.5">Sumber &amp; Tanggal</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const { k, refResolved, bookEntry, myHarga, pct } = row;
                const isEditing = editingKode === k.kode;
                const liveNum = isEditing ? Number(draftHarga.replace(/[^\d.-]/g, "")) : null;
                const livePct = isEditing && liveNum !== null && Number.isFinite(liveNum) ? diffPercent(liveNum, refResolved.harga) : pct;
                const overThreshold = livePct !== null && Math.abs(livePct) > 50;

                return (
                  <tr key={k.kode} className="border-t border-[#eef2f0] align-top hover:bg-[#fafcfb]">
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-ink">{k.uraian}</p>
                      <p className="text-[10px] text-label">{k.kode} · {k.jenis} · per {k.satuan}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-ink">
                      {rupiah(refResolved.harga)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {isEditing ? (
                        <div className="space-y-1.5 text-left">
                          <div className="flex gap-1.5">
                            <input
                              aria-label={`Harga baru ${k.kode}`}
                              type="number"
                              min={0}
                              value={draftHarga}
                              onChange={(e) => setDraftHarga(e.target.value)}
                              className={cn(inputClass, "w-28 text-right font-mono")}
                            />
                            <input
                              aria-label={`Satuan ${k.kode}`}
                              value={draftSatuan}
                              onChange={(e) => setDraftSatuan(e.target.value)}
                              className={cn(inputClass, "w-16")}
                              placeholder={k.satuan}
                            />
                          </div>
                          <input
                            aria-label={`Alasan ${k.kode}`}
                            value={draftAlasan}
                            onChange={(e) => setDraftAlasan(e.target.value)}
                            placeholder={overThreshold ? "Wajib isi alasan (>±50%)…" : "Alasan / catatan (opsional)"}
                            className={cn(inputClass, overThreshold && !draftAlasan.trim() ? "border-warning" : "")}
                          />
                          {!projectScopeOnly && (
                            <input
                              aria-label={`Catatan ${k.kode}`}
                              value={draftCatatan}
                              onChange={(e) => setDraftCatatan(e.target.value)}
                              placeholder="Catatan toko/pemasok"
                              className={inputClass}
                            />
                          )}
                          {overThreshold && (
                            <p className="flex items-center gap-1 text-[10px] font-semibold text-[#b45309]">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Selisih &gt; ±50% dari referensi — wajib isi alasan.
                            </p>
                          )}
                          {editError && (
                            <p className="text-[10px] font-bold text-[#b91c1c]" role="alert">{editError}</p>
                          )}
                        </div>
                      ) : myHarga !== null ? (
                        <span className="font-mono font-extrabold text-accent">{rupiah(myHarga)}</span>
                      ) : (
                        <span className="text-label">— (pakai referensi)</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {livePct !== null ? (
                        <Badge tone={Math.abs(livePct) > 50 ? "amber" : "green"}>
                          {livePct > 0 ? `+${livePct}%` : `${livePct}%`}
                        </Badge>
                      ) : (
                        <span className="text-label">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone={refResolved.sumberJenis === "ssh_daerah" || refResolved.sumberJenis === "input_pengguna" ? "green" : "amber"}>
                        {myHarga !== null ? "input_pengguna" : refResolved.sumberJenis}
                      </Badge>
                      <p className="mt-0.5 max-w-[240px] truncate text-[10px] text-label" title={refResolved.sumber}>
                        {myHarga !== null ? (projectScopeOnly ? "Harga khusus proyek" : bookEntry?.catatan || "Buku Harga Saya") : refResolved.sumber}
                      </p>
                      <p className="text-[10px] text-label">
                        {formatDate(myHarga !== null && bookEntry ? bookEntry.updatedAt : refResolved.tanggalBerlaku)}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex justify-end gap-1">
                        {isEditing ? (
                          <>
                            <Button size="sm" onClick={() => handleSaveEdit(row)}>
                              <Save className="h-3.5 w-3.5" /> Simpan
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => { setEditingKode(null); setEditError(null); }}>
                              Batal
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => startEdit(row)}>
                              Ubah
                            </Button>
                            {myHarga !== null && (
                              <button
                                type="button"
                                aria-label={`Kembalikan ${k.kode} ke referensi`}
                                title="Kembalikan ke referensi"
                                onClick={() =>
                                  projectScopeOnly && targetProject
                                    ? setProjectPriceOverride(targetProject.id, k.kode, null)
                                    : resetPriceBookEntry(k.kode, lokasi)
                                }
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {bookEntry && (
                              <button
                                type="button"
                                aria-label={`Riwayat ${k.kode}`}
                                title="Riwayat versi"
                                onClick={() => setHistoryEntry({ kode: k.kode, entry: bookEntry })}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted hover:text-accent"
                              >
                                <History className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin section: Referensi draft 2026-Q4 */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[13px] font-extrabold text-ink">
              <Layers className="h-4 w-4 text-accent" /> Referensi Draf Resmi (Admin)
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              Hasil ekstraksi riset berstatus <code>draft</code> tidak otomatis mengubah RAB sampai ditinjau dan diterbitkan.
              Jalankan riset ulang di CLI: <code>cd modul-rab-arena &amp;&amp; npx tsx scripts/harga/jalankan-riset.ts --draft-only</code>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={handleLoadDraft} disabled={loadingDraft}>
              {loadingDraft ? "Memuat…" : "Muat Draf 2026-Q4"}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => draftFileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Unggah JSON Draf
            </Button>
            <input ref={draftFileRef} type="file" accept=".json" className="hidden" onChange={handleDraftJsonFile} />
            {draftRefs && (() => {
              const publishableDrafts = draftRefs.filter((r) => r.outlier !== true);
              const cityDrafts = publishableDrafts.filter((r) => {
                const loc = r.lokasi.toLowerCase();
                const sel = lokasi.toLowerCase();
                return loc === sel || loc.includes(sel) || sel.includes(loc);
              });
              const handleCopyCityDrafts = () => {
                let copied = 0;
                for (const item of cityDrafts) {
                  const res = upsertPriceBook({
                    kode: item.komponenKode,
                    lokasi,
                    harga: Math.round(item.harga),
                    satuan: item.satuan,
                    catatan: `Disalin dari draf SSH ${item.lokasi} (${item.sourceId}) — wajib verifikasi harga pasar lokal`,
                    alasan: `Salin referensi draf ${item.periode}`,
                  });
                  if (res.ok) copied++;
                }
                toast(
                  `${copied} komponen disalin ke Harga Saya (${lokasi})`,
                  "Status tetap butuh verifikasi pasar lokal pengguna sebelum penawaran mengikat.",
                  copied > 0 ? "success" : "info",
                );
              };
              return (
                <>
                  {cityDrafts.length > 0 && (
                    <Button variant="secondary" size="sm" onClick={handleCopyCityDrafts}>
                      <Save className="h-3.5 w-3.5" /> Salin {cityDrafts.length} Draf {lokasi} ke Harga Saya
                    </Button>
                  )}
                  {publishableDrafts.length > 0 && (
                    <Button size="sm" onClick={() => publishPriceReferences("2026-Q4", publishableDrafts)}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Terbitkan periode 2026-Q4 ({publishableDrafts.length})
                    </Button>
                  )}
                  {publishableDrafts.length > 0 && hasRemotePublish && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={publishingRemote}
                      onClick={async () => {
                        setPublishingRemote(true);
                        try {
                          const res = await publishReferencesToRemote("2026-Q4", publishableDrafts);
                          if (res.error) {
                            toast("Gagal terbit ke Supabase", res.error, "danger");
                          } else {
                            toast("Tersinkron ke Supabase", `${res.count} referensi terbit berhasil disimpan.`, "success");
                          }
                        } finally {
                          setPublishingRemote(false);
                        }
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" /> {publishingRemote ? "Mengirim ke Supabase…" : "Terbitkan ke Supabase"}
                    </Button>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        {draftRefs && (
          <div className="mt-3 max-h-64 overflow-auto rounded-xl border border-line">
            <table className="w-full text-left text-[10px]">
              <thead className="bg-[#f7faf8] text-label">
                <tr>
                  <th className="px-2.5 py-2">Kode</th>
                  <th className="px-2.5 py-2">Lokasi</th>
                  <th className="px-2.5 py-2 text-right">Harga Draf</th>
                  <th className="px-2.5 py-2">Satuan</th>
                  <th className="px-2.5 py-2 text-right">Diff vs Katalog</th>
                  <th className="px-2.5 py-2">Halaman / Sumber</th>
                </tr>
              </thead>
              <tbody>
                {draftRefs.slice(0, 60).map((r, idx) => {
                  const baseK = state.catalog.komponen.find((c) => c.kode === r.komponenKode);
                  const d = baseK ? diffPercent(r.harga, baseK.harga) : null;
                  const isOutlier = Boolean(r.outlier);
                  return (
                    <tr key={`${r.lokasi}-${r.komponenKode}-${idx}`} className="border-t border-[#eef2f0]">
                      <td className="px-2.5 py-1.5 font-mono font-bold text-ink">
                        {r.komponenKode}
                        {isOutlier && <Badge tone="amber" className="ml-1">outlier</Badge>}
                      </td>
                      <td className="px-2.5 py-1.5">{r.lokasi}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-bold">{rupiah(r.harga)}</td>
                      <td className="px-2.5 py-1.5">{r.satuan}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        {d !== null ? (
                          <Badge tone={isOutlier ? "amber" : "green"}>{d > 0 ? `+${d}%` : `${d}%`}</Badge>
                        ) : "—"}
                      </td>
                      <td className="px-2.5 py-1.5 text-label">{r.sourceId}{r.halaman ? ` hlm. ${r.halaman}` : ""}{r.catatanTinjau ? ` · ${r.catatanTinjau}` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* History drawer / modal */}
      <Modal
        open={Boolean(historyEntry)}
        onClose={() => setHistoryEntry(null)}
        title={historyEntry ? `Riwayat Versi · ${historyEntry.kode} (${historyEntry.entry.lokasi})` : ""}
        description="Riwayat perubahan harga buku pengguna."
      >
        {historyEntry && (
          <div className="space-y-2 text-[12px]">
            <div className="rounded-xl border border-[#c9e7da] bg-[#f4fbf7] p-2.5">
              <p className="font-bold text-ink">Versi {historyEntry.entry.versi} (aktif) · {rupiah(historyEntry.entry.harga)} / {historyEntry.entry.satuan}</p>
              <p className="text-[11px] text-muted">{formatDate(historyEntry.entry.updatedAt)}{historyEntry.entry.alasan ? ` · Alasan: ${historyEntry.entry.alasan}` : ""}</p>
            </div>
            {(historyEntry.entry.history ?? []).map((h, i) => (
              <div key={i} className="rounded-xl border border-line p-2.5 text-[11px]">
                <p className="font-semibold text-ink">{rupiah(h.harga)} · {formatDate(h.at)}</p>
                {h.alasan && <p className="text-muted">Alasan: {h.alasan}</p>}
              </div>
            ))}
            {historyEntry.entry.history.length === 0 && (
              <p className="text-[11px] text-label">Belum ada revisi sebelumnya.</p>
            )}
          </div>
        )}
      </Modal>

      {/* CSV import modal */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Impor Buku Harga (CSV saja)"
        description="Format kolom: kode,lokasi,harga,satuan,catatan"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCsvOpen(false)}>Tutup</Button>
            <Button onClick={handleImportCsv}>Terapkan CSV</Button>
          </div>
        }
      >
        <div className="space-y-2">
          <div className="flex justify-between">
            <Field label="Tempel CSV atau pilih file .csv" htmlFor="pb-csv-text">
              <span className="sr-only">CSV</span>
            </Field>
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="text-[11px] font-bold text-accent underline"
            >
              Pilih berkas .csv
            </button>
            <input
              ref={csvFileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setCsvText(await f.text());
                e.target.value = "";
              }}
            />
          </div>
          <textarea
            id="pb-csv-text"
            rows={6}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"kode,lokasi,harga,satuan,catatan\nB.SMN,Kota Yogyakarta,72000,sak,Toko Besi Baru"}
            className={cn(inputClass, "font-mono text-[11px]")}
          />
          {csvReport && (
            <div className="rounded-xl border border-line bg-[#f8faf9] p-2.5 text-[11px]">
              <p className="font-bold text-ink">{csvReport.imported} baris berhasil diimpor.</p>
              {csvReport.errors.map((err, i) => (
                <p key={i} className="text-[#b91c1c]">{err}</p>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
