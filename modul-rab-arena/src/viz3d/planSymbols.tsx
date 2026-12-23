import type { FurnitureItem, Opening, Room } from "../data/types";
import type { GardenZone } from "../architecture/openingsAndBioclimatic";
import type { MepSynthesisResult } from "../mep/types";
import { computeDoorSwingGeometry } from "../architecture/wallsAndOpenings";
import { boundingBox, pointInPolygon, type Polygon } from "../geometry/polygon";

export interface PlanSymbolsProps {
  rooms: readonly Room[];
  footprint: Polygon;
  openings?: readonly Opening[];
  furniture?: readonly FurnitureItem[];
  level: number;
  roadBearing?: number;
  showSymbols?: boolean;
  showFurniture?: boolean;
  /** Skala koordinat (1 untuk meter langsung di LayoutEditor, atau `scale` piksel/m di FloorPlanView). */
  unitPerMeter?: number;
  offsetX?: number;
  offsetY?: number;
  mep?: MepSynthesisResult;
  gardens?: readonly GardenZone[];
  layers?: Partial<Record<PlanLayer, boolean>>;
  /** Render wall/footprint geometry here only when the parent does not already draw it. */
  showArchitectureGeometry?: boolean;
}

export type PlanLayer = "architecture" | "garden" | "lighting" | "power" | "plumbing" | "structure";

