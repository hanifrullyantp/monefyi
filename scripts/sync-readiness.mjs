#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const LEDGER_PATH = path.join(ROOT, 'data/readiness/froyek-readiness.json');
const DOCS_BUNDLE_PATH = path.join(ROOT, 'data/readiness/froyek-docs-bundle.generated.json');
const SVG_SOURCE_PATH = path.join(ROOT, 'docs/architecture/alur-kerja-froyek.svg');
const LANDING_JSON_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-readiness.generated.json');
const LANDING_DOCS_BUNDLE_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-docs-bundle.generated.json');
const LANDING_SVG_PATH = path.join(ROOT, 'apps/landing/public/brand/alur-kerja-froyek.svg');
const WEB_DIAGRAM_TS_PATH = path.join(ROOT, 'apps/web/src/components/admin/workflowDiagramUri.ts');
const SUMMARY_MD_PATH = path.join(ROOT, 'docs/readiness/READINESS-SUMMARY.md');
const WORKSPACE_PATH = path.join(ROOT, 'data/readiness/froyek-workspace.json');
const LANDING_WORKSPACE_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-workspace.generated.json');
const SYSTEM_INDEX_PATH = path.join(ROOT, 'data/readiness/froyek-system-index.generated.json');
const FEATURE_TREE_PATH = path.join(ROOT, 'data/readiness/froyek-feature-tree.json');
const WEB_SYSTEM_INDEX_PATH = path.join(ROOT, 'apps/web/src/data/froyek-system-index.generated.json');
const WEB_FEATURE_TREE_PATH = path.join(ROOT, 'apps/web/src/data/froyek-feature-tree.generated.json');
const LANDING_SYSTEM_INDEX_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-system-index.generated.json');
const LANDING_FEATURE_TREE_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-feature-tree.generated.json');
const KANBAN_SNAPSHOT_PATH = path.join(ROOT, 'data/readiness/froyek-kanban-snapshot.json');
const LANDING_KANBAN_SNAPSHOT_PATH = path.join(ROOT, 'apps/landing/src/data/froyek-kanban-snapshot.generated.json');

