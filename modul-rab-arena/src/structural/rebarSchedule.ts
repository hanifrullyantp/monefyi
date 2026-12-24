import type { RebarLine, RebarMember, RebarSchedule, StructuralElementType } from "./types";

const KG_PER_M = 0.006165;
const round = (value: number) => Math.round(value * 100) / 100;

export function steelWeightKg(diameterMm: number, lengthM: number): number {
  return KG_PER_M * diameterMm * diameterMm * lengthM;
}

function lineNotation(role: RebarLine["role"], diameterMm: number, spacingMm?: number): string {
  if (role === "pokok") return `4D${diameterMm}`;
  return `Ø${diameterMm}-${spacingMm ?? 150}`;
}

export function makeRebarLine(
  role: RebarLine["role"],
  diameterMm: number,
  quantity: number,
  lengthM: number,
  spacingMm?: number,
): RebarLine {
  const count = Math.max(0, Math.ceil(quantity));
  const length = round(Math.max(0, lengthM));
  return {
    role,
    diameterMm,
    quantity: count,
    lengthM: length,
    kgPerM: round(KG_PER_M * diameterMm * diameterMm),
    weightKg: round(steelWeightKg(diameterMm, count * length)),
    spacingMm,
    notation: lineNotation(role, diameterMm, spacingMm),
  };
}

export function stirrupLine(
  widthM: number,
  heightM: number,
  zoneLengthM: number,
  spacingMm: number,
  role: "sengkang_tumpuan" | "sengkang_lapangan" = "sengkang_tumpuan",
  diameterMm = 8,
  coverM = 0.025,
): RebarLine {
  const quantity = Math.floor(Math.max(0, zoneLengthM) / (spacingMm / 1000)) + 1;
  const hookM = Math.max(0.075, 6 * diameterMm / 1000);
  const perimeterM = 2 * (widthM + heightM) - 8 * coverM + 2 * hookM;
  return makeRebarLine(role, diameterMm, quantity, perimeterM, spacingMm);
}

function aggregateLines(members: RebarMember[]): RebarLine[] {
  const groups = new Map<string, RebarLine>();
  for (const member of members) {
    for (const line of member.lines) {
      const key = `${line.role}|${line.diameterMm}|${line.spacingMm ?? 0}`;
      const previous = groups.get(key);
      if (!previous) {
        groups.set(key, { ...line });
        continue;
      }
      const quantity = previous.quantity + line.quantity;
      const totalLength = previous.quantity * previous.lengthM + line.quantity * line.lengthM;
      groups.set(key, {
        ...previous,
        quantity,
        lengthM: round(totalLength / Math.max(1, quantity)),
        weightKg: round(previous.weightKg + line.weightKg),
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.role.localeCompare(b.role) || a.diameterMm - b.diameterMm || (a.spacingMm ?? 0) - (b.spacingMm ?? 0));
}

export function makeRebarSchedule(
  elementType: StructuralElementType,
  elementIds: string[],
  coverMm: number,
  members: RebarMember[],
): RebarSchedule {
  const lines = aggregateLines(members);
  const totalLengthByDiameter = new Map<number, number>();
  for (const member of members) {
    for (const line of member.lines) {
      totalLengthByDiameter.set(line.diameterMm, (totalLengthByDiameter.get(line.diameterMm) ?? 0) + line.quantity * line.lengthM);
    }
  }
  const twelveMeterBars = [...totalLengthByDiameter.values()].reduce((sum, length) => sum + Math.ceil(length / 12), 0);
  return {
    id: `rebar-${elementType}`,
    elementType,
    elementIds: [...elementIds].sort(),
    coverMm,
    lines,
    totalWeightKg: round(members.reduce((sum, member) => sum + member.totalWeightKg, 0)),
    twelveMeterBars,
    notation: lines.map((line) => line.notation).join("; "),
    members,
  };
}
