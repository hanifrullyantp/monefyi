import { staticFile } from "remotion";
import type { Episode, FroyekSwissParallaxProps, Panel, Timing } from "./types";

const MASTER_PATH = "froyek_assets/02_RENDERED_VIDEOS_150/Froyek_150_Episodes_Master.json";

let masterCache: Promise<{ episodes: Episode[] }> | null = null;

function loadMaster(): Promise<{ episodes: Episode[] }> {
  if (!masterCache) {
    masterCache = fetch(staticFile(MASTER_PATH)).then((res) => {
      if (!res.ok) throw new Error(`Master JSON tidak bisa dimuat (${res.status})`);
      return res.json();
    });
  }
  return masterCache;
}

export async function loadEpisodeProps(episodeId: string): Promise<FroyekSwissParallaxProps> {
  const id = episodeId.toUpperCase();
  const master = await loadMaster();
  const episode = master.episodes.find((e) => e.episode_id === id);
  if (!episode) {
    return { episodeId: id, episode: null, timing: null, loadError: `Episode ${id} tidak ditemukan di master JSON` };
  }
  try {
    const res = await fetch(staticFile(`froyek_runtime/${id}/timing.json`));
    if (!res.ok) {
      return {
        episodeId: id,
        episode,
        timing: null,
        loadError: `VO ${id} belum dibangun. Jalankan: npm run froyek:vo -- ${id}`,
      };
    }
    const timing = (await res.json()) as Timing;
    return { episodeId: id, episode, timing };
  } catch (err) {
    return { episodeId: id, episode, timing: null, loadError: `timing.json ${id} gagal dibaca: ${String(err)}` };
  }
}

export function mergePanels(timing: Timing, episode: Episode): Panel[] {
  return timing.panels.map((tp) => {
    const ep = episode.panels.find((p) => p.panel_id === tp.panel_id) || ({} as Panel);
    return {
      ...ep,
      ...tp,
      screen_text: ep.screen_text || "",
      vo_script: ep.vo_script || "",
    } as unknown as Panel;
  });
}
