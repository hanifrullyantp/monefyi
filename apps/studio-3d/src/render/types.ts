export type RenderStyle = 'Modern' | 'Minimalis' | 'Japandi' | 'Klasik' | 'Industrial';
export type RenderLight = 'siang' | 'malam' | 'hangat';
export type RenderQuality = 'preview' | 'final';
export type RenderStatus = 'antre' | 'jalan' | 'selesai' | 'gagal';

export interface RenderCamera {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface RenderPasses {
  shaded: string;
  depth: string;
  normal: string;
  segment: string;
  crease: string;
  camera: RenderCamera;
  seed: number;
}

export interface RenderPrompt {
  text: string;
  style: RenderStyle;
  light: RenderLight;
}

export interface RenderOptions {
  quality: RenderQuality;
  seed: number;
  variation: number;
  watermark: boolean;
  lockCamera: boolean;
  lockMaterials: boolean;
}

export interface RenderJob {
  id: string;
  status: RenderStatus;
  image: string | null;
  error: string | null;
  credits: number;
  seed: number;
  drift: { score: number; drifted: boolean } | null;
}

export interface RenderProvider {
  submit(passes: RenderPasses, prompt: RenderPrompt, options: RenderOptions): Promise<{ jobId: string }>;
  poll(jobId: string): Promise<RenderJob>;
  cancel(jobId: string): Promise<void>;
}

export interface CreditAccount {
  plan: 'gratis' | 'pro';
  balance: number;
  usedToday: number;
  day: string;
  dailyLimit: number;
}
