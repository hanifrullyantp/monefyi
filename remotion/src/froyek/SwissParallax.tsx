import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { mergePanels } from "./load-episode";
import type { Episode, FroyekSwissParallaxProps, Panel, Timing, TimingPanel } from "./types";

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

export const C = {
  pine: "#0A3A2E",
  emerald: "#10B981",
  paper: "#D9D8D4",
  charcoal: "#0B0E0D",
  white: "#F4F7F5",
};

const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
const SPRING = { damping: 20, stiffness: 145, mass: 0.9 };
const WIPE_FRAMES = 12;
const PORTAL_FRAMES = 16;

const DARK_L1 = new Set(["L1_04.png", "L1_05.png", "L1_06.png", "L1_07.png", "L1_10.png", "L1_11.png", "L1_12.png"]);
const SPLIT_L1 = new Set(["L1_08.png", "L1_09.png"]);

// Bingkai panduan safe-zone: overlay UI yang digambar SafeZoneFrame.
const SAFE_ZONE_FRAME_ASSET = "L4_16.png";

export function assetPath(name: string): string {
  if (!name) return staticFile("froyek_assets/00_STYLE/og-image.png");
  if (name.startsWith("L3_UI_")) return staticFile(`froyek_assets/01_REAL_APP_UI/${name}`);
  if (name.startsWith("L1_")) return staticFile(`froyek_assets/L1_POSTERS/${name}`);
  if (name.startsWith("L2_")) return staticFile(`froyek_assets/L2_GEOMETRY/${name}`);
  if (name.startsWith("L3_")) return staticFile(`froyek_assets/L3_REAL_CUTOUTS/${name}`);
  if (name.startsWith("L4_")) return staticFile(`froyek_assets/L4_WIPES_PORTALS/${name}`);
  return staticFile(`froyek_assets/00_STYLE/${name}`);
}

type Tone = "light" | "dark" | "split";

function toneOf(l1: string): Tone {
  if (DARK_L1.has(l1)) return "dark";
  if (SPLIT_L1.has(l1)) return "split";
  return "light";
}

interface ScenePanelData {
  timing: TimingPanel;
  panel: Panel;
}

function usePop(frame: number, startAt: number) {
  const { fps } = useVideoConfig();
  return spring({ fps, frame: frame - startAt, config: SPRING });
}

// ---------------------------------------------------------------------------
// L1 + grid Swiss
// ---------------------------------------------------------------------------

const SwissGrid: React.FC<{ tone: Tone }> = ({ tone }) => {
  const color = tone === "dark" || tone === "split" ? "rgba(244,247,245,0.10)" : "rgba(11,14,13,0.10)";
  const cols = [270, 540, 810];
  const rows = [384, 768, 1152, 1536];
  return (
    <AbsoluteFill style={{ pointerEvents: "none", zIndex: 5 }}>
      {cols.map((x) => (
        <div key={`c${x}`} style={{ position: "absolute", left: x, top: 0, width: 1, height: HEIGHT, background: color }} />
      ))}
      {rows.map((y) => (
        <div key={`r${y}`} style={{ position: "absolute", left: 0, top: y, width: WIDTH, height: 1, background: color }} />
      ))}
    </AbsoluteFill>
  );
};

