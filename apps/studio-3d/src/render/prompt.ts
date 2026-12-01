import type { RenderLight, RenderStyle } from './types';

export const RENDER_STYLES: RenderStyle[] = ['Modern', 'Minimalis', 'Japandi', 'Klasik', 'Industrial'];
export const RENDER_LIGHTS: RenderLight[] = ['siang', 'malam', 'hangat'];

const LIGHT_TEXT: Record<RenderLight, string> = {
  siang: 'cahaya siang dari jendela, netral',
  malam: 'malam hari, lampu dalam kabinet menyala',
  hangat: 'cahaya hangat 3000K, suasana rumah tinggal',
};

export interface RenderMaterialNote {
  nama: string;
  warna: string;
}

export function renderPrompt(input: {
  nama: string;
  tinggiTotalCm: number;
  materials: RenderMaterialNote[];
  countertop: string;
  style: RenderStyle;
  light: RenderLight;
  lockCamera: boolean;
  lockMaterials: boolean;
}): string {
  const surfaces = input.materials.slice(0, 8).map((item) => `${item.nama} warna ${item.warna}`).join('; ') || 'material bawaan dapur';
  const locks = [
    input.lockCamera ? 'Kunci posisi kamera.' : '',
    input.lockMaterials ? 'Kunci warna material utama.' : '',
  ].filter(Boolean).join(' ');
  return [
    `Foto realistis dapur "${input.nama}", gaya ${input.style}.`,
    `Pencahayaan: ${LIGHT_TEXT[input.light]}.`,
    `Tinggi total kabinet ${input.tinggiTotalCm} cm. Meja: ${input.countertop}.`,
    `Permukaan: ${surfaces}.`,
    'Ikuti geometri kabinet pada gambar panduan. Jangan menambah, menghapus, atau mengubah bentuk kabinet.',
    locks,
  ].filter(Boolean).join(' ');
}