const RUBRIC_KEYS = [
  'stabilitas',
  'akurasiData',
  'kelengkapanFitur',
  'keamananDeploy',
  'pengujianOtomatis',
];

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncate(str, maxLen) {
  const clean = String(str ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function readJsonIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function computeModuleReadiness(mod, weights) {
  let raw = 0;
  for (const key of RUBRIC_KEYS) {
    raw += (Number(mod.subScores?.[key]) || 0) * (Number(weights?.[key]) || 0);
  }
  const rawScore = Math.round(raw);
  const criticalCount = (mod.remainingItems || []).filter((r) => r.severity === 'KRITIS').length;

  let score = rawScore;
  let capReason = null;
  if (criticalCount >= 2) {
    score = Math.min(rawScore, 52);
    capReason =
      score < rawScore
        ? `Dibatasi maks. 52/100 karena masih ada ${criticalCount} blocker KRITIS terbuka.`
        : `Berstatus INDIKATIF/BELUM SIAP karena masih ada ${criticalCount} blocker KRITIS terbuka.`;
  } else if (criticalCount === 1) {
    score = Math.min(rawScore, 74);
    capReason = `Dibatasi maks. 74/100 karena masih ada 1 blocker KRITIS terbuka.`;
  }

  let status;
  if (criticalCount >= 2) {
    status = score < 40 ? 'BELUM_LAYAK' : 'INDIKATIF_BETA';
  } else if (criticalCount === 1) {
    status = score < 55 ? 'INDIKATIF_BETA' : 'SIAP_TERBATAS';
  } else if (score >= 80 && mod.maxStatus === 'SIAP_TERBATAS') {
    status = 'SIAP_TERBATAS';
    capReason = mod.capReason || 'Dibatasi SIAP_TERBATAS sesuai aturan Anti-Penggelembungan Nilai.';
  } else if (score >= 80) {
    status = 'SIAP_PAKAI';
  } else if (score >= 60) {
    status = 'SIAP_TERBATAS';
  } else {
    status = 'INDIKATIF_BETA';
  }

  return {
    ...mod,
    rawScore,
    score,
    status,
    capReason,
  };
}

export function computeLedgerReadiness(ledger) {
  const weights = ledger.rubricWeights;
  const totalWeight = ledger.modules.reduce((acc, m) => acc + Math.max(0, Number(m.weight) || 0), 0);
  if (totalWeight <= 0) {
    throw new Error('Total bobot modul harus lebih besar dari 0');
  }
  if (Math.abs(totalWeight - 1.0) > 1e-6) {
    console.error(
      `[sync-readiness] FATAL: Total bobot modul = ${totalWeight.toFixed(4)}, harus tepat 1.00 ` +
        `(selisih ${Math.abs(totalWeight - 1.0).toFixed(4)} > 1e-6). Perbaiki field "weight" di ` +
        `data/readiness/froyek-readiness.json agar jumlahnya 1.00. Pembagi tidak dinormalisasi diam-diam.`,
    );
    process.exit(1);
  }

  const modules = ledger.modules.map((m) => computeModuleReadiness(m, weights));
  const moduleIds = new Set(modules.map((m) => m.id));

  for (const rel of ledger.relations || []) {
    if (!moduleIds.has(rel.from)) {
      throw new Error(`Relasi "${rel.id}" merujuk modul asal yang tidak dikenal: ${rel.from}`);
    }
    if (!moduleIds.has(rel.to)) {
      throw new Error(`Relasi "${rel.id}" merujuk modul tujuan yang tidak dikenal: ${rel.to}`);
    }
  }

  const rawWeightedScore = Math.round(
    modules.reduce((acc, m) => acc + m.rawScore * Math.max(0, Number(m.weight) || 0), 0),
  );

  const totalDone = modules.reduce((acc, m) => acc + (m.doneItems?.length || 0), 0);
  const totalRemaining = modules.reduce((acc, m) => acc + (m.remainingItems?.length || 0), 0);
  const criticalBlockers = modules.reduce(
    (acc, m) => acc + (m.remainingItems || []).filter((r) => r.severity === 'KRITIS').length,
    0,
  );

  let overallScore = rawWeightedScore;
  let overallCapReason = null;
  if (criticalBlockers >= 2) {
    overallScore = Math.min(rawWeightedScore, 52);
    overallCapReason = `Skor ekosistem dibatasi maks. 52/100 karena masih ada ${criticalBlockers} blocker KRITIS terbuka.`;
  } else if (criticalBlockers === 1) {
    overallScore = Math.min(rawWeightedScore, 74);
    overallCapReason = 'Skor ekosistem dibatasi maks. 74/100 karena masih ada 1 blocker KRITIS terbuka.';
  }

  let verdictCode = 'BELUM_SIAP';
  let verdictLabel = 'BELUM SIAP — Risiko Tinggi Jika Dipakai Operasional';
  if (criticalBlockers === 0 && overallScore >= 88) {
    verdictCode = 'SIAP_PRODUKSI';
    verdictLabel = 'SIAP PRODUKSI PENUH — Terkalibrasi & Terverifikasi';
  } else if (overallScore >= 60 || criticalBlockers > 0) {
    if (overallScore < 50) {
      verdictCode = 'BELUM_SIAP';
      verdictLabel = 'BELUM SIAP — Terlalu Banyak Blocker Kritis Terbuka';
    } else if (criticalBlockers > 0) {
      verdictCode = 'BETA_TERKENDALI';
      verdictLabel = 'BETA TERKENDALI — Layak Uji Internal & Penawaran Terbatas, Belum Layak Otomatisasi Penuh';
    } else if (overallScore >= 82) {
      verdictCode = 'SIAP_PRODUKSI';
      verdictLabel = 'SIAP PRODUKSI — Seluruh Jalur Kritis Lulus';
    } else {
      verdictCode = 'BETA_TERKENDALI';
      verdictLabel = 'SIAP TERBATAS — Perlu Penyempurnaan Non-Kritis';
    }
  }

  return {
    ...ledger,
    modules,
    overall: {
      ...ledger.overall,
      score: overallScore,
      rawWeightedScore,
      capReason: overallCapReason,
      verdictCode,
      verdictLabel,
      totalDone,
      totalRemaining,
      criticalBlockers,
    },
  };
}

const STATUS_PALETTE = {
  SIAP_PAKAI: { hdr: '#059669', hdr2: '#157F5F', badgeBg: '#D1FAE5', badgeText: '#065F46', border: '#6EE7B7', soft: '#ECFDF5' },
  SIAP_TERBATAS: { hdr: '#0369A1', hdr2: '#0284C7', badgeBg: '#E0F2FE', badgeText: '#0369A1', border: '#7DD3FC', soft: '#F0F9FF' },
  INDIKATIF_BETA: { hdr: '#B45309', hdr2: '#D97706', badgeBg: '#FEF3C7', badgeText: '#92400E', border: '#FCD34D', soft: '#FFFBEB' },
  BELUM_LAYAK: { hdr: '#BE123C', hdr2: '#E11D48', badgeBg: '#FFE4E6', badgeText: '#9F1239', border: '#FDA4AF', soft: '#FFF1F2' },
};

function generateDynamicSvg(computed) {
  const width = 2460;
  const groupsMeta = Array.isArray(computed.stageGroups) && computed.stageGroups.length > 0
    ? computed.stageGroups
    : [
        { id: 'row1', title: 'Tahap Hulu', layout: 'grid' },
        { id: 'row2', title: 'Tahap Hilir', layout: 'grid' },
        { id: 'extensions', title: 'Modul Ekspansi', layout: 'grid' },
        { id: 'foundation', title: 'Lapisan Fondasi & Infrastruktur', layout: 'banner' },
      ];

  const grouped = new Map();
  for (const g of groupsMeta) grouped.set(g.id, []);
  for (const mod of computed.modules) {
    const gid = mod.stageGroup || 'extensions';
    if (!grouped.has(gid)) {
      grouped.set(gid, []);
      groupsMeta.push({ id: gid, title: `Bagian Dinamis (${gid})`, layout: 'grid' });
    }
    grouped.get(gid).push(mod);
  }

  const gridGroups = groupsMeta.filter((g) => g.layout !== 'banner' && (grouped.get(g.id) || []).length > 0);
  const bannerGroups = groupsMeta.filter((g) => g.layout === 'banner' && (grouped.get(g.id) || []).length > 0);

  const rowTopStart = 186;
  const cardH = 440;
  const rowGap = 112;
  const bannerH = 228;
  const totalHeight = rowTopStart + gridGroups.length * (cardH + rowGap) + bannerGroups.length * (bannerH + 54) + 40;

  const lines = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${totalHeight}" width="${width}" height="${totalHeight}" style="display:block;max-width:100%;height:auto" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">`);
  lines.push(`  <defs>
    <pattern id="dotGrid" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="#CBD5E1" opacity="0.5" />
    </pattern>
    <filter id="cardShadow" x="-4%" y="-4%" width="108%" height="112%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#0F172A" flood-opacity="0.07" />
    </filter>
    <marker id="arrowEmerald" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
      <path d="M 1 1 L 11 6 L 1 11 z" fill="#157F5F" />
    </marker>
    <marker id="arrowSky" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
      <path d="M 1 1 L 11 6 L 1 11 z" fill="#0284C7" />
    </marker>
    <marker id="arrowViolet" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
      <path d="M 1 1 L 11 6 L 1 11 z" fill="#6D28D9" />
    </marker>
  </defs>`);

  lines.push(`  <rect width="${width}" height="${totalHeight}" fill="#F4F7F5" />`);
  lines.push(`  <rect width="${width}" height="${totalHeight}" fill="url(#dotGrid)" />`);

  // Header
  lines.push(`  <g transform="translate(60, 32)">
    <rect width="2340" height="118" rx="22" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" filter="url(#cardShadow)" />
    <rect width="12" height="118" rx="6" fill="#059669" />
    <rect x="34" y="18" width="340" height="24" rx="12" fill="#E3F7EC" stroke="#A7D7C6" />
    <text x="204" y="34" font-size="11.5" font-weight="800" fill="#065F46" text-anchor="middle" letter-spacing="1">HELICOPTER VIEW DINAMIS FROYEK.COM</text>
    <text x="34" y="74" font-size="30" font-weight="800" fill="#0F172A">Alur Kerja &amp; Kesiapan Jujur Ekosistem Froyek</text>
    <text x="34" y="99" font-size="14" font-weight="500" fill="#475569">${escXml(computed.overall.verdictLabel)} · ${computed.modules.length} Bagian · ${(computed.relations || []).length} Relasi Terdaftar</text>
    <g transform="translate(1985, 16)">
      <rect width="328" height="86" rx="16" fill="#0F172A" />
      <text x="20" y="28" font-size="11" font-weight="700" fill="#94A3B8">SKOR KESELURUHAN JUJUR</text>
      <text x="20" y="64" font-size="34" font-weight="900" fill="#FCD34D">${computed.overall.score}<tspan font-size="16" fill="#94A3B8">/100</tspan></text>
      <text x="150" y="42" font-size="12" font-weight="700" fill="#FDA4AF">${computed.overall.criticalBlockers} Blocker KRITIS</text>
      <text x="150" y="62" font-size="12" font-weight="600" fill="#6EE7B7">${computed.overall.totalDone} Selesai / ${computed.overall.totalRemaining} Sisa</text>
    </g>
  </g>`);

  const nodeBoxes = new Map();
  let curY = rowTopStart;
  const padX = 60;
  const usableW = 2280;

  gridGroups.forEach((group, gIdx) => {
    const mods = grouped.get(group.id) || [];
    const n = mods.length;
    const gap = n >= 4 ? 70 : 120;
    const cardW = Math.floor((usableW - gap * Math.max(0, n - 1)) / Math.max(1, n));

    lines.push(`  <text x="${padX}" y="${curY - 12}" font-size="13" font-weight="800" fill="#334155" letter-spacing="0.6">${escXml(group.title.toUpperCase())}</text>`);

    mods.forEach((mod, i) => {
      const x = padX + i * (cardW + gap);
      const y = curY;
      nodeBoxes.set(mod.id, { x, y, w: cardW, h: cardH });
      const pal = STATUS_PALETTE[mod.status] || STATUS_PALETTE.INDIKATIF_BETA;
      const crit = (mod.remainingItems || []).filter((r) => r.severity === 'KRITIS').length;

      lines.push(`  <g transform="translate(${x}, ${y})">
    <rect width="${cardW}" height="${cardH}" rx="18" fill="#FFFFFF" stroke="${pal.border}" stroke-width="2" filter="url(#cardShadow)" />
    <path d="M 0 18 Q 0 0 18 0 L ${cardW - 18} 0 Q ${cardW} 0 ${cardW} 18 L ${cardW} 68 L 0 68 Z" fill="${pal.hdr}" />
    <rect x="18" y="16" width="38" height="36" rx="10" fill="#FFFFFF" fill-opacity="0.2" />
    <text x="37" y="40" font-size="15" font-weight="800" fill="#FFFFFF" text-anchor="middle">${escXml(mod.code)}</text>
    <text x="68" y="34" font-size="16.5" font-weight="800" fill="#FFFFFF">${escXml(truncate(mod.shortName, 32))}</text>
    <text x="68" y="53" font-size="11.5" font-weight="500" fill="#F8FAFC" opacity="0.9">${escXml(truncate(mod.domainRoute, 48))}</text>

    <rect x="18" y="84" width="${cardW - 36}" height="56" rx="12" fill="${pal.soft}" stroke="${pal.border}" />
    <text x="32" y="119" font-size="28" font-weight="900" fill="${pal.badgeText}">${mod.score}<tspan font-size="13" fill="#64748B">/100</tspan></text>
    <rect x="${cardW - 170}" y="98" width="136" height="26" rx="13" fill="${pal.badgeBg}" stroke="${pal.border}" />
    <text x="${cardW - 102}" y="115" font-size="10.5" font-weight="800" fill="${pal.badgeText}" text-anchor="middle">${escXml(mod.status)}</text>

    <text x="20" y="164" font-size="11.5" font-weight="800" fill="#065F46">SUDAH SELESAI (${mod.doneItems.length})</text>`);

      (mod.doneItems || []).slice(0, 3).forEach((d, di) => {
        lines.push(`    <text x="20" y="${186 + di * 22}" font-size="12" fill="#1E293B">✓ ${escXml(truncate(d.title, Math.floor(cardW / 8.2)))}</text>`);
      });

      lines.push(`    <line x1="18" y1="252" x2="${cardW - 18}" y2="252" stroke="#E2E8F0" />`);
      lines.push(`    <text x="20" y="274" font-size="11.5" font-weight="800" fill="${crit > 0 ? '#BE123C' : '#92400E'}">BELUM SELESAI / BLOCKER (${mod.remainingItems.length} · ${crit} KRITIS)</text>`);

      (mod.remainingItems || []).slice(0, 3).forEach((r, ri) => {
        const badgeFill = r.severity === 'KRITIS' ? '#E11D48' : r.severity === 'TINGGI' ? '#D97706' : '#64748B';
        lines.push(`    <rect x="20" y="${288 + ri * 30}" width="54" height="18" rx="9" fill="${badgeFill}" />`);
        lines.push(`    <text x="47" y="${300 + ri * 30}" font-size="9.5" font-weight="800" fill="#FFFFFF" text-anchor="middle">${escXml(r.severity)}</text>`);
        lines.push(`    <text x="82" y="${301 + ri * 30}" font-size="12" fill="#334155">${escXml(truncate(r.title, Math.floor((cardW - 100) / 7.2)))}</text>`);
      });

      lines.push(`    <rect x="18" y="${cardH - 48}" width="${cardW - 36}" height="32" rx="10" fill="#F8FAFC" stroke="#E2E8F0" />
    <text x="${cardW / 2}" y="${cardH - 27}" font-size="11" font-weight="700" fill="#475569" text-anchor="middle">${escXml(truncate(mod.capReason || `Target ${mod.targetScore}/100 · Bobot ${Math.round(mod.weight * 100)}%`, 58))}</text>
  </g>`);
    });

    // Horizontal connectors inside same grid row
    for (let i = 0; i < mods.length - 1; i++) {
      const a = mods[i];
      const b = mods[i + 1];
      const rel = (computed.relations || []).find(
        (r) => (r.from === a.id && r.to === b.id) || (r.kind === 'sync_2way' && r.from === b.id && r.to === a.id),
      );
      if (rel) {
        const boxA = nodeBoxes.get(a.id);
        const boxB = nodeBoxes.get(b.id);
        const x1 = boxA.x + boxA.w + 4;
        const x2 = boxB.x - 10;
        const midY = boxA.y + cardH / 2;
        if (rel.kind === 'sync_2way') {
          lines.push(`  <line x1="${x1}" y1="${midY - 14}" x2="${x2}" y2="${midY - 14}" stroke="#0284C7" stroke-width="3.5" marker-end="url(#arrowSky)" />`);
          lines.push(`  <line x1="${x2}" y1="${midY + 14}" x2="${x1}" y2="${midY + 14}" stroke="#157F5F" stroke-width="3.5" marker-end="url(#arrowEmerald)" />`);
        } else {
          lines.push(`  <line x1="${x1}" y1="${midY}" x2="${x2}" y2="${midY}" stroke="#157F5F" stroke-width="3.5" marker-end="url(#arrowEmerald)" />`);
        }
        lines.push(`  <rect x="${(x1 + x2) / 2 - 54}" y="${midY - 46}" width="108" height="24" rx="12" fill="#FFFFFF" stroke="#BAE6FD" />`);
        lines.push(`  <text x="${(x1 + x2) / 2}" y="${midY - 30}" font-size="10.5" font-weight="800" fill="#0369A1" text-anchor="middle">${escXml(truncate(rel.label, 18))}</text>`);
      }
    }

    if (gIdx < gridGroups.length - 1) {
      const busY = curY + cardH + rowGap / 2;
      lines.push(`  <path d="M 1200 ${curY + cardH} L 1200 ${busY} L 440 ${busY} L 440 ${curY + cardH + rowGap - 14}" fill="none" stroke="#157F5F" stroke-width="3.5" marker-end="url(#arrowEmerald)" />`);
      lines.push(`  <rect x="700" y="${busY - 18}" width="420" height="34" rx="17" fill="#FFFFFF" stroke="#A7D7C6" stroke-width="1.5" />`);
      lines.push(`  <text x="910" y="${busY + 3}" font-size="12" font-weight="800" fill="#065F46" text-anchor="middle">Alur Terintegrasi Antar-Tahap (Sesuai Relasi Terdaftar)</text>`);
    }

    curY += cardH + rowGap;
  });

  // Feedback Loop on Right Edge if any feedback relation exists
  const fbRel = (computed.relations || []).find((r) => r.kind === 'feedback');
  if (fbRel && nodeBoxes.has(fbRel.from) && nodeBoxes.has(fbRel.to)) {
    const fromBox = nodeBoxes.get(fbRel.from);
    const toBox = nodeBoxes.get(fbRel.to);
    const rx = 2395;
    lines.push(`  <path d="M ${fromBox.x + fromBox.w} ${fromBox.y + 220} L ${rx} ${fromBox.y + 220} L ${rx} ${toBox.y + 220} L ${toBox.x + toBox.w + 10} ${toBox.y + 220}" fill="none" stroke="#6D28D9" stroke-width="3.5" stroke-dasharray="10 7" marker-end="url(#arrowViolet)" />`);
    const midY = (fromBox.y + toBox.y) / 2 + 220;
    lines.push(`  <g transform="translate(${rx}, ${midY})">
      <rect x="-22" y="-128" width="44" height="256" rx="22" fill="#F5F3FF" stroke="#C4B5FD" stroke-width="1.5" />
      <text x="0" y="5" font-size="12" font-weight="800" fill="#5B21B6" text-anchor="middle" transform="rotate(-90)">↻ ${escXml(truncate(fbRel.label, 34))}</text>
    </g>`);
  }

  // Banner / Foundation Groups
  bannerGroups.forEach((group) => {
    const mods = grouped.get(group.id) || [];
    const n = mods.length;
    const subGap = 24;
    const subW = Math.floor((usableW - 56 - subGap * Math.max(0, n - 1)) / Math.max(1, n));
    lines.push(`  <g transform="translate(${padX}, ${curY})">
      <rect width="${usableW}" height="${bannerH}" rx="20" fill="#0F172A" stroke="#334155" stroke-width="2" filter="url(#cardShadow)" />
      <text x="28" y="36" font-size="15" font-weight="800" fill="#F8FAFC" letter-spacing="0.5">${escXml(group.title.toUpperCase())}</text>`);
    mods.forEach((mod, i) => {
      const mx = 28 + i * (subW + subGap);
      const pal = STATUS_PALETTE[mod.status] || STATUS_PALETTE.INDIKATIF_BETA;
      lines.push(`      <g transform="translate(${mx}, 56)">
        <rect width="${subW}" height="148" rx="14" fill="#1E293B" stroke="#334155" />
        <text x="18" y="32" font-size="15" font-weight="800" fill="#FFFFFF">${escXml(mod.code)} · ${escXml(mod.name)}</text>
        <rect x="${subW - 220}" y="12" width="120" height="24" rx="12" fill="${pal.badgeBg}" />
        <text x="${subW - 160}" y="28" font-size="10.5" font-weight="800" fill="${pal.badgeText}" text-anchor="middle">${escXml(mod.status)}</text>
        <text x="${subW - 20}" y="33" font-size="22" font-weight="900" fill="#FCD34D" text-anchor="end">${mod.score}/100</text>
        <text x="18" y="64" font-size="12" fill="#CBD5E1">${escXml(truncate(mod.honestSummary, 145))}</text>
        <text x="18" y="96" font-size="11.5" font-weight="700" fill="#6EE7B7">✓ Selesai: ${mod.doneItems.length} item (${escXml(truncate(mod.doneItems[0]?.title || '', 70))})</text>
        <text x="18" y="122" font-size="11.5" font-weight="700" fill="#FDA4AF">⚠ Blocker: ${mod.remainingItems.length} item (${escXml(truncate(mod.remainingItems[0]?.title || '', 70))})</text>
      </g>`);
    });
    lines.push(`  </g>`);
    curY += bannerH + 40;
  });

  lines.push('</svg>');
  return `${lines.join('\n')}\n`;
}

function buildDocsBundle(computed) {
  const byPath = new Map();
  const registerDoc = (docPath, meta, moduleId) => {
    if (!docPath) return;
    const clean = String(docPath).replace(/^\/+/, '');
    if (!byPath.has(clean)) {
      byPath.set(clean, {
        path: clean,
        title: meta.title || path.basename(clean),
        category: meta.category || 'dokumen',
        moduleIds: [],
      });
    }
    const entry = byPath.get(clean);
    if (meta.title && entry.title === path.basename(clean)) entry.title = meta.title;
    if (meta.category && entry.category === 'dokumen') entry.category = meta.category;
    if (moduleId && !entry.moduleIds.includes(moduleId)) entry.moduleIds.push(moduleId);
  };

  for (const gd of computed.globalDocs || []) {
    registerDoc(gd.path, { title: gd.title, category: gd.category || 'global' }, 'global');
  }

  for (const mod of computed.modules) {
    registerDoc(mod.docPath, { title: `Modul ${mod.code}: ${mod.shortName}`, category: 'modul' }, mod.id);
    for (const cd of mod.contextualDocs || []) {
      registerDoc(cd.path, { title: cd.title, category: cd.category || 'referensi' }, mod.id);
    }
    for (const rd of mod.relatedDocs || []) {
      registerDoc(rd, { title: path.basename(rd), category: 'referensi' }, mod.id);
    }
  }

  const docs = [...byPath.values()].map((item) => {
    const abs = path.join(ROOT, item.path);
    if (!fs.existsSync(abs)) {
      return {
        ...item,
        exists: false,
        lineCount: 0,
        sizeBytes: 0,
        content: `Dokumen \`${item.path}\` belum tersedia di branch/worktree aktif saat ini.`,
      };
    }
    const content = fs.readFileSync(abs, 'utf8');
    const firstHeading = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
    return {
      ...item,
      title: item.title === path.basename(item.path) && firstHeading ? firstHeading : item.title,
      exists: true,
      lineCount: content.split(/\r?\n/).length,
      sizeBytes: Buffer.byteLength(content, 'utf8'),
      content,
    };
  });

  return {
    schemaVersion: 1,
    generatedFromUpdatedAt: computed.updatedAt,
    count: docs.length,
    availableCount: docs.filter((d) => d.exists).length,
    docs,
  };
}

