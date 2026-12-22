export type FallbackEvm = {
  totalBudget: number;
  pv: number;
  ev: number;
  ac: number;
  spi: number;
  cpi: number;
  eac: number;
  etc: number;
};

export function computeFallbackEvm(input: {
  totalRAP: number;
  actualProgress: number;
  planProgress: number;
  realisasi: number;
}): FallbackEvm | null {
  const bac = Number(input.totalRAP);
  if (!Number.isFinite(bac) || bac <= 0) return null;
  const actual = Number.isFinite(input.actualProgress) ? input.actualProgress : 0;
  const plan = Number.isFinite(input.planProgress) ? input.planProgress : 0;
  const ac = Number.isFinite(input.realisasi) ? input.realisasi : 0;
  const ev = (actual / 100) * bac;
  const pv = (plan / 100) * bac;
  const spi = pv > 0 ? ev / pv : 0;
  const cpi = ac > 0 ? ev / ac : 0;
  const eac = cpi > 0 ? bac / cpi : bac;
  const etc = eac - ac;
  return {
    totalBudget: bac,
    pv,
    ev,
    ac,
    spi,
    cpi,
    eac,
    etc,
  };
}
