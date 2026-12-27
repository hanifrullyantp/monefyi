export interface Pill {
  trigger_rel: number;
  code: string;
  text: string;
  src_phrase?: string;
}

export interface Callout {
  trigger_rel: number;
  text: string;
  src_phrase?: string;
}

export interface ZoomFocus {
  trigger_rel: number;
  scale: number;
  origin_x: number;
  origin_y: number;
  src_phrase?: string;
}

export interface Panel {
  panel_id: string;
  phase: string;
  transition_in: string;
  vo_script: string;
  screen_text: string;
  L1: string;
  L2: string;
  L3: string;
  L4: string;
  oversized_word?: string;
  oversized_word_trigger_sec?: number;
  parallax_speeds?: Record<string, number>;
  L3_layout?: { scale: number; dy: number };
  wipe_asset?: string;
  portal_asset?: string;
  line_triggers_rel?: number[];
  checklist_pills?: Pill[];
  bottom_callout?: Callout;
  ui_zoom_focus?: ZoomFocus;
  ui_switch_rel?: number;
  ui_pill_rel?: number;
  ui_pill_text?: string;
  L3_intro_ui?: string;
  cta_pill_rel?: number;
  capsule_pulse_rel?: number;
  start_sec?: number;
  end_sec?: number;
}

export interface Episode {
  episode_id: string;
  wave_id: string;
  wave_folder: string;
  wave_theme: string;
  output_filename: string;
  vo_full_single_take: string;
  vo_word_count: number;
  vo_tempo_target?: number;
  cta_type?: string;
  panels: Panel[];
}

export interface TimingPanel {
  panel_id: string;
  phase: string;
  transition_in: string;
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  L1: string;
  L2: string;
  L3: string;
  L4: string;
  oversized_word: string;
  wipe_asset: string | null;
  portal_asset: string | null;
  line_triggers_rel: [number, number];
  L3_layout: { scale: number; dy: number } | null;
  oversized_word_trigger_sec?: number;
  checklist_pills?: Pill[];
  bottom_callout?: Callout;
  L3_intro_ui?: string;
  ui_switch_rel?: number;
  ui_pill_rel?: number;
  ui_pill_text?: string;
  ui_zoom_focus?: ZoomFocus;
  cta_pill_rel?: number;
  capsule_pulse_rel?: number;
}

export interface Timing {
  episodeId: string;
  fps: number;
  durationSec: number;
  durationInFrames: number;
  speechStartSec: number;
  speechEndSec: number;
  speechDurationSec: number;
  words: number;
  wpm: number;
  panels: TimingPanel[];
  audio: {
    voice: string;
    rate: string;
    tempo: number;
    loudness: { integrated_lufs: number | null; true_peak_dbfs: number | null };
  };
}

export type FroyekSwissParallaxProps = {
  episodeId: string;
  episode?: Episode | null;
  timing?: Timing | null;
  loadError?: string;
};

export interface ScenePanel {
  timing: TimingPanel;
  episodePanel: Panel;
}