function buildSummaryMarkdown(computed) {
  const rows = computed.modules
    .map(
      (m) =>
        `| ${m.code} | **${m.shortName}** | ${Math.round(m.weight * 100)}% | **${m.score}/100** (raw ${m.rawScore}) | \`${m.status}\` | ${m.doneItems.length} ✅ / ${m.remainingItems.length} ⚠️ (${m.remainingItems.filter((r) => r.severity === 'KRITIS').length} KRITIS) | [Doc](../../${m.docPath}) |`,
    )
    .join('\n');

  const relRows = (computed.relations || [])
    .map((r) => `| \`${r.from}\` | \`${r.kind}\` | \`${r.to}\` | ${r.label} | ${r.protocol || '-'} |`)
    .join('\n');

  const blockers = computed.modules
    .flatMap((m) =>
      m.remainingItems
        .filter((r) => r.severity === 'KRITIS' || r.severity === 'TINGGI')
        .map((r) => `- **[${r.severity}] ${m.code} · ${m.shortName} (${r.id})**: ${r.title} — _${r.nextAction}_`),
    )
    .join('\n');

  return `# Ringkasan Kesiapan Aplikasi Froyek.com (Auto-Generated)

> **Dihasilkan otomatis oleh** [\`scripts/sync-readiness.mjs\`](../../scripts/sync-readiness.mjs) dari [\`data/readiness/froyek-readiness.json\`](../../data/readiness/froyek-readiness.json). Jangan edit file ini secara manual.

- **Pembaruan Terakhir:** ${computed.updatedAt} (${computed.updatedBy})
- **Skor Keseluruhan Jujur:** **${computed.overall.score} / 100** (skor sebelum cap global: ${computed.overall.rawWeightedScore}/100${computed.overall.capReason ? ` — ${computed.overall.capReason}` : ''})
- **Verdict:** **${computed.overall.verdictLabel}**
- **Statistik:** ${computed.modules.length} modul · ${(computed.relations || []).length} relasi · ${computed.overall.totalDone} selesai · ${computed.overall.totalRemaining} belum selesai (**${computed.overall.criticalBlockers} blocker KRITIS**)

## Penilaian per Bagian Alur Kerja

| Kode | Bagian | Bobot | Skor Jujur | Status | Progres Item | Dokumen Detail |
|---|---|---:|---:|---|---|---|
${rows}

## Peta Hubungan Antar-Bagian (\`relations[]\`)

| Dari | Jenis | Ke | Label | Protokol / Mekanisme |
|---|---|---|---|---|
${relRows}

## Blocker Kritis & Tinggi Terbuka Saat Ini

${blockers}
`;
}

