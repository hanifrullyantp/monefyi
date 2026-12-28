import type { ConcreteExistingConfig, ConcretePostSide, Item } from '../types';

export const DEFAULT_CONCRETE_EXISTING: ConcreteExistingConfig = { slabMm: 175, postMm: 100, postSides: ['left', 'right'] };

export function concreteConfig(item: Item): ConcreteExistingConfig {
  const value = item.config.concrete_existing;
  return {
    slabMm: value?.slabMm ?? DEFAULT_CONCRETE_EXISTING.slabMm,
    postMm: value?.postMm ?? DEFAULT_CONCRETE_EXISTING.postMm,
    postSides: value?.postSides ?? DEFAULT_CONCRETE_EXISTING.postSides,
    cast: value?.cast,
  };
}

export function concreteOpening(item: Item) {
  const { w, h, d } = item.dims;
  const concrete = concreteConfig(item);
  const postSides = [...new Set(concrete.postSides)];
  const post = Math.min(concrete.postMm, Math.max(0, w - 80) / Math.max(1, postSides.length));
  const offsetX = ((postSides.includes('left') ? post : 0) - (postSides.includes('right') ? post : 0)) / 2;
  const slabMm = Math.max(0, Math.min(h, concrete.slabMm));
  return { ...concrete, slabMm, postSides, post, offsetX, width: Math.max(0, w - postSides.length * post), height: h - slabMm, depth: d - 36 };
}

export const CONCRETE_CORNER_DEPTH = 600;

/** Kedalaman efektif corner base agar kaki 600 mm tetap memiliki muka pintu. */
export function cornerBaseDepth(legA: number, legB: number): number {
  return Math.min(CONCRETE_CORNER_DEPTH, Math.max(300, Math.min(legA, legB) - 120));
}

/** Bukaan pada kedua muka L, diukur dari siku bagian dalam menuju ujung. */
export function concreteCornerOpenings(item: Item) {
  const { w, d } = item.dims;
  const opening = concreteOpening(item);
  const cornerDepth = cornerBaseDepth(w, d);
  const leg = (length: number, side: ConcretePostSide) => {
    const span = Math.max(0, length - cornerDepth);
    const post = opening.postSides.includes(side) ? Math.min(opening.post, Math.max(0, span - 80)) : 0;
    return { side, end: length - post, width: span - post, post };
  };
  return { ...opening, a: leg(w, 'right'), b: leg(d, 'left') };
}

export function concretePostX(item: Item, side: ConcretePostSide, post: number): number {
  return side === 'left' ? -item.dims.w / 2 + post / 2 : item.dims.w / 2 - post / 2;
}

export const upperNicheHeight = 360;
