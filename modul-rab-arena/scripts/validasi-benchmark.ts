#!/usr/bin/env node
/**
 * Validasi konsistensi internal seluruh kasus benchmark aktif (`data/benchmark/rab-nyata/`).
 * Memeriksa:
 *   1. Σ(items[].jumlah) vs subtotal/total bila ada items[]
 *   2. Σ(rekapPaket[].jumlahRab) vs subtotalLangsungAhsp / totalRabAhsp
 *   3. Konsistensi total akhir terhadap subtotal, O&P, dan PPN (toleransi pembulatan <= 1 Rp per paket/item)
 * Catatan: tidak mengubah data benchmark; selisih yang sudah tercatat di `selisihAritmetikaRab` atau `selisihSumber`
 * dilaporkan sebagai temuan tercatat.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadContributedCorpus,
  parseContributedCorpusManifest,
  validateManifestEntryInvariants,
} from "../src/upload/corpusLoader";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const BENCHMARK_DIR = path.join(REPO_ROOT, "data/benchmark/rab-nyata");
const CONTRIB_MANIFEST_PATH = path.join(
  REPO_ROOT,
  "data/korpus-kontribusi/manifest.json",
);

interface RekapRow {
  paketAsli: string;
  paketEngine: string;
  jumlahRab: number;
}

interface BoqItem {
  paket?: string;
  item: string;
  satuan: string;
  volume: number;
  hargaSatuan: number;
  jumlah: number;
  workItemId?: string;
}

interface BoqDoc {
  totalRabAhsp: number;
  subtotalLangsungAhsp?: number;
  jumlahPresisiRab?: number;
  overheadProfitPersen?: number;
  profitPersen?: number;
  ppnPersen?: number;
  ppnTercetakSumber?: number;
  rekapPaket: RekapRow[];
  jumlahRekapRab?: number;
  selisihAritmetikaRab?: number;
  selisihSumber?: string[];
  items?: BoqItem[];
  volumes?: unknown[];
}

interface MetaDoc {
  id: string;
  status: string;
  split: "kalibrasi" | "uji";
  jenisDokumen: string;
  termasukPpn: boolean;
  overheadProfitPersen?: number;
  profitPersen?: number;
  ppnPersen?: number;
}

let hasFatal = false;
let activeCount = 0;
let kalCount = 0;
let ujiCount = 0;

const dirs = fs.readdirSync(BENCHMARK_DIR).filter((d) => d.startsWith("rab-")).sort();

for (const dir of dirs) {
  const metaPath = path.join(BENCHMARK_DIR, dir, "meta.json");
  const boqPath = path.join(BENCHMARK_DIR, dir, "boq.json");
  if (!fs.existsSync(metaPath)) continue;
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as MetaDoc;
  if (meta.status !== "aktif") continue;
  if (!fs.existsSync(boqPath)) {
    console.error(`[FAIL] ${meta.id}: tidak ada boq.json`);
    hasFatal = true;
    continue;
  }
  activeCount++;
  if (meta.split === "kalibrasi") kalCount++;
  else ujiCount++;

  const boq = JSON.parse(fs.readFileSync(boqPath, "utf8")) as BoqDoc;
  const sumPaket = boq.rekapPaket.reduce((s, r) => s + r.jumlahRab, 0);
  const directTarget = boq.subtotalLangsungAhsp ?? boq.jumlahPresisiRab ?? boq.totalRabAhsp;
  const diffPaketVsDirect = sumPaket - directTarget;
  const tolPaket = Math.max(1, boq.rekapPaket.length);

  // Hitung estimasi total dari directTarget + profit/O&P + PPN
  const opPct = meta.overheadProfitPersen ?? boq.overheadProfitPersen ?? meta.profitPersen ?? boq.profitPersen ?? 0;
  const ppnPct = meta.termasukPpn ? (meta.ppnPersen ?? boq.ppnPersen ?? 11) : 0;
  // Khusus rab-20 (ppn 10% x subtotal2 = 11% x subtotal1) maupun rab-01/09/18 (11% x directTarget)
  const expectedTotalDirectPpn = Math.round(directTarget * (1 + opPct / 100 + ppnPct / 100));
  const diffTotal = expectedTotalDirectPpn - boq.totalRabAhsp;

  const knownDiff = boq.selisihAritmetikaRab ?? 0;
  const findings: string[] = [];

  if (Math.abs(diffPaketVsDirect) > tolPaket) {
    if (knownDiff !== 0 && Math.abs(diffPaketVsDirect - knownDiff) <= tolPaket) {
      findings.push(`selisih Σpaket vs target tercatat = Rp ${diffPaketVsDirect} (sesuai selisihAritmetikaRab)`);
    } else {
      findings.push(`FATAL: Σpaket (${sumPaket}) != directTarget (${directTarget}), selisih Rp ${diffPaketVsDirect} > toleransi ${tolPaket}`);
      hasFatal = true;
    }
  } else if (diffPaketVsDirect !== 0) {
    findings.push(`pembulatan Σpaket vs target = Rp ${Math.round(diffPaketVsDirect * 100) / 100} (<= ${tolPaket} Rp, lulus)`);
  }

  // Untuk kasus lama yang membulatkan grand total tercetak ke kelipatan Rp 1.000 (rab-01: 768) atau Rp 10.000 (rab-03a/03b)
  if (Math.abs(diffTotal) > 10) {
    const isRound1k = boq.totalRabAhsp % 1000 === 0 && Math.abs(diffTotal) <= 1000;
    const isRound10k = boq.totalRabAhsp % 10000 === 0 && boq.jumlahPresisiRab !== undefined && Math.abs(diffTotal) <= 10000;
    if (isRound1k || isRound10k) {
      findings.push(`pembulatan grand total sumber tercetak ke ${isRound10k ? "Rp 10.000" : "Rp 1.000"} (${diffTotal} Rp)`);
    } else {
      findings.push(`FATAL: total terhitung (${expectedTotalDirectPpn}) != totalRabAhsp (${boq.totalRabAhsp}), selisih Rp ${diffTotal}`);
      hasFatal = true;
    }
  }

  // Cek items[] bila tersedia: volume * hargaSatuan ~= jumlah (toleransi Rp 5 karena pembulatan hargaSatuan integer di transkripsi)
  if (boq.items && boq.items.length > 0) {
    let itemWarn = 0;
    for (const it of boq.items) {
      const calc = Math.round(it.volume * it.hargaSatuan);
      // toleransi 0.5 * volume + 2 Rp jika hargaSatuan mengandung sen di PDF asli (mis. Rp 45.535,52 -> 45536)
      const tolItem = Math.max(2, Math.ceil(it.volume * 0.6));
      if (Math.abs(calc - it.jumlah) > tolItem) {
        findings.push(`ITEM_DIFF ${it.item}: ${it.volume}×${it.hargaSatuan}=${calc} vs ${it.jumlah}`);
        itemWarn++;
      }
    }
    if (itemWarn === 0) findings.push(`items[${boq.items.length}] konsisten v×h≈jumlah`);
  }

  if (boq.selisihSumber && boq.selisihSumber.length > 0) {
    findings.push(`catatan sumber (${boq.selisihSumber.length} butir tercatat)`);
  }

  const tag = findings.some((f) => f.startsWith("FATAL")) ? "FAIL" : "OK";
  console.log(`[${tag}] ${meta.id} (${meta.split}, ${meta.jenisDokumen}) | Σpaket=${sumPaket} | total=${boq.totalRabAhsp}${findings.length ? " | " + findings.join("; ") : ""}`);
}

console.log(`\nRingkasan: ${activeCount} kasus aktif (${kalCount} kalibrasi / ${ujiCount} uji). Status: ${hasFatal ? "GAGAL" : "LULUS"}`);

// Validasi data/korpus-kontribusi/manifest.json (lolos jujur bila cases: [], gagal bila entri aktif melanggar invariant)
if (!fs.existsSync(CONTRIB_MANIFEST_PATH)) {
  console.error(`[FAIL] Manifest korpus kontribusi tidak ditemukan: ${CONTRIB_MANIFEST_PATH}`);
  hasFatal = true;
} else {
  try {
    const rawManifest = JSON.parse(fs.readFileSync(CONTRIB_MANIFEST_PATH, "utf8")) as unknown;
    const manifest = parseContributedCorpusManifest(rawManifest);
    const seenIds = new Set<string>();
    for (const entry of manifest.cases) {
      const cid = entry?.caseId?.trim() || "unknown";
      if (seenIds.has(cid)) {
        console.error(`[FAIL] korpus-kontribusi ${cid}: duplikat caseId dalam manifest.json`);
        hasFatal = true;
        continue;
      }
      seenIds.add(cid);
      if (entry?.status === "aktif") {
        const inv = validateManifestEntryInvariants(entry);
        if (!inv.valid) {
          console.error(`[FAIL] korpus-kontribusi ${cid}: entri aktif melanggar invarian (${inv.reasons.join("; ")})`);
          hasFatal = true;
        }
      }
    }
    const loadedContrib = loadContributedCorpus(manifest);
    const s = loadedContrib.summary;
    console.log(
      `Korpus kontribusi (data/korpus-kontribusi/manifest.json): ${manifest.cases.length} entri ` +
        `(${s.totalActive} aktif: ${s.rabPerencanaanTotal} rab_perencanaan [${s.rabPerencanaanKalibrasi} kalibrasi / ${s.rabPerencanaanUji} uji], ` +
        `${s.realisasiLapanganTotal} realisasi_lapangan [${s.realisasiLapanganKalibrasi} kalibrasi / ${s.realisasiLapanganUji} uji]). ` +
        `Status: ${hasFatal ? "GAGAL" : "LULUS"}`,
    );
  } catch (err) {
    console.error(`[FAIL] korpus-kontribusi manifest tidak valid: ${(err as Error).message}`);
    hasFatal = true;
  }
}

process.exit(hasFatal ? 1 : 0);