function main() {
  const isCheck = process.argv.includes('--check');
  const rawJson = fs.readFileSync(LEDGER_PATH, 'utf8');
  const parsed = JSON.parse(rawJson);
  const computed = computeLedgerReadiness(parsed);
  const formattedJson = `${JSON.stringify(computed, null, 2)}\n`;
  const workspaceJson = fs.readFileSync(WORKSPACE_PATH, 'utf8');
  JSON.parse(workspaceJson);
  const systemIndexJson = fs.readFileSync(SYSTEM_INDEX_PATH, 'utf8');
  JSON.parse(systemIndexJson);
  const featureTreeJson = fs.readFileSync(FEATURE_TREE_PATH, 'utf8');
  JSON.parse(featureTreeJson);
  const kanbanSnapshotJson = readJsonIfPresent(KANBAN_SNAPSHOT_PATH);
  const formattedKanbanSnapshot = kanbanSnapshotJson ? `${JSON.stringify(kanbanSnapshotJson, null, 2)}\n` : null;

  const svgContent = generateDynamicSvg(computed);
  const summaryMd = buildSummaryMarkdown(computed);
  const dataUri = `data:image/svg+xml;base64,${Buffer.from(svgContent, 'utf8').toString('base64')}`;
  const webTsContent = `// Auto-generated by scripts/sync-readiness.mjs — DO NOT EDIT MANUALLY\nexport const ALUR_KERJA_SVG_DATA_URI =\n  ${JSON.stringify(dataUri)};\n`;

  if (!isCheck) {
    fs.mkdirSync(path.dirname(LANDING_JSON_PATH), { recursive: true });
    fs.mkdirSync(path.dirname(LANDING_SVG_PATH), { recursive: true });
    fs.mkdirSync(path.dirname(WEB_DIAGRAM_TS_PATH), { recursive: true });
    fs.mkdirSync(path.dirname(SUMMARY_MD_PATH), { recursive: true });
    fs.mkdirSync(path.dirname(SVG_SOURCE_PATH), { recursive: true });

    fs.writeFileSync(LEDGER_PATH, formattedJson, 'utf8');
    fs.writeFileSync(SUMMARY_MD_PATH, summaryMd, 'utf8');
  }

  const docsBundle = buildDocsBundle(computed);
  const formattedBundle = `${JSON.stringify(docsBundle, null, 2)}\n`;

  if (isCheck) {
    const mismatches = [];
    if (rawJson !== formattedJson) mismatches.push('data/readiness/froyek-readiness.json');
    if (!fs.existsSync(DOCS_BUNDLE_PATH) || fs.readFileSync(DOCS_BUNDLE_PATH, 'utf8') !== formattedBundle) {
      mismatches.push('data/readiness/froyek-docs-bundle.generated.json');
    }
    if (!fs.existsSync(LANDING_JSON_PATH) || fs.readFileSync(LANDING_JSON_PATH, 'utf8') !== formattedJson) {
      mismatches.push('apps/landing/src/data/froyek-readiness.generated.json');
    }
    if (!fs.existsSync(LANDING_DOCS_BUNDLE_PATH) || fs.readFileSync(LANDING_DOCS_BUNDLE_PATH, 'utf8') !== formattedBundle) {
      mismatches.push('apps/landing/src/data/froyek-docs-bundle.generated.json');
    }
    if (!fs.existsSync(LANDING_WORKSPACE_PATH) || fs.readFileSync(LANDING_WORKSPACE_PATH, 'utf8') !== workspaceJson) {
      mismatches.push('apps/landing/src/data/froyek-workspace.generated.json');
    }
    for (const [filePath, expected] of [
      [WEB_SYSTEM_INDEX_PATH, systemIndexJson],
      [LANDING_SYSTEM_INDEX_PATH, systemIndexJson],
      [WEB_FEATURE_TREE_PATH, featureTreeJson],
      [LANDING_FEATURE_TREE_PATH, featureTreeJson],
    ]) {
      if (!fs.existsSync(filePath) || fs.readFileSync(filePath, 'utf8') !== expected) {
        mismatches.push(path.relative(ROOT, filePath));
      }
    }
    if (formattedKanbanSnapshot && (!fs.existsSync(LANDING_KANBAN_SNAPSHOT_PATH) || fs.readFileSync(LANDING_KANBAN_SNAPSHOT_PATH, 'utf8') !== formattedKanbanSnapshot)) {
      mismatches.push('apps/landing/src/data/froyek-kanban-snapshot.generated.json');
    }
    if (!fs.existsSync(SVG_SOURCE_PATH) || fs.readFileSync(SVG_SOURCE_PATH, 'utf8') !== svgContent) {
      mismatches.push('docs/architecture/alur-kerja-froyek.svg');
    }
    if (!fs.existsSync(LANDING_SVG_PATH) || fs.readFileSync(LANDING_SVG_PATH, 'utf8') !== svgContent) {
      mismatches.push('apps/landing/public/brand/alur-kerja-froyek.svg');
    }
    if (!fs.existsSync(WEB_DIAGRAM_TS_PATH) || fs.readFileSync(WEB_DIAGRAM_TS_PATH, 'utf8') !== webTsContent) {
      mismatches.push('apps/web/src/components/admin/workflowDiagramUri.ts');
    }
    if (!fs.existsSync(SUMMARY_MD_PATH) || fs.readFileSync(SUMMARY_MD_PATH, 'utf8') !== summaryMd) {
      mismatches.push('docs/readiness/READINESS-SUMMARY.md');
    }
    if (mismatches.length > 0) {
      console.error('READINESS CHECK GAGAL. File belum tersinkron (jalankan `node scripts/sync-readiness.mjs`):\n- ' + mismatches.join('\n- '));
      process.exit(1);
    }
    console.log(`READINESS_SYNC_OK score=${computed.overall.score}/100 modules=${computed.modules.length} relations=${(computed.relations || []).length} docs=${docsBundle.availableCount}/${docsBundle.count} critical=${computed.overall.criticalBlockers}`);
    if (process.env.READINESS_DRIFT_SKIP !== '1') {
      const drift = spawnSync(process.execPath, [path.join(__dirname, 'readiness-drift-gate.mjs')], {
        stdio: 'inherit',
      });
      if (drift.status !== 0) process.exit(drift.status ?? 1);
    }
    return;
  }

  fs.writeFileSync(DOCS_BUNDLE_PATH, formattedBundle, 'utf8');
  fs.writeFileSync(LANDING_JSON_PATH, formattedJson, 'utf8');
  fs.writeFileSync(LANDING_DOCS_BUNDLE_PATH, formattedBundle, 'utf8');
  fs.writeFileSync(LANDING_WORKSPACE_PATH, workspaceJson, 'utf8');
  fs.writeFileSync(WEB_SYSTEM_INDEX_PATH, systemIndexJson, 'utf8');
  fs.writeFileSync(LANDING_SYSTEM_INDEX_PATH, systemIndexJson, 'utf8');
  fs.writeFileSync(WEB_FEATURE_TREE_PATH, featureTreeJson, 'utf8');
  fs.writeFileSync(LANDING_FEATURE_TREE_PATH, featureTreeJson, 'utf8');
  if (formattedKanbanSnapshot) fs.writeFileSync(LANDING_KANBAN_SNAPSHOT_PATH, formattedKanbanSnapshot, 'utf8');
  fs.writeFileSync(SVG_SOURCE_PATH, svgContent, 'utf8');
  fs.writeFileSync(LANDING_SVG_PATH, svgContent, 'utf8');
  fs.writeFileSync(WEB_DIAGRAM_TS_PATH, webTsContent, 'utf8');

  console.log(`Synced readiness: score=${computed.overall.score}/100 (raw=${computed.overall.rawWeightedScore}), modules=${computed.modules.length}, relations=${(computed.relations || []).length}, docs=${docsBundle.availableCount}/${docsBundle.count}, critical=${computed.overall.criticalBlockers}`);
}

main();
