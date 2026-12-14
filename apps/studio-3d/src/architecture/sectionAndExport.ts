import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { ArchWall, HouseSceneV1, Pt2D } from './contract';
import { dist2D, polygonArea2D, polygonBBox2D, round2 } from './geometry';

export function computeSectionPlane(
  axis: 'y' | 'x' | 'z',
  offsetM: number,
  centerM: { x: number; z: number } = { x: 0, z: 0 },
): THREE.Plane {
  if (axis === 'y') return new THREE.Plane(new THREE.Vector3(0, -1, 0), offsetM);
  if (axis === 'x') return new THREE.Plane(new THREE.Vector3(-1, 0, 0), centerM.x + offsetM);
  return new THREE.Plane(new THREE.Vector3(0, 0, -1), centerM.z + offsetM);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

/**
 * Menghasilkan Gambar Kerja 2D Arsitek berskala dalam format SVG:
 * garis dinding tebal, simbol bukaan pintu (busur ayun) & jendela, furnitur tipis,
 * label nama ruang & luas m², rantai garis dimensi, panah utara, & kop gambar + ringkasan RAB.
 */
export function exportBlueprintSvg(scene: HouseSceneV1, levelIndex = 0): string {
  const lv = scene.levels.find((l) => l.index === levelIndex) ?? scene.levels[0];
  const rooms = scene.rooms.filter((r) => r.level === lv.index);
  const walls = scene.archWalls.filter((w) => w.level === lv.index);
  const openings = scene.openings.filter((o) => o.level === lv.index);
  const furns = scene.furniture.filter((f) => f.level === lv.index);
  const bb = polygonBBox2D(lv.footprint);

  const scale = 68; // 68 px per meter
  const padL = 115;
  const padT = 100;
  const padR = 85;
  const titleH = 122;
  const planW = Math.max(320, bb.w * scale);
  const planH = Math.max(260, bb.d * scale);
  const svgW = Math.round(padL + planW + padR);
  const svgH = Math.round(padT + planH + 65 + titleH);

  const sx = (x: number) => round2(padL + (x - bb.minX) * scale);
  const sz = (z: number) => round2(padT + (z - bb.minZ) * scale);

  const wallMap = new Map<string, ArchWall>(walls.map((w) => [w.id, w]));

  const roomEls = rooms
    .map((r) => {
      const rbb = polygonBBox2D(r.polygon);
      const area = polygonArea2D(r.polygon);
      const pts = r.polygon.map((p) => `${sx(p.x)},${sz(p.z)}`).join(' ');
      const cx = sx(rbb.minX + rbb.w / 2);
      const cz = sz(rbb.minZ + rbb.d / 2);
      const fill = r.wet ? '#ECFEFF' : r.fungsi === 'carport' ? '#F1F5F9' : '#FFFFFF';
      const narrow = rbb.w < 1.65;
      const fontTitle = narrow ? 8.5 : rbb.w < 2.2 ? 9.5 : 11;
      const fontMeta = narrow ? 7.5 : 9;
      const label = narrow && r.name.length > 10 ? r.name.replace('Kamar Mandi', 'KM').replace('Ruang ', 'R. ') : r.name;
      return `<polygon points="${pts}" fill="${fill}" stroke="none" />
      <text x="${cx}" y="${cz - 5}" text-anchor="middle" font-size="${fontTitle}" font-weight="700" fill="#0F172A">${esc(label)}</text>
      <text x="${cx}" y="${cz + 8}" text-anchor="middle" font-size="${fontMeta}" fill="#475569">${area.toFixed(1)} m² (${rbb.w.toFixed(1)}×${rbb.d.toFixed(1)}m)</text>`;
    })
    .join('\n');

  const furnEls = furns
    .map((f) => {
      const fw = f.wM * scale;
      const fd = f.dM * scale;
      const fx = sx(f.xM);
      const fz = sz(f.zM);
      return `<rect x="${round2(fx - fw / 2)}" y="${round2(fz - fd / 2)}" width="${round2(fw)}" height="${round2(fd)}" rx="2" fill="none" stroke="#94A3B8" stroke-width="0.9" stroke-dasharray="3 2" transform="rotate(${f.rotationDeg} ${fx} ${fz})" />`;
    })
    .join('\n');

  const openRooms = rooms.filter((r) => r.fungsi === 'carport' || r.fungsi === 'teras');
  const enclosedRooms = rooms.filter((r) => r.fungsi !== 'carport' && r.fungsi !== 'teras');

  const isOpenPerimeterWall = (w: ArchWall) => {
    if (w.interior) return false;
    const mx = (w.start.x + w.end.x) / 2;
    const mz = (w.start.z + w.end.z) / 2;
    const nearBox = (poly: Pt2D[]) => {
      const rbb = polygonBBox2D(poly);
      return mx >= rbb.minX - 0.12 && mx <= rbb.maxX + 0.12 && mz >= rbb.minZ - 0.12 && mz <= rbb.maxZ + 0.12;
    };
    const touchesOpen = openRooms.some((r) => nearBox(r.polygon));
    const touchesEnclosed = enclosedRooms.some((r) => nearBox(r.polygon));
    return touchesOpen && !touchesEnclosed;
  };

  const wallEls = walls
    .map((w) => {
      if (isOpenPerimeterWall(w)) {
        const c1 = `<rect x="${round2(sx(w.start.x) - 5)}" y="${round2(sz(w.start.z) - 5)}" width="10" height="10" fill="#475569" />`;
        const c2 = `<rect x="${round2(sx(w.end.x) - 5)}" y="${round2(sz(w.end.z) - 5)}" width="10" height="10" fill="#475569" />`;
        const line = `<line x1="${sx(w.start.x)}" y1="${sz(w.start.z)}" x2="${sx(w.end.x)}" y2="${sz(w.end.z)}" stroke="#64748B" stroke-width="2" stroke-dasharray="6 4" />`;
        return `${line}\n${c1}\n${c2}`;
      }
      const sw = Math.max(4, w.thicknessM * scale);
      return `<line x1="${sx(w.start.x)}" y1="${sz(w.start.z)}" x2="${sx(w.end.x)}" y2="${sz(w.end.z)}" stroke="#1E293B" stroke-width="${round2(sw)}" stroke-linecap="square" />`;
    })
    .join('\n');

  const openingEls = openings
    .map((o) => {
      const w = wallMap.get(o.wallId);
      if (!w) return '';
      const len = dist2D(w.start, w.end);
      if (len < 0.2) return '';
      const ux = (w.end.x - w.start.x) / len;
      const uz = (w.end.z - w.start.z) / len;
      const nx = -uz;
      const nz = ux;
      const cxM = w.start.x + (w.end.x - w.start.x) * o.t;
      const czM = w.start.z + (w.end.z - w.start.z) * o.t;
      const hw = o.widthM / 2;
      const p1: Pt2D = { x: cxM - ux * hw, z: czM - uz * hw };
      const p2: Pt2D = { x: cxM + ux * hw, z: czM + uz * hw };
      const isDoor = o.kind === 'pintu' || o.kind === 'pintu_ganda' || o.kind === 'pintu_geser';
      if (isDoor) {
        const arcEnd: Pt2D = { x: p1.x + nx * o.widthM, z: p1.z + nz * o.widthM };
        const rPx = round2(o.widthM * scale);
        return `<line x1="${sx(p1.x)}" y1="${sz(p1.z)}" x2="${sx(p2.x)}" y2="${sz(p2.z)}" stroke="#FFFFFF" stroke-width="${round2(Math.max(5, w.thicknessM * scale + 2))}" />
        <line x1="${sx(p1.x)}" y1="${sz(p1.z)}" x2="${sx(arcEnd.x)}" y2="${sz(arcEnd.z)}" stroke="#157F5F" stroke-width="1.5" />
        <path d="M ${sx(p2.x)} ${sz(p2.z)} A ${rPx} ${rPx} 0 0 1 ${sx(arcEnd.x)} ${sz(arcEnd.z)}" fill="none" stroke="#157F5F" stroke-width="1" stroke-dasharray="3 2" />`;
      }
      return `<line x1="${sx(p1.x)}" y1="${sz(p1.z)}" x2="${sx(p2.x)}" y2="${sz(p2.z)}" stroke="#0284C7" stroke-width="5" />
      <line x1="${sx(p1.x)}" y1="${sz(p1.z)}" x2="${sx(p2.x)}" y2="${sz(p2.z)}" stroke="#FFFFFF" stroke-width="1.5" />`;
    })
    .join('\n');

  const topDimY = padT - 26;
  const leftDimX = padL - 28;
  const rabSummary = scene.rabSnapshot
    ? `Estimasi RAB: ${fmtRp(scene.rabSnapshot.totalRp)} (${fmtRp(scene.rabSnapshot.perM2Rp)}/m²)`
    : 'Estimasi RAB: Terhubung live di Froyek';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="font-family:Inter,system-ui,sans-serif;background:#FFFFFF">
  <defs>
    <pattern id="grid1m" width="${scale}" height="${scale}" patternUnits="userSpaceOnUse" x="${padL}" y="${padT}">
      <path d="M ${scale} 0 L 0 0 0 ${scale}" fill="none" stroke="#F1F5F9" stroke-width="1" />
    </pattern>
  </defs>
  <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#FFFFFF" />
  <rect x="${padL}" y="${padT}" width="${round2(planW)}" height="${round2(planH)}" fill="url(#grid1m)" />
  ${roomEls}
  ${furnEls}
  ${wallEls}
  ${openingEls}
  <!-- Dimensi Keseluruhan -->
  <line x1="${padL}" y1="${topDimY}" x2="${round2(padL + planW)}" y2="${topDimY}" stroke="#334155" stroke-width="1" />
  <text x="${round2(padL + planW / 2)}" y="${topDimY - 6}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">${bb.w.toFixed(2)} m</text>
  <line x1="${leftDimX}" y1="${padT}" x2="${leftDimX}" y2="${round2(padT + planH)}" stroke="#334155" stroke-width="1" />
  <text x="${leftDimX - 8}" y="${round2(padT + planH / 2)}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155" transform="rotate(-90 ${leftDimX - 8} ${round2(padT + planH / 2)})">${bb.d.toFixed(2)} m</text>
  <!-- Arah Utara -->
  <g transform="translate(${svgW - 44}, 42)">
    <circle cx="0" cy="0" r="18" fill="none" stroke="#334155" stroke-width="1.2" />
    <polygon points="0,-13 5,4 0,0 -5,4" fill="#157F5F" />
    <text x="0" y="-22" text-anchor="middle" font-size="10" font-weight="800" fill="#334155">U</text>
  </g>
  <!-- Kop Gambar Arsitektur Froyek -->
  <rect x="24" y="${svgH - titleH}" width="${svgW - 48}" height="${titleH - 18}" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.2" rx="6" />
  <text x="40" y="${svgH - titleH + 26}" font-size="13" font-weight="800" fill="#0F172A">DENAH ARSITEKTUR — ${esc(lv.name.toUpperCase())} · ${esc(scene.meta.projectName)}</text>
  <text x="40" y="${svgH - titleH + 46}" font-size="10.5" fill="#475569">Lokasi: ${esc(scene.meta.location)} · Gaya: ${esc(scene.facade.style)} · Atap: ${esc(scene.roof.type)} · Plafon: ${lv.heightM.toFixed(2)}m · Revisi #${scene.meta.revision}</text>
  <text x="40" y="${svgH - titleH + 66}" font-size="11" font-weight="700" fill="#157F5F">${esc(rabSummary)}</text>
  <text x="${svgW - 40}" y="${svgH - titleH + 86}" text-anchor="end" font-size="9.5" fill="#64748B">Froyek 3D Architect Studio · Satuan Meter</text>
</svg>`;
}

export async function exportSceneGlb(root: THREE.Object3D): Promise<ArrayBuffer> {
  const exporter = new GLTFExporter();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => {
        if (res instanceof ArrayBuffer) resolve(res);
        else resolve(new TextEncoder().encode(JSON.stringify(res)).buffer);
      },
      (err) => reject(err),
      { binary: true },
    );
  });
}