function renderFurnitureShape(item: FurnitureItem, lw: number, ld: number, s: number) {
  const stroke = "#475569";
  const thin = Math.max(0.018 * s, 0.45);
  const x = -lw / 2;
  const y = -ld / 2;

  switch (item.kind) {
    case "kasur_single":
    case "kasur_queen":
    case "kasur_king": {
      const headH = ld * 0.1;
      const pillowH = ld * 0.2;
      const twoPillows = item.kind !== "kasur_single" && lw >= 1.2 * s;
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.04 * s} fill="#FFFFFF" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} />
          <rect x={x} y={y} width={lw} height={headH} fill="#CBD5E1" stroke={stroke} strokeWidth={thin * 0.8} />
          {twoPillows ? (
            <>
              <rect x={x + lw * 0.08} y={y + headH + 0.04 * s} width={lw * 0.38} height={pillowH} rx={0.04 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
              <rect x={x + lw * 0.54} y={y + headH + 0.04 * s} width={lw * 0.38} height={pillowH} rx={0.04 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
            </>
          ) : (
            <rect x={x + lw * 0.14} y={y + headH + 0.04 * s} width={lw * 0.72} height={pillowH} rx={0.04 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
          )}
          <line x1={x} y1={y + ld * 0.45} x2={x + lw} y2={y + ld * 0.45} stroke={stroke} strokeWidth={thin * 0.7} strokeDasharray={`${0.08 * s} ${0.05 * s}`} />
        </g>
      );
    }

    case "lemari":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} fill="#F8FAFC" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} />
          <line x1={x} y1={y} x2={x + lw} y2={y + ld} stroke={stroke} strokeWidth={thin * 0.6} />
          <line x1={x + lw} y1={y} x2={x} y2={y + ld} stroke={stroke} strokeWidth={thin * 0.6} />
        </g>
      );

    case "sofa": {
      const arm = Math.min(lw * 0.12, 0.18 * s);
      const back = ld * 0.24;
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.06 * s} fill="#FFFFFF" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} />
          <rect x={x} y={y} width={lw} height={back} rx={0.04 * s} fill="#E2E8F0" stroke={stroke} strokeWidth={thin * 0.8} />
          <rect x={x} y={y + back * 0.4} width={arm} height={ld - back * 0.4} rx={0.03 * s} fill="#E2E8F0" stroke={stroke} strokeWidth={thin * 0.7} />
          <rect x={x + lw - arm} y={y + back * 0.4} width={arm} height={ld - back * 0.4} rx={0.03 * s} fill="#E2E8F0" stroke={stroke} strokeWidth={thin * 0.7} />
          <line x1={0} y1={y + back} x2={0} y2={y + ld} stroke={stroke} strokeWidth={thin * 0.6} />
        </g>
      );
    }

    case "meja_tamu":
      return (
        <rect x={x} y={y} width={lw} height={ld} rx={0.06 * s} fill="#FFFFFF" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} />
      );

    case "meja_makan": {
      const chair = Math.min(lw * 0.24, 0.28 * s);
      const chD = Math.min(ld * 0.22, 0.18 * s);
      return (
        <g>
          <rect x={x + lw * 0.18} y={y - chD * 0.7} width={chair} height={chD} rx={0.03 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
          <rect x={x + lw * 0.58} y={y - chD * 0.7} width={chair} height={chD} rx={0.03 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
          <rect x={x + lw * 0.18} y={y + ld - chD * 0.3} width={chair} height={chD} rx={0.03 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
          <rect x={x + lw * 0.58} y={y + ld - chD * 0.3} width={chair} height={chD} rx={0.03 * s} fill="#F1F5F9" stroke={stroke} strokeWidth={thin * 0.7} />
          <rect x={x} y={y} width={lw} height={ld} rx={0.05 * s} fill="#FFFFFF" fillOpacity="0.94" stroke={stroke} strokeWidth={thin} />
        </g>
      );
    }

    case "kitchen_set_i":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} fill="#F8FAFC" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} />
          <rect x={x + lw * 0.08} y={y + ld * 0.15} width={lw * 0.28} height={ld * 0.7} rx={0.03 * s} fill="#E0F2FE" stroke={stroke} strokeWidth={thin * 0.75} />
          <circle cx={x + lw * 0.7} cy={y + ld * 0.35} r={Math.min(lw, ld) * 0.18} fill="none" stroke={stroke} strokeWidth={thin * 0.75} />
          <circle cx={x + lw * 0.85} cy={y + ld * 0.62} r={Math.min(lw, ld) * 0.18} fill="none" stroke={stroke} strokeWidth={thin * 0.75} />
        </g>
      );

    case "kitchen_set_l": {
      const arm = Math.min(0.55 * s, ld * 0.42, lw * 0.38);
      const pathD = `M ${x} ${y} H ${x + lw} V ${y + arm} H ${x + arm} V ${y + ld} H ${x} Z`;
      return (
        <g>
          <path d={pathD} fill="#F8FAFC" fillOpacity="0.92" stroke={stroke} strokeWidth={thin} strokeLinejoin="round" />
          <rect x={x + lw * 0.55} y={y + arm * 0.15} width={lw * 0.25} height={arm * 0.7} rx={0.03 * s} fill="#E0F2FE" stroke={stroke} strokeWidth={thin * 0.75} />
          <circle cx={x + arm * 0.5} cy={y + ld * 0.62} r={arm * 0.24} fill="none" stroke={stroke} strokeWidth={thin * 0.75} />
          <circle cx={x + arm * 0.5} cy={y + ld * 0.82} r={arm * 0.22} fill="none" stroke={stroke} strokeWidth={thin * 0.75} />
        </g>
      );
    }

    case "kulkas":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} fill="#F1F5F9" fillOpacity="0.94" stroke={stroke} strokeWidth={thin} />
          <line x1={x} y1={y + ld * 0.85} x2={x + lw} y2={y + ld * 0.85} stroke={stroke} strokeWidth={thin * 0.7} />
          <text x={0} y={0.08 * s} textAnchor="middle" fontSize={Math.max(0.18 * s, 5)} fill={stroke} fontWeight="700">R</text>
        </g>
      );

    case "kloset":
      return (
        <g>
          <rect x={x + lw * 0.08} y={y} width={lw * 0.84} height={ld * 0.28} rx={0.03 * s} fill="#FFFFFF" stroke={stroke} strokeWidth={thin} />
          <ellipse cx={0} cy={y + ld * 0.65} rx={lw * 0.42} ry={ld * 0.34} fill="#FFFFFF" stroke={stroke} strokeWidth={thin} />
        </g>
      );

    case "wastafel":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.06 * s} fill="#FFFFFF" fillOpacity="0.94" stroke={stroke} strokeWidth={thin} />
          <ellipse cx={0} cy={y + ld * 0.54} rx={lw * 0.34} ry={ld * 0.32} fill="#E0F2FE" stroke={stroke} strokeWidth={thin * 0.75} />
          <circle cx={0} cy={y + ld * 0.16} r={0.03 * s} fill={stroke} />
        </g>
      );

    case "shower":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.04 * s} fill="#F0F9FF" fillOpacity="0.88" stroke={stroke} strokeWidth={thin} />
          <line x1={x} y1={y} x2={x + lw} y2={y + ld} stroke={stroke} strokeWidth={thin * 0.65} strokeDasharray={`${0.06 * s} ${0.05 * s}`} />
          <line x1={x + lw} y1={y} x2={x} y2={y + ld} stroke={stroke} strokeWidth={thin * 0.65} strokeDasharray={`${0.06 * s} ${0.05 * s}`} />
          <circle cx={0} cy={0} r={Math.min(lw, ld) * 0.1} fill={stroke} />
        </g>
      );

    case "bak_mandi":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.05 * s} fill="#E0F2FE" fillOpacity="0.9" stroke={stroke} strokeWidth={thin} />
          <rect x={x + lw * 0.12} y={y + ld * 0.12} width={lw * 0.76} height={ld * 0.76} rx={0.04 * s} fill="#BAE6FD" stroke={stroke} strokeWidth={thin * 0.7} />
        </g>
      );

    case "mobil":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={lw * 0.22} fill="#F8FAFC" fillOpacity="0.9" stroke="#334155" strokeWidth={thin * 1.1} />
          <rect x={x + lw * 0.14} y={y + ld * 0.22} width={lw * 0.72} height={ld * 0.16} rx={0.06 * s} fill="#CBD5E1" stroke="#334155" strokeWidth={thin * 0.75} />
          <rect x={x + lw * 0.16} y={y + ld * 0.64} width={lw * 0.68} height={ld * 0.14} rx={0.06 * s} fill="#CBD5E1" stroke="#334155" strokeWidth={thin * 0.75} />
          <line x1={x + lw * 0.16} y1={y + ld * 0.42} x2={x + lw * 0.84} y2={y + ld * 0.42} stroke="#94A3B8" strokeWidth={thin * 0.65} />
          <line x1={x + lw * 0.16} y1={y + ld * 0.60} x2={x + lw * 0.84} y2={y + ld * 0.60} stroke="#94A3B8" strokeWidth={thin * 0.65} />
        </g>
      );

    case "tanaman":
    case "pohon": {
      const r = Math.min(lw, ld) * 0.46;
      return (
        <g>
          <circle cx={0} cy={0} r={r} fill="#DCFCE7" fillOpacity="0.9" stroke="#15803D" strokeWidth={thin * 0.9} />
          <circle cx={0} cy={0} r={r * 0.48} fill="#86EFAC" stroke="#15803D" strokeWidth={thin * 0.6} />
        </g>
      );
    }

    case "kursi":
      return (
        <g>
          <rect x={x} y={y} width={lw} height={ld} rx={0.05 * s} fill="#FFFFFF" fillOpacity="0.9" stroke={stroke} strokeWidth={thin} />
          <rect x={x} y={y} width={lw} height={ld * 0.25} fill="#E2E8F0" stroke={stroke} strokeWidth={thin * 0.7} />
        </g>
      );

    default:
      return (
        <rect x={x} y={y} width={lw} height={ld} rx={0.04 * s} fill="#FFFFFF" fillOpacity="0.85" stroke={stroke} strokeWidth={thin} />
      );
  }
}