const LayerL1: React.FC<{ p: Panel; sf: number; dur: number }> = ({ p, sf, dur }) => {
  const speed = p.parallax_speeds?.L1 ?? 0.25;
  const drift = sf - dur / 2;
  const k = speed / 0.25;
  const x = drift * 0.1 * k;
  const y = drift * -0.16 * k;
  return (
    <Img
      src={assetPath(p.L1)}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: WIDTH,
        height: HEIGHT,
        objectFit: "cover",
        transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(1.09)`,
      }}
    />
  );
};

// ---------------------------------------------------------------------------
// L2: kata raksasa + geometri (spring damping 20, stiffness 145, mass 0.9)
// ---------------------------------------------------------------------------

const GiantWord: React.FC<{ p: Panel; sf: number }> = ({ p, sf }) => {
  const { fps } = useVideoConfig();
  const word = p.oversized_word || "";
  if (!word) return null;
  const triggerSec = p.oversized_word_trigger_sec ?? (p.end_sec && p.start_sec ? (p.end_sec - p.start_sec) * 0.42 : 2);
  const tw = Math.round(triggerSec * fps);
  const enter = spring({ fps, frame: sf - tw, config: SPRING });
  const tone = toneOf(p.L1);
  const fromLeft = p.panel_id !== "P3";
  const dir = fromLeft ? -1 : 1;
  const post = Math.max(0, sf - tw);
  const x = dir * (1 - enter) * 300 + dir * post * 1.15;
  const top = p.panel_id === "P3" ? 1220 : p.panel_id === "P7" ? 640 : 600;
  const fill = tone === "dark" || tone === "split" ? C.emerald : C.pine;
  return (
    <div
      style={{
        position: "absolute",
        top,
        left: fromLeft ? -48 : undefined,
        right: fromLeft ? undefined : -48,
        fontFamily: FONT,
        fontSize: 330,
        fontWeight: 900,
        lineHeight: 0.82,
        letterSpacing: "-0.06em",
        color: fill,
        opacity: (p.panel_id === "P3" ? 0.5 : 0.9) * (0.25 + 0.75 * enter),
        whiteSpace: "nowrap",
        transform: `translate3d(${x.toFixed(2)}px, 0, 0)`,
        zIndex: 8,
        mixBlendMode: tone === "light" ? "multiply" : "screen",
      }}
    >
      {word.toUpperCase()}
    </div>
  );
};

const LayerL2: React.FC<{ p: Panel; sf: number; dur: number }> = ({ p, sf, dur }) => {
  const pop = usePop(sf, 3);
  const speed = p.parallax_speeds?.L2 ?? 0.55;
  const drift = sf - dur / 2;
  const x = drift * -0.34 * (speed / 0.55);
  const y = drift * 0.2 * (speed / 0.55);
  const tone = toneOf(p.L1);
  return (
    <>
      <Img
        src={assetPath(p.L2)}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: WIDTH,
          height: HEIGHT,
          objectFit: "contain",
          opacity: Math.min(1, pop) * 0.95,
          transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(1.06 - 0.06 * pop).toFixed(4)}) rotate(${((1 - pop) * -4).toFixed(2)}deg)`,
          zIndex: 6,
          mixBlendMode: tone === "light" ? "multiply" : "normal",
        }}
      />
      <GiantWord p={p} sf={sf} />
    </>
  );
};

// ---------------------------------------------------------------------------
// Tipografi Swiss + pelat kontras adaptif
// ---------------------------------------------------------------------------

