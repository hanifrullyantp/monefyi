import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");
const KATALOG_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/katalog.json");
const PEMETAAN_PATH = path.join(REPO_ROOT, "data/katalog/se-47-2026/pemetaan-katalog.json");

interface RawPemetaanEntry {
  analisisId?: string;
  catatan?: string;
  alasan?: string;
}

const katalog = JSON.parse(fs.readFileSync(KATALOG_PATH, "utf8")) as {
  komponen: Array<Record<string, unknown>>;
  analisis: Array<Record<string, unknown>>;
  workItems?: Array<Record<string, unknown>>;
  [k: string]: unknown;
};

const pemetaan = JSON.parse(fs.readFileSync(PEMETAAN_PATH, "utf8")) as {
  pemetaan?: RawPemetaanEntry[];
  items?: RawPemetaanEntry[];
  [k: string]: unknown;
};

const diubahIds = new Set<string>();
const pemetaanText = fs.readFileSync(PEMETAAN_PATH, "utf8");
for (const entry of [...(pemetaan.pemetaan ?? []), ...(pemetaan.items ?? [])]) {
  const blob = JSON.stringify(entry);
  if (/ditambahkan modul/i.test(blob) && typeof entry.analisisId === "string") {
    diubahIds.add(entry.analisisId);
  }
}
// Cadangan bila struktur pemetaan memakai key berbeda: scan baris per objek
if (diubahIds.size === 0 && /ditambahkan modul/i.test(pemetaanText)) {
  const scan = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(scan);
    } else if (node && typeof node === "object") {
      const rec = node as Record<string, unknown>;
      if (/ditambahkan modul/i.test(JSON.stringify(rec))) {
        const id = rec.analisisId ?? rec.id ?? rec.targetId;
        if (typeof id === "string") diubahIds.add(id);
      }
      Object.values(rec).forEach(scan);
    }
  };
  scan(pemetaan);
}

let komponenCount = 0;
katalog.komponen = katalog.komponen.map((row) => {
  komponenCount++;
  const sumber = String(row.sumber ?? "");
  const sumberJenis = /asumsi|belum diverifikasi/i.test(sumber)
    ? "asumsi"
    : /contoh/i.test(sumber)
      ? "contoh"
      : row.sumberJenis ?? "asumsi";
  const wilayah = String(row.wilayah ?? "Indonesia");
  const lokasi = /^indonesia$/i.test(wilayah) || !wilayah ? "nasional" : wilayah;
  return {
    ...row,
    sumberJenis,
    lokasi,
  };
});

const counts = { se47: 0, se47_diubah: 0, komposit: 0 };
katalog.analisis = katalog.analisis.map((row) => {
  const id = String(row.id ?? "");
  let jenisAnalisis: "se47" | "se47_diubah" | "komposit";
  if (id.startsWith("A.")) {
    jenisAnalisis = "komposit";
  } else if (diubahIds.has(id)) {
    jenisAnalisis = "se47_diubah";
  } else {
    jenisAnalisis = "se47";
  }
  counts[jenisAnalisis]++;
  return {
    ...row,
    jenisAnalisis,
  };
});

fs.writeFileSync(KATALOG_PATH, JSON.stringify(katalog, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ komponenCount, diubahMatched: diubahIds.size, analisisCounts: counts }, null, 2));

