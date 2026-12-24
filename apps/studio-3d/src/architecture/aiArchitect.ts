import type {
  ArchFloorMaterial,
  ArchFurnitureKind,
  ArchOpeningKind,
  ArchRoof,
  HouseSceneV1,
  RoomFunction,
} from './contract';
import { applyArchCommands, type ArchCommand } from './commands';

export interface ArchChip {
  id: string;
  kind: 'room' | 'wall' | 'opening' | 'furniture' | 'stair' | 'roof';
  label: string;
}

export interface ArchAiResult {
  reply: string;
  commands: ArchCommand[];
  lines: string[];
  violations: string[];
  nextScene: HouseSceneV1;
  changed: boolean;
}

export function archContextChips(scene: HouseSceneV1 | null, selectedIds: string[]): ArchChip[] {
  if (!scene || !selectedIds.length) return [];
  const chips: ArchChip[] = [];
  for (const id of selectedIds) {
    const r = scene.rooms.find((x) => x.id === id);
    if (r) { chips.push({ id, kind: 'room', label: `Ruang: ${r.name}` }); continue; }
    const w = scene.archWalls.find((x) => x.id === id);
    if (w) { chips.push({ id, kind: 'wall', label: `Dinding Lt.${w.level + 1}` }); continue; }
    const o = scene.openings.find((x) => x.id === id);
    if (o) { chips.push({ id, kind: 'opening', label: `Bukaan: ${o.kind}` }); continue; }
    const f = scene.furniture.find((x) => x.id === id);
    if (f) { chips.push({ id, kind: 'furniture', label: `Furnitur: ${f.label}` }); continue; }
    const s = scene.stairs.find((x) => x.id === id);
    if (s) { chips.push({ id, kind: 'stair', label: 'Tangga' }); continue; }
    if (id === 'roof') chips.push({ id, kind: 'roof', label: `Atap (${scene.roof.type})` });
  }
  return chips;
}

const WALL_COLORS: { keys: string[]; hex: string; name: string }[] = [
  { keys: ['putih', 'white', 'ivory'], hex: '#F5F2EB', name: 'Putih Hangat' },
  { keys: ['krem', 'cream', 'beige'], hex: '#EFE5D5', name: 'Krem Sand' },
  { keys: ['abu', 'grey', 'gray', 'beton'], hex: '#CFD4D9', name: 'Abu Modern' },
  { keys: ['hijau', 'sage', 'mint'], hex: '#DCE5DA', name: 'Hijau Tropis' },
  { keys: ['gelap', 'charcoal', 'hitam'], hex: '#4B5563', name: 'Charcoal' },
];

function parseDimsM(text: string): { w: number; d: number } | null {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(?:m|meter)?/i);
  if (!m) return null;
  const w = parseFloat(m[1].replace(',', '.'));
  const d = parseFloat(m[2].replace(',', '.'));
  if (!Number.isFinite(w) || !Number.isFinite(d) || w < 1 || d < 1) return null;
  return { w: Math.min(20, w), d: Math.min(20, d) };
}

function parseBudgetRp(text: string): number | null {
  const jt = text.match(/(?:budget|anggaran|maksimal|target|biaya|harga)?\s*(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/i);
  if (jt) return Math.round(parseFloat(jt[1].replace(',', '.')) * 1_000_000);
  const mil = text.match(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:m\b|miliar|milyar)/i);
  if (mil && /(budget|anggaran|biaya|harga|rp)/i.test(text)) return Math.round(parseFloat(mil[1].replace(',', '.')) * 1_000_000_000);
  return null;
}

function detectRoomFunction(lower: string): { fungsi: RoomFunction; label: string } {
  if (/kamar\s*utama|master/i.test(lower)) return { fungsi: 'kamar_utama', label: 'Kamar Utama' };
  if (/kamar\s*mandi|\bkm\b|\bwc\b|toilet/i.test(lower)) return { fungsi: 'kamar_mandi', label: 'Kamar Mandi' };
  if (/ruang\s*kerja|kantor|belajar/i.test(lower)) return { fungsi: 'kerja', label: 'Ruang Kerja' };
  if (/ruang\s*keluarga/i.test(lower)) return { fungsi: 'ruang_keluarga', label: 'Ruang Keluarga' };
  if (/ruang\s*tamu/i.test(lower)) return { fungsi: 'ruang_tamu', label: 'Ruang Tamu' };
  if (/ruang\s*makan|dining/i.test(lower)) return { fungsi: 'ruang_makan', label: 'Ruang Makan' };
  if (/dapur|kitchen/i.test(lower)) return { fungsi: 'dapur', label: 'Dapur' };
  if (/carport|garasi/i.test(lower)) return { fungsi: 'carport', label: 'Carport' };
  if (/teras/i.test(lower)) return { fungsi: 'teras', label: 'Teras' };
  if (/gudang/i.test(lower)) return { fungsi: 'gudang', label: 'Gudang' };
  if (/cuci|laundry|jemur/i.test(lower)) return { fungsi: 'cuci', label: 'Area Cuci' };
  return { fungsi: 'kamar_tidur', label: 'Kamar Tidur' };
}