const ScreenText: React.FC<{ p: Panel; sf: number; compact?: boolean }> = ({ p, sf, compact }) => {
  const { fps } = useVideoConfig();
  const lines = (p.screen_text || "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return null;
  const tone = toneOf(p.L1);
  const triggers = p.line_triggers_rel || [0.08, 0.5];
  const plate =
    tone === "light"
      ? { background: "rgba(217,216,212,0.92)", color: C.charcoal, borderLeft: `10px solid ${C.emerald}` }
      : tone === "split"
        ? { background: "rgba(11,14,13,0.88)", color: C.white, borderLeft: `10px solid ${C.emerald}` }
        : { background: "rgba(11,14,13,0.42)", color: C.white, borderLeft: `10px solid ${C.emerald}` };
  return (
    <div
      style={{
        position: "absolute",
        left: 110,
        top: compact ? 86 : 136,
        width: 860,
        zIndex: 22,
        fontFamily: FONT,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 0,
      }}
    >
      <div style={{ ...plate, padding: compact ? "14px 22px 14px 24px" : "22px 28px 22px 30px", display: "flex", flexDirection: "column", gap: 10 }}>
        {lines.map((line, i) => {
          const trig = i === 0 ? triggers[0] ?? 0.08 : triggers[1] ?? 0.45;
          const ap = spring({ fps, frame: sf - Math.round(trig * fps), config: SPRING });
          const opacity = interpolate(ap, [0, 1], [0, 1], { extrapolateRight: "clamp" });
          const y = (1 - ap) * 44;
          if (i === 0) {
            return (
              <div
                key={i}
                style={{
                  opacity,
                  transform: `translateY(${y.toFixed(2)}px)`,
                  fontSize: compact ? 58 : 96,
                  fontWeight: 900,
                  lineHeight: 0.95,
                  letterSpacing: "-0.045em",
                  textTransform: "uppercase",
                  maxWidth: 800,
                }}
              >
                {line}
              </div>
            );
          }
          return (
            <div
              key={i}
              style={{
                opacity,
                transform: `translateY(${y.toFixed(2)}px)`,
                fontSize: compact ? 30 : 42,
                fontWeight: 700,
                lineHeight: 1.14,
                letterSpacing: "0.005em",
                textTransform: "uppercase",
              }}
            >
              {line}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// L3 cutout studio + L4 aksen
// ---------------------------------------------------------------------------

const LayerL3: React.FC<{ p: Panel; sf: number; dur: number }> = ({ p, sf, dur }) => {
  const pop = usePop(sf, 2);
  const layout = p.L3_layout || { scale: 0.76, dy: 110 };
  const drift = sf - dur / 2;
  const floatY = Math.sin((sf / 30) * 1.4) * 8;
  const x = drift * 0.42;
  const y = layout.dy + floatY + drift * 0.14;
  return (
    <Img
      src={assetPath(p.L3)}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: WIDTH,
        height: HEIGHT,
        objectFit: "contain",
        opacity: Math.min(1, pop * 1.2),
        transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${(layout.scale * (0.9 + 0.1 * pop)).toFixed(4)})`,
        transformOrigin: "50% 55%",
        filter: "drop-shadow(0 34px 46px rgba(0,0,0,0.34)) drop-shadow(0 8px 12px rgba(0,0,0,0.22))",
        zIndex: 10,
      }}
    />
  );
};

const LayerL4Accent: React.FC<{ p: Panel; sf: number; dur: number }> = ({ p, sf, dur }) => {
  const pop = usePop(sf, 5);
  if (!p.L4) return null;
  const drift = sf - dur / 2;
  return (
    <Img
      src={assetPath(p.L4)}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: WIDTH,
        height: HEIGHT,
        objectFit: "contain",
        opacity: Math.min(1, pop),
        transform: `translate3d(${(drift * 0.8).toFixed(2)}px, ${(drift * 0.24).toFixed(2)}px, 0) scale(${(0.94 + 0.06 * pop).toFixed(4)})`,
        zIndex: 16,
      }}
    />
  );
};

// ---------------------------------------------------------------------------
// Panel 2 / 6: bottom_callout capsule
// ---------------------------------------------------------------------------

const CalloutCapsule: React.FC<{ callout: { trigger_rel: number; text: string }; sf: number }> = ({ callout, sf }) => {
  const { fps } = useVideoConfig();
  const ap = spring({ fps, frame: sf - Math.round(callout.trigger_rel * fps), config: SPRING });
  return (
    <div
      style={{
        position: "absolute",
        left: 110,
        right: 110,
        bottom: 172,
        zIndex: 32,
        opacity: interpolate(ap, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
        transform: `translateY(${((1 - ap) * 46).toFixed(2)}px) scale(${(0.94 + 0.06 * ap).toFixed(3)})`,
        background: C.charcoal,
        border: "2px solid rgba(244,247,245,0.18)",
        borderRadius: 999,
        padding: "26px 36px",
        display: "flex",
        alignItems: "center",
        gap: 18,
        fontFamily: FONT,
        color: C.white,
        fontSize: 34,
        fontWeight: 800,
        letterSpacing: "0.04em",
        lineHeight: 1.12,
        boxShadow: "0 18px 40px rgba(0,0,0,0.35)",
      }}
    >
      <div style={{ width: 20, height: 20, borderRadius: 999, background: C.emerald, flexShrink: 0 }} />
      <div>{callout.text}</div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Panel 3: checklist pills progresif
// ---------------------------------------------------------------------------

const PillStack: React.FC<{ pills: { trigger_rel: number; code: string; text: string }[]; sf: number }> = ({ pills, sf }) => {
  const { fps } = useVideoConfig();
  return (
    <div style={{ position: "absolute", left: 110, right: 110, top: 1090, zIndex: 30, display: "flex", flexDirection: "column", gap: 22 }}>
      {pills.map((pill) => {
        const ap = spring({ fps, frame: sf - Math.round(pill.trigger_rel * fps), config: SPRING });
        return (
          <div
            key={pill.code}
            style={{
              display: "flex",
              alignItems: "stretch",
              gap: 14,
              opacity: interpolate(ap, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
              transform: `translateY(${((1 - ap) * 48).toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                width: 92,
                background: C.emerald,
                color: C.charcoal,
                borderRadius: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: FONT,
                fontSize: 40,
                fontWeight: 900,
                letterSpacing: "-0.02em",
                transform: `scale(${(0.86 + 0.14 * ap).toFixed(3)})`,
              }}
            >
              {pill.code}
            </div>
            <div
              style={{
                flex: 1,
                background: "rgba(217,216,212,0.95)",
                color: C.charcoal,
                borderRadius: 10,
                padding: "24px 28px",
                fontFamily: FONT,
                fontSize: 40,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                lineHeight: 1.08,
                textTransform: "uppercase",
                boxShadow: "0 16px 34px rgba(0,0,0,0.28)",
                display: "flex",
                alignItems: "center",
              }}
            >
              {pill.text}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Panel 5: screenshot app di dalam bezel ponsel L4_08 + smooth zoom-in
// ---------------------------------------------------------------------------

const SCREEN = { x: 216, y: 238, w: 648, h: 1442 };

const Panel5UI: React.FC<{ p: Panel; sf: number }> = ({ p, sf }) => {
  const { fps } = useVideoConfig();
  const switchF = Math.round((p.ui_switch_rel ?? 1.2) * fps);
  const cross = interpolate(sf, [switchF, switchF + 9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE_OUT });
  const focus = p.ui_zoom_focus || { trigger_rel: 1.2, scale: 1.24, origin_x: 50, origin_y: 46 };
  const zoomP = spring({ fps, frame: sf - Math.round(focus.trigger_rel * fps), config: { damping: 22, stiffness: 110, mass: 1 } });
  const z = 1 + (focus.scale - 1) * zoomP;
  const dx = ((50 - focus.origin_x) / 100) * SCREEN.w * (z - 1) * 0.9;
  const dy = ((50 - focus.origin_y) / 100) * SCREEN.h * (z - 1) * 0.9;
  const pillAp = spring({ fps, frame: sf - Math.round((p.ui_pill_rel ?? 1.4) * fps), config: SPRING });
  const introSrc = p.L3_intro_ui || p.L3;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: SCREEN.x,
          top: SCREEN.y,
          width: SCREEN.w,
          height: SCREEN.h,
          borderRadius: 44,
          overflow: "hidden",
          background: C.charcoal,
          zIndex: 12,
          boxShadow: "inset 0 0 0 2px rgba(244,247,245,0.08)",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: SCREEN.w,
            height: SCREEN.h,
            transformOrigin: `${focus.origin_x}% ${focus.origin_y}%`,
            transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${z.toFixed(4)})`,
          }}
        >
          {cross < 1 ? (
            <Img
              src={assetPath(introSrc)}
              style={{ position: "absolute", left: 0, top: 0, width: SCREEN.w, height: SCREEN.h, objectFit: "cover", objectPosition: "top center", opacity: 1 - cross }}
            />
          ) : null}
          <Img
            src={assetPath(p.L3)}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: SCREEN.w,
              height: SCREEN.h,
              objectFit: "cover",
              objectPosition: "top center",
              opacity: cross,
              transform: `scale(${(1 + 0.05 * (1 - cross)).toFixed(4)})`,
            }}
          />
        </div>
      </div>
      {p.ui_pill_text ? (
        <div
          style={{
            position: "absolute",
            left: SCREEN.x + 26,
            width: SCREEN.w - 52,
            top: SCREEN.y + SCREEN.h - 148,
            zIndex: 42,
            display: "flex",
            justifyContent: "center",
            opacity: interpolate(pillAp, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
            transform: `translateY(${((1 - pillAp) * 36).toFixed(2)}px)`,
          }}
        >
          <div
            style={{
              background: C.paper,
              color: C.charcoal,
              borderRadius: 999,
              padding: "18px 30px",
              fontFamily: FONT,
              fontSize: 32,
              fontWeight: 900,
              letterSpacing: "0.02em",
              textAlign: "center",
              textTransform: "uppercase",
              boxShadow: "0 14px 30px rgba(0,0,0,0.4)",
              border: `4px solid ${C.emerald}`,
            }}
          >
            {p.ui_pill_text}
          </div>
        </div>
      ) : null}
      <Img
        src={assetPath("L4_08.png")}
        style={{ position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, objectFit: "contain", zIndex: 40, filter: "drop-shadow(0 40px 60px rgba(0,0,0,0.45))" }}
      />
    </>
  );
};

// ---------------------------------------------------------------------------
// Panel 8: L1_12 + L2_12 + L3_60 monumen origami + kapsul froyek.com berdenyut
// ---------------------------------------------------------------------------

const Panel8CTA: React.FC<{ p: Panel; sf: number; dur: number }> = ({ p, sf, dur }) => {
  const { fps } = useVideoConfig();
  const pop = spring({ fps, frame: sf - 3, config: SPRING });
  const lines = (p.screen_text || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const domain = (lines[0] || "froyek.com").toLowerCase();
  const promise = lines[1] || "Fokus menjual dan mengerjakan. Sisanya dirapikan froyek.";
  const cta = lines[2] || "CEK ALUR KERJA DI froyek.com";
  const drift = sf - dur / 2;

  const pulseAt = Math.round((p.capsule_pulse_rel ?? 1.4) * fps);
  const pulseT = sf - pulseAt;
  const beat = pulseT >= 0 && pulseT < 30 ? Math.sin((pulseT / 30) * Math.PI * 3) * Math.exp(-pulseT / 16) : 0;
  const capsuleAp = spring({ fps, frame: sf - 4, config: SPRING });
  const promiseAp = spring({ fps, frame: sf - Math.max(6, Math.round(pulseAt * 0.55)), config: SPRING });
  const ctaAp = spring({ fps, frame: sf - Math.round((p.cta_pill_rel ?? 0.4) * fps), config: SPRING });

  return (
    <>
      <Img
        src={assetPath("L1_12.png")}
        style={{ position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, objectFit: "cover", transform: `translate3d(${(drift * 0.06).toFixed(2)}px, ${(drift * -0.1).toFixed(2)}px, 0) scale(1.08)` }}
      />
      <Img
        src={assetPath("L2_12.png")}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: WIDTH,
          height: HEIGHT,
          objectFit: "contain",
          opacity: Math.min(1, pop) * 0.9,
          transform: `translate3d(${(drift * -0.16).toFixed(2)}px, ${(drift * 0.1).toFixed(2)}px, 0) scale(${(1.05 - 0.05 * pop).toFixed(4)})`,
          zIndex: 6,
        }}
      />
      <Img
        src={assetPath("L3_60.png")}
        style={{
          position: "absolute",
          left: 0,
          top: -60,
          width: WIDTH,
          height: HEIGHT,
          objectFit: "contain",
          opacity: Math.min(1, pop * 1.15),
          transform: `translate3d(${(drift * 0.22).toFixed(2)}px, ${(Math.sin((sf / 30) * 1.2) * 6).toFixed(2)}px, 0) scale(${(0.84 * (0.92 + 0.08 * pop)).toFixed(4)})`,
          filter: "drop-shadow(0 34px 46px rgba(0,0,0,0.4))",
          zIndex: 10,
        }}
      />

      <div style={{ position: "absolute", left: 0, right: 0, top: 1150, zIndex: 30, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", fontFamily: FONT, padding: "0 70px" }}>
        <div
          style={{
            background: C.emerald,
            color: C.charcoal,
            fontSize: 84,
            fontWeight: 900,
            letterSpacing: "-0.035em",
            lineHeight: 1,
            padding: "28px 66px 30px",
            borderRadius: 999,
            opacity: interpolate(capsuleAp, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
            transform: `scale(${((0.82 + 0.18 * capsuleAp) * (1 + 0.085 * beat)).toFixed(4)})`,
            boxShadow: `0 20px 60px rgba(16,185,129,${(0.32 + 0.22 * Math.max(0, beat)).toFixed(3)})`,
          }}
        >
          {domain}
        </div>
        <div
          style={{
            marginTop: 36,
            color: C.white,
            fontSize: 52,
            fontWeight: 800,
            lineHeight: 1.08,
            letterSpacing: "-0.02em",
            maxWidth: 900,
            textShadow: "0 3px 22px rgba(0,0,0,0.65)",
            opacity: interpolate(promiseAp, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
            transform: `translateY(${((1 - promiseAp) * 34).toFixed(2)}px)`,
          }}
        >
          {promise}
        </div>
        <div
          style={{
            marginTop: 44,
            background: C.charcoal,
            color: C.white,
            border: "2px solid rgba(244,247,245,0.22)",
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: "0.03em",
            lineHeight: 1.15,
            padding: "24px 42px",
            borderRadius: 999,
            maxWidth: 880,
            textTransform: "uppercase",
            boxShadow: "0 16px 36px rgba(0,0,0,0.45)",
            opacity: interpolate(ctaAp, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
            transform: `translateY(${((1 - ctaAp) * 40).toFixed(2)}px) scale(${(0.94 + 0.06 * ctaAp).toFixed(3)})`,
          }}
        >
          {cta}
        </div>
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
// Satu scene panel (4 layer + tipografi)
// ---------------------------------------------------------------------------

const Scene: React.FC<{ data: ScenePanelData; localFrame: number; durationFrames: number }> = ({ data, localFrame, durationFrames }) => {
  const { timing, panel } = data;
  const tone = toneOf(panel.L1);
  const isP5 = timing.panel_id === "P5";
  const isP8 = timing.panel_id === "P8";
  const scrim = tone === "dark" || tone === "split";
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: C.charcoal }}>
      {isP8 ? (
        <Panel8CTA p={panel} sf={localFrame} dur={durationFrames} />
      ) : (
        <>
          <LayerL1 p={panel} sf={localFrame} dur={durationFrames} />
          <LayerL2 p={panel} sf={localFrame} dur={durationFrames} />
          {isP5 ? (
            <Panel5UI p={panel} sf={localFrame} />
          ) : (
            <>
              <LayerL3 p={panel} sf={localFrame} dur={durationFrames} />
              <LayerL4Accent p={panel} sf={localFrame} dur={durationFrames} />
            </>
          )}
          {scrim ? (
            <AbsoluteFill style={{ zIndex: 18, background: "linear-gradient(180deg, rgba(8,12,10,0.62) 0%, rgba(8,12,10,0.0) 34%, rgba(8,12,10,0.0) 76%, rgba(8,12,10,0.5) 100%)" }} />
          ) : null}
          <ScreenText p={panel} sf={localFrame} compact={isP5} />
          {timing.checklist_pills?.length ? <PillStack pills={timing.checklist_pills} sf={localFrame} /> : null}
          {timing.bottom_callout && !isP5 ? <CalloutCapsule callout={timing.bottom_callout} sf={localFrame} /> : null}
        </>
      )}
      <SwissGrid tone={tone} />
    </AbsoluteFill>
  );
};

const SafeZoneFrame: React.FC = () => (
  <Img
    src={assetPath(SAFE_ZONE_FRAME_ASSET)}
    style={{ position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, objectFit: "contain", opacity: 0.5, zIndex: 70, pointerEvents: "none" }}
  />
);

function findPanelIndex(timing: Timing, frame: number): number {
  for (let i = timing.panels.length - 1; i >= 0; i -= 1) {
    if (frame >= timing.panels[i].startFrame) return i;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Komposisi utama
// ---------------------------------------------------------------------------

export const FroyekSwissParallax: React.FC<FroyekSwissParallaxProps> = ({ episodeId, episode, timing, loadError }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (!episode || !timing) {
    return (
      <AbsoluteFill style={{ background: C.charcoal, color: C.white, justifyContent: "center", alignItems: "center", fontFamily: FONT, padding: 90, textAlign: "center" }}>
        <div style={{ fontSize: 64, fontWeight: 900, letterSpacing: "-0.03em" }}>{episodeId}</div>
        <div style={{ fontSize: 34, fontWeight: 600, marginTop: 28, lineHeight: 1.4, color: C.paper }}>{loadError || "Episode belum siap."}</div>
      </AbsoluteFill>
    );
  }

  const panels = mergePanels(timing, episode);
  const scenes: ScenePanelData[] = timing.panels.map((tp, i) => ({ timing: tp, panel: panels[i] }));
  const idx = findPanelIndex(timing, frame);
  const current = scenes[idx];
  const prev = idx > 0 ? scenes[idx - 1] : null;
  const localFrame = frame - current.timing.startFrame;
  const trans = current.timing.transition_in;

  const isWipe = trans === "object_wipe" && prev !== null && localFrame < WIPE_FRAMES;
  const isPortal = trans === "portal_zoom" && prev !== null && localFrame < PORTAL_FRAMES;

  const wipeProgress = interpolate(localFrame, [0, WIPE_FRAMES - 1], [0, 1], { extrapolateRight: "clamp", easing: EASE_OUT });
  const portalProgress = interpolate(localFrame, [0, PORTAL_FRAMES - 1], [0, 1], { extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
  const wipeFromLeft = idx % 2 === 1;
  const wipeName = current.timing.wipe_asset || "L4_01.png";

  const holeR = interpolate(portalProgress, [0, 1], [40, 1560]);
  const mask = `radial-gradient(circle ${holeR.toFixed(1)}px at 50% 50%, rgba(0,0,0,0) 0px, rgba(0,0,0,0) ${Math.max(0, holeR - 4).toFixed(1)}px, rgba(0,0,0,1) ${holeR.toFixed(1)}px)`;

  const sfx: { src: string; from: number; vol: number }[] = [];
  timing.panels.forEach((tp) => {
    if (tp.startFrame <= 0) return;
    if (tp.transition_in === "object_wipe") {
      sfx.push({ src: "whoosh.wav", from: tp.startFrame, vol: 0.85 });
      sfx.push({ src: "paper_thud.wav", from: tp.startFrame + 5, vol: 0.8 });
    }
    if (tp.transition_in === "portal_zoom") {
      sfx.push({ src: "whoosh.wav", from: tp.startFrame, vol: 0.9 });
    }
    tp.checklist_pills?.forEach((pill) => {
      sfx.push({ src: "soft_click.wav", from: tp.startFrame + Math.round(pill.trigger_rel * fps), vol: 0.8 });
    });
  });

  return (
    <AbsoluteFill style={{ background: C.charcoal, fontFamily: FONT }}>
      <Audio src={staticFile(`froyek_runtime/${timing.episodeId}/vo.wav`)} volume={1} />
      {sfx.map((cue, i) => (
        <Sequence key={`${cue.src}-${cue.from}-${i}`} from={cue.from} durationInFrames={Math.round(0.5 * fps)} layout="none">
          <Audio src={staticFile(`froyek_sfx/${cue.src}`)} volume={cue.vol} />
        </Sequence>
      ))}

      {isPortal ? (
        <AbsoluteFill>
          <Scene data={current} localFrame={localFrame} durationFrames={current.timing.endFrame - current.timing.startFrame} />
          <AbsoluteFill style={{ WebkitMaskImage: mask, maskImage: mask }}>
            <Scene data={prev as ScenePanelData} localFrame={frame - (prev as ScenePanelData).timing.startFrame} durationFrames={(prev as ScenePanelData).timing.endFrame - (prev as ScenePanelData).timing.startFrame} />
          </AbsoluteFill>
          <Img
            src={assetPath(current.timing.portal_asset || "L4_07.png")}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: WIDTH,
              height: HEIGHT,
              objectFit: "contain",
              transform: `scale(${(1 + (4.8 - 1) * portalProgress).toFixed(4)})`,
              transformOrigin: "50% 50%",
              opacity: interpolate(portalProgress, [0.82, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
              zIndex: 50,
            }}
          />
        </AbsoluteFill>
      ) : isWipe ? (
        <AbsoluteFill>
          <Scene data={prev as ScenePanelData} localFrame={frame - (prev as ScenePanelData).timing.startFrame} durationFrames={(prev as ScenePanelData).timing.endFrame - (prev as ScenePanelData).timing.startFrame} />
          <AbsoluteFill style={{ clipPath: wipeFromLeft ? `inset(0 ${((1 - wipeProgress) * 100).toFixed(2)}% 0 0)` : `inset(0 0 0 ${((1 - wipeProgress) * 100).toFixed(2)}%)` }}>
            <Scene data={current} localFrame={localFrame} durationFrames={current.timing.endFrame - current.timing.startFrame} />
          </AbsoluteFill>
          <Img
            src={assetPath(wipeName)}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: WIDTH,
              height: HEIGHT,
              objectFit: "contain",
              transform: `translate3d(${((wipeFromLeft ? -1 : 1) * (1 - wipeProgress) * WIDTH).toFixed(2)}px, 0, 0) rotate(${((wipeFromLeft ? -1 : 1) * (1 - wipeProgress) * 8).toFixed(2)}deg)`,
              zIndex: 50,
            }}
          />
        </AbsoluteFill>
      ) : (
        <Scene data={current} localFrame={localFrame} durationFrames={current.timing.endFrame - current.timing.startFrame} />
      )}

      <SafeZoneFrame />
    </AbsoluteFill>
  );
};

export type { Episode };
