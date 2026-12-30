import type { DesignDomain } from '../store';
import type { Item } from '../types';

export type ProductionDomain = 'kitchen' | 'interior' | 'house';

export type ProductionDomainState =
  | { domain: 'house'; scene: 'ready' | 'pending' }
  | { domain: 'kitchen' }
  | { domain: 'interior' };

type ProductionGuardItem = Pick<Item, 'type'> & Partial<Pick<Item, 'config'>>;

export interface ProductionGuardInput {
  designDomain: DesignDomain;
  houseScene: unknown;
  items: readonly ProductionGuardItem[];
}

const KITCHEN_TYPES = new Set<Item['type']>([
  'base', 'sink_base', 'cooktop_base', 'drawer_base', 'dishwasher', 'wall', 'tall',
  'corner_base', 'corner_wall', 'fridge', 'electronic', 'hood', 'island', 'bar',
]);
const KITCHEN_KINDS = new Set(['kitchen_set_i', 'kitchen_set_l']);

export const PRODUCTION_GUARD_MESSAGES = {
  housePending: 'Proyek rumah sedang disiapkan. Tunggu denah 3D selesai untuk melanjutkan produksi.',
  kitchenEmpty: 'Belum ada kabinet dapur di proyek ini.',
} as const;

export function hasKitchenCabinets(items: ProductionGuardInput['items']): boolean {
  return items.some(({ type, config }) => KITCHEN_TYPES.has(type) || KITCHEN_KINDS.has(config?.kindLabel ?? ''));
}

export function resolveProductionDomain(input: ProductionGuardInput): ProductionDomainState {
  // Domain rumah sudah ditetapkan sebelum wizard selesai mengisi denah.
  if (input.designDomain === 'architecture') {
    return { domain: 'house', scene: input.houseScene ? 'ready' : 'pending' };
  }

  return hasKitchenCabinets(input.items) ? { domain: 'kitchen' } : { domain: 'interior' };
}

export function isHouseDomain(state: ProductionDomainState): state is Extract<ProductionDomainState, { domain: 'house' }> {
  return state.domain === 'house';
}

export function isKitchenDomain(state: ProductionDomainState): state is Extract<ProductionDomainState, { domain: 'kitchen' }> {
  return state.domain === 'kitchen';
}

export function isInteriorDomain(state: ProductionDomainState): state is Extract<ProductionDomainState, { domain: 'interior' }> {
  return state.domain === 'interior';
}