function findTargetRoomId(scene: HouseSceneV1, lower: string, selectedIds: string[]): string | null {
  const selectedRoom = scene.rooms.find((r) => selectedIds.includes(r.id));
  if (selectedRoom && /(ruang\s*ini|kamar\s*ini|ini\b)/i.test(lower)) return selectedRoom.id;
  for (const r of scene.rooms) {
    if (lower.includes(r.name.toLowerCase())) return r.id;
  }
  const fn = detectRoomFunction(lower);
  const byFn = scene.rooms.find((r) => r.fungsi === fn.fungsi);
  if (byFn && /(kamar|ruang|dapur|teras|carport|gudang|kerja)/i.test(lower)) return byFn.id;
  return selectedRoom?.id ?? null;
}

function colorHex(lower: string): string | null {
  const hex = lower.match(/#[0-9a-f]{6}\b/i)?.[0];
  if (hex) return hex.toUpperCase();
  return WALL_COLORS.find((c) => c.keys.some((key) => lower.includes(key)))?.hex ?? null;
}

function selectedFurnitureIds(scene: HouseSceneV1, lower: string, selectedIds: string[]): string[] {
  const selected = scene.furniture.filter((item) => selectedIds.includes(item.id)).map((item) => item.id);
  if (selected.length && /(ini|terpilih|dipilih)/i.test(lower)) return selected;
  return scene.furniture.filter((item) => lower.includes(item.label.toLowerCase())).map((item) => item.id);
}

/**
 * AI Architect Co-pilot deterministik bahasa Indonesia.
 * Menghasilkan daftar ArchCommand tervalidasi + pratinjau diff (tanpa mengarang angka Rupiah).
 */
export function executeLocalArchAiCommand(
  prompt: string,
  scene: HouseSceneV1,
  selectedIds: string[] = [],
  activeLevel = 0,
): ArchAiResult {
  const text = prompt.trim();
  const lower = text.toLowerCase();
  const commands: ArchCommand[] = [];

  // Perintah lokal yang eksak diprioritaskan sebelum gateway.
  if (/(gabung|satukan|jadikan satu)/i.test(lower)) {
    const selectedRooms = scene.rooms.filter((room) => selectedIds.includes(room.id));
    const roomIds = selectedRooms.length >= 2 ? selectedRooms.slice(0, 2).map((room) => room.id) : scene.rooms.filter((room) => lower.includes(room.name.toLowerCase())).slice(0, 2).map((room) => room.id);
    if (roomIds.length === 2) commands.push({ type: 'merge_rooms', roomAId: roomIds[0], roomBId: roomIds[1] });
  }

  if (/(denah|bentuk)\s+l\b|\bl[- ]shape\b/i.test(lower)) {
    const dims = parseDimsM(lower) ?? { w: 8, d: 10 };
    const notch = lower.match(/potong(?:an)?\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);
    commands.push({ type: 'set_l_floorplan', level: activeLevel, widthM: dims.w, depthM: dims.d, notchWidthM: notch ? parseFloat(notch[1].replace(',', '.')) : Math.max(1.5, dims.w * 0.45), notchDepthM: notch ? parseFloat(notch[2].replace(',', '.')) : Math.max(1.5, dims.d * 0.4) });
  }

  if (/(warna|cat)\s+(?:atap|roof)/i.test(lower)) {
    const color = colorHex(lower);
    if (color) commands.push({ type: 'set_roof', color });
  }
  if (/(geser|pindah).*(jendela|bukaan)|(?:jendela|bukaan).*?(geser|pindah)/i.test(lower)) {
    const opening = scene.openings.find((item) => selectedIds.includes(item.id) && /jendela/.test(item.kind)) ?? scene.openings.find((item) => /jendela/.test(item.kind));
    const amount = lower.match(/(\d+(?:[.,]\d+)?)\s*(cm|meter|m)\b/i);
    if (opening && amount) {
      const value = Number(amount[1].replace(',', '.')) * (amount[2] === 'cm' ? 0.01 : 1);
      commands.push({ type: 'move_opening', targetId: opening.id, deltaM: /kiri|mundur|kembali/i.test(lower) ? -value : value });
    }
  }

  if (/(warna|cat)\s+(?:furnitur|mebel)/i.test(lower)) {
    const color = colorHex(lower);
    const ids = selectedFurnitureIds(scene, lower, selectedIds);
    if (color && ids.length) commands.push({ type: 'set_furniture_color', targetIds: ids, color });
  }

  // 1. Buat rumah baru dari deskripsi
  if (!commands.length && /(buat(?:kan)?|desain(?:kan)?|bangun)\s+(?:rumah|desain)/i.test(lower)) {
    const areaMatch = lower.match(/\b(?:tipe|type|luas)\s*(\d{2,3})\b/i) ?? lower.match(/\b(\d{2,3})\s*(?:m2|m²|meter)\b/i);
    const floorsMatch = lower.match(/(\d)\s*(?:lantai|lt)\b/i);
    const ktMatch = lower.match(/(\d)\s*(?:kamar\s*tidur|kt\b)/i);
    const kmMatch = lower.match(/(\d)\s*(?:kamar\s*mandi|km\b)/i);
    const areaM2 = areaMatch ? Math.max(28, Math.min(300, parseInt(areaMatch[1], 10))) : 70;
    const floors = floorsMatch ? Math.max(1, Math.min(3, parseInt(floorsMatch[1], 10))) : areaM2 >= 85 ? 2 : 1;
    const style = /tropis/i.test(lower) ? 'tropis' : /skandinavia/i.test(lower) ? 'skandinavia' : /klasik/i.test(lower) ? 'klasik_modern' : /industrial/i.test(lower) ? 'industrial' : 'minimalis';
    const roofType = /limasan/i.test(lower) ? 'limasan' : /perisai/i.test(lower) ? 'perisai' : /sandar/i.test(lower) ? 'sandar' : /pelana/i.test(lower) ? 'pelana' : /dak|datar/i.test(lower) ? 'datar' : undefined;
    const budget = parseBudgetRp(lower);
    commands.push({
      type: 'generate_house',
      areaM2,
      floors,
      bedrooms: ktMatch ? parseInt(ktMatch[1], 10) : undefined,
      bathrooms: kmMatch ? parseInt(kmMatch[1], 10) : undefined,
      style,
      roofType,
      ...(budget ? { budgetTargetRp: budget } : {}),
    });
  }

  // 2. Optimasi Budget (tidak mengarang harga, menyesuaikan spec/fasad)
  if (/(budget|anggaran|sesuaikan|hemat|turunkan\s+biaya)/i.test(lower) && !commands.length) {
    const budget = parseBudgetRp(lower);
    if (budget) {
      commands.push({ type: 'optimize_budget', targetBudgetRp: budget });
    }
  }

  // 3. Perbesar / ubah ukuran ruang
  if (/(perbesar|perkecil|ubah\s*ukuran|ukuran|resize|jadikan)/i.test(lower)) {
    const dims = parseDimsM(lower);
    const roomId = findTargetRoomId(scene, lower, selectedIds);
    if (dims && roomId) {
      commands.push({ type: 'resize_room', targetId: roomId, wM: dims.w, dM: dims.d });
    }
  }

  // 4. Tambah lantai / hapus lantai
  if (/(tambah(?:kan)?|buat)\s+lantai(?:\s*\d+)?/i.test(lower) && !commands.some((c) => c.type === 'generate_house')) {
    commands.push({ type: 'add_level' });
  } else if (/(hapus|hilangkan)\s+lantai\s*(\d)/i.test(lower)) {
    const m = lower.match(/hapus|hilangkan\s+lantai\s*(\d)/i);
    const lvIdx = m?.[1] ? Math.max(1, parseInt(m[1], 10) - 1) : scene.levels.length - 1;
    commands.push({ type: 'remove_level', level: lvIdx });
  }

  // 5. Tinggi plafon
  if (/(tinggi\s*plafon|plafon|ceiling)/i.test(lower)) {
    const m = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b/i);
    if (m) {
      const h = parseFloat(m[1].replace(',', '.'));
      if (h >= 2.4 && h <= 5.0) commands.push({ type: 'set_ceiling_height', heightM: h });
    }
  }

  // 6. Tambah ruang baru
  if (/(tambah(?:kan)?|buat)\s+(?:ruang|kamar|dapur|teras|carport|gudang)/i.test(lower) && !/(furnitur|lantai|pintu|jendela)/i.test(lower)) {
    const fn = detectRoomFunction(lower);
    const dims = parseDimsM(lower) ?? { w: 3.0, d: 3.0 };
    const lvMatch = lower.match(/lantai\s*(\d)/i);
    const lv = lvMatch ? Math.min(scene.levels.length - 1, Math.max(0, parseInt(lvMatch[1], 10) - 1)) : activeLevel;
    commands.push({ type: 'add_room', level: lv, fungsi: fn.fungsi, name: fn.label, wM: dims.w, dM: dims.d });
  }

  // 7. Hapus elemen terpilih (ruang / furnitur / bukaan)
  if (/^(hapus|buang|delete)\b/i.test(lower) && !/lantai/i.test(lower) && selectedIds.length) {
    for (const id of selectedIds) {
      if (scene.rooms.some((r) => r.id === id)) commands.push({ type: 'remove_room', targetId: id });
      else if (scene.furniture.some((f) => f.id === id)) commands.push({ type: 'remove_furniture', targetId: id });
      else if (scene.openings.some((o) => o.id === id)) commands.push({ type: 'remove_opening', targetId: id });
    }
  }

  // 8. Pasang pintu / jendela
  if (/(pasang|tambah(?:kan)?|beri)\s+(?:pintu|jendela|bouvenlight|kaca\s*mati)/i.test(lower) && !/(?:jendela|bukaan).*(?:geser|pindah)|(?:geser|pindah).*(?:jendela|bukaan)/i.test(lower)) {
    let kind: ArchOpeningKind = 'jendela';
    if (/pintu\s*geser|sliding/i.test(lower)) kind = 'pintu_geser';
    else if (/pintu\s*ganda|kup[uo]|double/i.test(lower)) kind = 'pintu_ganda';
    else if (/pintu/i.test(lower)) kind = 'pintu';
    else if (/jendela\s*panjang/i.test(lower)) kind = 'jendela_panjang';
    else if (/bouvenlight|ventilasi/i.test(lower)) kind = 'bouvenlight';
    else if (/kaca\s*mati/i.test(lower)) kind = 'kaca_mati';

    const wMatch = lower.match(/(?:lebar\s*)?(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b/i);
    const widthM = wMatch ? Math.max(0.5, Math.min(3.5, parseFloat(wMatch[1].replace(',', '.')))) : undefined;
    const selectedWall = scene.archWalls.find((w) => selectedIds.includes(w.id));
    commands.push({ type: 'add_opening', level: selectedWall?.level ?? activeLevel, wallId: selectedWall?.id, kind, widthM });
  }

  // 9. Atap
  if (/\batap\b|limasan|pelana|perisai|sandar|dak\s*beton/i.test(lower) && !commands.some((c) => c.type === 'generate_house')) {
    const roofType: ArchRoof['type'] | undefined = /limasan/i.test(lower) ? 'limasan' : /sandar/i.test(lower) ? 'sandar' : /pelana/i.test(lower) ? 'pelana' : /perisai/i.test(lower) ? 'perisai' : /dak|datar/i.test(lower) ? 'datar' : undefined;
    if (roofType) commands.push({ type: 'set_roof', roofType });
  }

  // 10. Fasad & elemen tampak
  if (/(fasad|gaya|balkon|kanopi|pagar|secondary\s*skin|roster|carport)/i.test(lower) && !commands.some((c) => c.type === 'generate_house' || c.type === 'add_room')) {
    const patch: NonNullable<Extract<ArchCommand, { type: 'set_facade' }>['patch']> = {};
    if (/tropis/i.test(lower)) patch.style = 'tropis';
    else if (/minimalis/i.test(lower)) patch.style = 'minimalis';
    else if (/skandinavia/i.test(lower)) patch.style = 'skandinavia';
    else if (/klasik/i.test(lower)) patch.style = 'klasik_modern';
    else if (/industrial/i.test(lower)) patch.style = 'industrial';
    if (/balkon/i.test(lower)) patch.balcony = !/(tanpa|hapus|matikan)/i.test(lower);
    if (/kanopi/i.test(lower)) patch.canopy = !/(tanpa|hapus|matikan)/i.test(lower);
    if (/pagar/i.test(lower)) patch.fence = !/(tanpa|hapus|matikan)/i.test(lower);
    if (/secondary\s*skin|kisi/i.test(lower)) patch.secondarySkin = !/(tanpa|hapus|matikan)/i.test(lower);
    if (/roster/i.test(lower)) patch.louvre = !/(tanpa|hapus|matikan)/i.test(lower);
    if (/carport\s*tertutup/i.test(lower)) patch.carport = 'tertutup';
    else if (/carport/i.test(lower)) patch.carport = /(tanpa|hapus)/i.test(lower) ? 'tidak' : 'terbuka';
    if (Object.keys(patch).length) commands.push({ type: 'set_facade', patch });
  }

  // 11. Material lantai / warna cat
  if (/(lantai|parket|granit|keramik|batu\s*alam|warna\s*dinding|cat\s*dinding)/i.test(lower) && !/tambah\s+lantai|hapus\s+lantai/i.test(lower)) {
    let floorMaterial: ArchFloorMaterial | undefined;
    if (/parket|kayu/i.test(lower)) floorMaterial = 'parket_kayu';
    else if (/granit/i.test(lower)) floorMaterial = 'granit';
    else if (/keramik/i.test(lower)) floorMaterial = 'keramik';
    else if (/beton\s*ekspos/i.test(lower)) floorMaterial = 'beton_ekspos';
    else if (/batu\s*alam/i.test(lower)) floorMaterial = 'batu_alam';

     const col = colorHex(lower);
    const roomId = findTargetRoomId(scene, lower, selectedIds);
    if (floorMaterial || col) {
      commands.push({
        type: 'set_room_material',
        ...(roomId ? { targetIds: [roomId] } : {}),
        ...(floorMaterial ? { floorMaterial } : {}),
        ...(col ? { wallColor: col } : {}),
      });
    }
  }

  // 12. Furnitur otomatis atau tambah satuan
  if (/(isi|tata)\s+furnitur/i.test(lower)) {
    const selectedRoom = scene.rooms.find((r) => selectedIds.includes(r.id));
    commands.push({ type: 'auto_furnish', roomId: selectedRoom?.id });
  } else if (/(tambah|pasang)\s+(?:sofa|kasur|meja\s*makan|meja\s*kerja|lemari|mobil|pohon|tanaman)/i.test(lower)) {
    let kind: ArchFurnitureKind = 'sofa_3';
    if (/kasur\s*queen|tempat\s*tidur/i.test(lower)) kind = 'kasur_queen';
    else if (/meja\s*makan/i.test(lower)) kind = 'meja_makan_4';
    else if (/meja\s*kerja/i.test(lower)) kind = 'meja_kerja';
    else if (/lemari/i.test(lower)) kind = 'lemari_pakaian';
    else if (/mobil/i.test(lower)) kind = 'mobil_mpv';
    else if (/pohon/i.test(lower)) kind = 'pohon_tropis';
    else if (/tanaman/i.test(lower)) kind = 'tanaman_pot';
    const selectedRoom = scene.rooms.find((r) => selectedIds.includes(r.id));
    commands.push({ type: 'add_furniture', level: selectedRoom?.level ?? activeLevel, roomId: selectedRoom?.id ?? null, kind });
  }

  if (!commands.length) {
    return {
      reply: 'Perintah arsitektur belum dikenali otomatis. Coba misalnya: "Buat rumah tropis 2 lantai tipe 90", "Perbesar ruang ini jadi 4x4.5 m", "Ganti atap limasan + aktifkan balkon", atau "Isi furnitur otomatis".',
      commands: [],
      lines: [],
      violations: [],
      nextScene: scene,
      changed: false,
    };
  }

  const applied = applyArchCommands(scene, commands);
  return {
    reply: applied.violations.length ? `Pratinjau ditolak: ${applied.violations.join(' ')}` : `Siap, pratinjau perubahan tersedia. Belum diterapkan.${scene.rabSnapshot ? ' RAB Froyek akan menghitung ulang setelah diterapkan.' : ''}`,
    commands,
    lines: applied.lines,
    violations: applied.violations,
    nextScene: applied.scene,
    changed: true,
  };
}