/**
 * Layer simbol gambar kerja arsitektural SVG yang reusable untuk `FloorPlanView` dan `LayoutEditor`:
 * - Ketebalan dinding luar (garis ganda) vs sekat dalam
 * - Busur pintu ayun (`pintu`), daun geser (`pintu_geser`), jendela garis ganda (`jendela`), `bouvenlight`
 * - Simbol furnitur skala (`FurnitureItem`)
 * - Penunjuk sisi jalan (`JALAN`)
 */
export function PlanSymbolsLayer({
  rooms,
  footprint,
  openings = [],
  furniture = [],
  level,
  roadBearing = 0,
  showSymbols = true,
  showFurniture = true,
  unitPerMeter = 1,
  offsetX = 0,
  offsetY = 0,
  mep,
  gardens = [],
  layers,
  showArchitectureGeometry = true,
}: PlanSymbolsProps) {
  const s = unitPerMeter;
  const tx = (x: number) => (x - offsetX) * s;
  const ty = (y: number) => (y - offsetY) * s;

  const levelRooms = rooms.filter((r) => (r.level ?? 0) === level);
  const roomMap = new Map(levelRooms.map((r) => [r.id, r]));
  const levelOpenings = openings.filter((op) => (op.level ?? 0) === level && op.wallSegment);
  const levelFurniture = furniture.filter((f) => (f.level ?? 0) === level);
  const fpBox = boundingBox(footprint.length ? footprint : [{ x: 0, y: 0 }, { x: 8, y: 8 }]);
  const visible = (layer: PlanLayer) => layers?.[layer] ?? true;
  const mepLighting = mep?.lighting.filter((p) => p.level === level) ?? [];
  const mepSwitches = mep?.switches.filter((p) => p.level === level) ?? [];
  const mepOutlets = mep?.outlets.filter((p) => p.level === level) ?? [];
  const mepPanels = mep?.panels.filter((p) => p.level === level) ?? [];
  const mepPipes = mep?.plumbing.pipes.filter((p) => p.level === level) ?? [];
  const levelGardens = gardens.filter((g) => g.level === level);

  return (
    <g data-layer="plan-symbols" style={{ pointerEvents: "none" }}>
      {/* 1. Furnitur di bawah dinding & busur pintu */}
      {visible("architecture") && showFurniture &&
        levelFurniture.map((item) => {
          const cx = tx(item.x + item.w / 2);
          const cy = ty(item.y + item.d / 2);
          const lw = (item.rotation % 180 === 0 ? item.w : item.d) * s;
          const ld = (item.rotation % 180 === 0 ? item.d : item.w) * s;
          return (
            <g key={item.id} transform={`translate(${cx.toFixed(2)},${cy.toFixed(2)}) rotate(${item.rotation})`}>
              {renderFurnitureShape(item, lw, ld, s)}
            </g>
          );
        })}

      {/* 2. Dinding arsitektural + simbol bukaan pintu/jendela + arah jalan */}
      {visible("architecture") && showSymbols && (
        <>
          {showArchitectureGeometry && <>
            {/* Sekat dinding dalam */}
            {levelRooms.map((room) => (
              <polygon
                key={`wall-${room.id}`}
                points={room.polygon.map((p) => `${tx(p.x).toFixed(2)},${ty(p.y).toFixed(2)}`).join(" ")}
                fill="none"
                stroke="#334155"
                strokeWidth={Math.max(0.065 * s, 1.0)}
                strokeLinejoin="round"
              />
            ))}

            {/* Dinding luar tebal (garis ganda) */}
            {footprint.length >= 3 && (
            <>
              <polygon
                points={footprint.map((p) => `${tx(p.x).toFixed(2)},${ty(p.y).toFixed(2)}`).join(" ")}
                fill="none"
                stroke="#0F172A"
                strokeWidth={Math.max(0.14 * s, 2.4)}
                strokeLinejoin="round"
              />
              <polygon
                points={footprint.map((p) => `${tx(p.x).toFixed(2)},${ty(p.y).toFixed(2)}`).join(" ")}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth={Math.max(0.055 * s, 0.9)}
                strokeLinejoin="round"
              />
            </>
            )}
          </>}

          {/* Penunjuk arah jalan pada sisi depan y = fpBox.y (level 0) */}
          {level === 0 && (
            <g>
              <line
                x1={tx(fpBox.x)}
                y1={ty(fpBox.y - 0.18)}
                x2={tx(fpBox.x + fpBox.w)}
                y2={ty(fpBox.y - 0.18)}
                stroke="#94A3B8"
                strokeWidth={Math.max(0.025 * s, 0.7)}
                strokeDasharray={`${0.18 * s} ${0.12 * s}`}
              />
              <text
                x={tx(fpBox.x + fpBox.w / 2)}
                y={ty(fpBox.y - 0.34)}
                textAnchor="middle"
                fontSize={Math.max(0.22 * s, 7)}
                fontWeight="700"
                fill="#64748B"
              >
                JALAN ({((roadBearing % 360) + 360) % 360}°)
              </text>
            </g>
          )}

          {/* Bukaan pintu, pintu geser, jendela, & bouvenlight */}
          {levelOpenings.map((op) => {
            if (!op.wallSegment) return null;
            const { x1, y1, x2, y2 } = op.wallSegment;
            const ax = tx(x1);
            const ay = ty(y1);
            const bx = tx(x2);
            const by = ty(y2);
            const len = Math.hypot(bx - ax, by - ay);
            if (len < 1e-3) return null;
            const ux = (bx - ax) / len;
            const uy = (by - ay) / len;
            // Normal masuk ke ruang pertama
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const n1 = { x: -uy, y: ux };
            const n2 = { x: uy, y: -ux };
            const primaryRoomId = op.roomIds?.[0] ?? op.roomId ?? "";
            const r0 = roomMap.get(primaryRoomId);
            const inward =
              r0 && pointInPolygon({ x: mx + n1.x * 0.25, y: my + n1.y * 0.25 }, r0.polygon)
                ? n1
                : r0 && pointInPolygon({ x: mx + n2.x * 0.25, y: my + n2.y * 0.25 }, r0.polygon)
                  ? n2
                  : n1;
            const nx = op.swing === "out" ? -inward.x : inward.x;
            const ny = op.swing === "out" ? -inward.y : inward.y;

            if (op.type === "jendela" || op.type === "bouvenlight") {
              const off = (op.type === "bouvenlight" ? 0.045 : 0.055) * s;
              const col = op.type === "bouvenlight" ? "#0284C7" : "#1D4ED8";
              return (
                <g key={op.id}>
                  <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#FFFFFF" strokeWidth={Math.max(0.15 * s, 2.5)} strokeLinecap="butt" />
                  <line
                    x1={ax + nx * off}
                    y1={ay + ny * off}
                    x2={bx + nx * off}
                    y2={by + ny * off}
                    stroke={col}
                    strokeWidth={Math.max(0.025 * s, 0.8)}
                  />
                  <line
                    x1={ax - nx * off}
                    y1={ay - ny * off}
                    x2={bx - nx * off}
                    y2={by - ny * off}
                    stroke={col}
                    strokeWidth={Math.max(0.025 * s, 0.8)}
                  />
                  <line
                    x1={ax}
                    y1={ay}
                    x2={bx}
                    y2={by}
                    stroke={col}
                    strokeWidth={Math.max(0.02 * s, 0.7)}
                    strokeDasharray={op.type === "bouvenlight" ? `${0.08 * s} ${0.06 * s}` : undefined}
                  />
                </g>
              );
            }

            if (op.type === "pintu_geser") {
              const off = 0.032 * s;
              const midX = (ax + bx) / 2;
              const midY = (ay + by) / 2;
              return (
                <g key={op.id}>
                  <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#FFFFFF" strokeWidth={Math.max(0.16 * s, 2.8)} strokeLinecap="butt" />
                  <line
                    x1={ax + nx * off}
                    y1={ay + ny * off}
                    x2={midX + ux * len * 0.1 + nx * off}
                    y2={midY + uy * len * 0.1 + ny * off}
                    stroke="#0F766E"
                    strokeWidth={Math.max(0.04 * s, 1.2)}
                  />
                  <line
                    x1={midX - ux * len * 0.1 - nx * off}
                    y1={midY - uy * len * 0.1 - ny * off}
                    x2={bx - nx * off}
                    y2={by - ny * off}
                    stroke="#0F766E"
                    strokeWidth={Math.max(0.04 * s, 1.2)}
                  />
                </g>
              );
            }

            // Pintu ayun standar (selaras 100% dengan computeDoorSwingGeometry)
            const geom = computeDoorSwingGeometry(op, levelRooms);
            const hX = geom ? tx(geom.hinge.x) : ax;
            const hY = geom ? ty(geom.hinge.y) : ay;
            const lX = geom ? tx(geom.latchEnd.x) : bx;
            const lY = geom ? ty(geom.latchEnd.y) : by;
            const tipX = geom ? tx(geom.leafTip.x) : ax + nx * len;
            const tipY = geom ? ty(geom.leafTip.y) : ay + ny * len;
            const cross = ux * ny - uy * nx;
            const sweepFlag = geom ? geom.arcSweepFlag : cross > 0 ? 1 : 0;
            const rLen = Math.hypot(lX - hX, lY - hY) || len;
            return (
              <g key={op.id}>
                <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#FFFFFF" strokeWidth={Math.max(0.16 * s, 2.8)} strokeLinecap="butt" />
                <path
                  d={`M ${hX} ${hY} L ${lX} ${lY} A ${rLen} ${rLen} 0 0 ${sweepFlag} ${tipX} ${tipY} Z`}
                  fill="#0F766E"
                  fillOpacity="0.08"
                  stroke="none"
                />
                <path
                  d={`M ${lX} ${lY} A ${rLen} ${rLen} 0 0 ${sweepFlag} ${tipX} ${tipY}`}
                  fill="none"
                  stroke="#0F766E"
                  strokeWidth={Math.max(0.022 * s, 0.75)}
                  strokeDasharray={`${0.08 * s} ${0.05 * s}`}
                />
                <line
                  x1={hX}
                  y1={hY}
                  x2={tipX}
                  y2={tipY}
                  stroke="#0F766E"
                  strokeWidth={Math.max(0.042 * s, 1.3)}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </>
      )}

      {visible("garden") && levelGardens.map((garden) => (
        <g key={`garden-${garden.id}`} data-layer="garden-airflow">
          <polygon points={garden.polygon.map((p) => `${tx(p.x)},${ty(p.y)}`).join(" ")} fill="#DCFCE7" fillOpacity=".55" stroke="#16A34A" strokeWidth={Math.max(0.03 * s, 0.8)} strokeDasharray={`${0.18 * s} ${0.12 * s}`} />
          <path d={`M${tx(garden.polygon[0]?.x ?? 0)} ${ty(garden.polygon[0]?.y ?? 0)} q${0.25 * s} ${-0.25 * s} ${0.5 * s} 0`} fill="none" stroke="#0EA5E9" strokeWidth={Math.max(0.025 * s, 0.7)} markerEnd="url(#mep-air-arrow)" />
          <text x={tx(garden.polygon[0]?.x ?? 0)} y={ty(garden.polygon[0]?.y ?? 0) - 0.12 * s} fontSize={Math.max(0.16 * s, 6)} fill="#166534">{garden.label}</text>
        </g>
      ))}
      {visible("lighting") && mepLighting.map((light) => (
        <g key={light.id} data-layer="mep-light" aria-label={`Lampu ${light.lumen} lumen`}>
          <circle cx={tx(light.x)} cy={ty(light.y)} r={Math.max(0.12 * s, 3)} fill="#FEF3C7" stroke="#D97706" strokeWidth={Math.max(0.03 * s, 0.8)} />
          <path d={`M${tx(light.x) - 0.08 * s} ${ty(light.y)}h${0.16 * s}M${tx(light.x)} ${ty(light.y) - 0.08 * s}v${0.16 * s}`} stroke="#92400E" strokeWidth={Math.max(0.025 * s, 0.7)} />
        </g>
      ))}
      {visible("lighting") && mepSwitches.map((sw) => (
        <g key={sw.id} data-layer="mep-switch" aria-label={`Saklar ${sw.type}`}>
          <rect x={tx(sw.x) - 0.09 * s} y={ty(sw.y) - 0.09 * s} width={0.18 * s} height={0.18 * s} fill="#DBEAFE" stroke="#2563EB" strokeWidth={Math.max(0.025 * s, 0.7)} />
          {sw.controls.map((id) => { const light = mepLighting.find((l) => l.id === id); return light ? <line key={id} x1={tx(sw.x)} y1={ty(sw.y)} x2={tx(light.x)} y2={ty(light.y)} stroke="#60A5FA" strokeWidth={Math.max(0.018 * s, 0.5)} strokeDasharray={`${0.12 * s} ${0.1 * s}`} /> : null; })}
        </g>
      ))}
      {visible("power") && [...mepOutlets.map((outlet) => <g key={outlet.id} data-layer="mep-outlet" aria-label={`Stopkontak ${outlet.type}`}><circle cx={tx(outlet.x)} cy={ty(outlet.y)} r={Math.max(0.1 * s, 2.5)} fill="#FCE7F3" stroke="#DB2777" strokeWidth={Math.max(0.025 * s, 0.7)} /><path d={`M${tx(outlet.x) - 0.05 * s} ${ty(outlet.y)}h${0.1 * s}`} stroke="#9D174D" /></g>), ...mepPanels.map((panel) => <g key={panel.id} data-layer="mep-panel" aria-label="Panel MCB"><rect x={tx(panel.x) - 0.18 * s} y={ty(panel.y) - 0.22 * s} width={0.36 * s} height={0.44 * s} rx={0.04 * s} fill="#EDE9FE" stroke="#7C3AED" strokeWidth={Math.max(0.03 * s, 0.8)} /><text x={tx(panel.x)} y={ty(panel.y) + 0.04 * s} textAnchor="middle" fontSize={Math.max(0.13 * s, 5)} fill="#5B21B6">MCB</text></g>)]}
      {visible("plumbing") && mepPipes.map((pipe) => <polyline key={pipe.id} data-layer="mep-pipe" points={pipe.points.map((p) => `${tx(p.x)},${ty(p.y)}`).join(" ")} fill="none" stroke={pipe.network === "blackwater" ? "#7C3AED" : pipe.network === "rainwater" ? "#0284C7" : "#0F766E"} strokeWidth={Math.max(0.035 * s, 1)} strokeDasharray={`${0.16 * s} ${0.1 * s}`} aria-label={`Pipa ${pipe.network}`} />)}
      {visible("structure") && footprint.length >= 3 && footprint.map((p, idx) => <g key={`column-${idx}`} data-layer="structure-column" aria-label="Kolom struktur"><rect x={tx(p.x) - 0.09 * s} y={ty(p.y) - 0.09 * s} width={0.18 * s} height={0.18 * s} fill="#CBD5E1" stroke="#475569" strokeWidth={Math.max(0.025 * s, 0.7)} /></g>)}
    </g>
  );
}
