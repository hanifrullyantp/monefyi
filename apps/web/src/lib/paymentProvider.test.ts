import { describe, expect, it, vi } from 'vitest';
import { resolvePaymentProvider } from './paymentProvider';

describe('paymentProvider - resolvePaymentProvider', () => {
  it('defaults to midtrans', () => {
    vi.stubEnv('VITE_PLANNER_PAYMENT_PROVIDER', '');
    expect(resolvePaymentProvider()).toBe('midtrans');
    vi.unstubAllEnvs();
  });

  it('reads mayar or lynk from env', () => {
    vi.stubEnv('VITE_PLANNER_PAYMENT_PROVIDER', 'mayar');
    expect(resolvePaymentProvider()).toBe('mayar');
    vi.stubEnv('VITE_PLANNER_PAYMENT_PROVIDER', 'lynk');
    expect(resolvePaymentProvider()).toBe('lynk');
    vi.unstubAllEnvs();
  });

  it('honors explicit override', () => {
    vi.stubEnv('VITE_PLANNER_PAYMENT_PROVIDER', 'lynk');
    expect(resolvePaymentProvider('midtrans')).toBe('midtrans');
    expect(resolvePaymentProvider('mayar')).toBe('mayar');
    vi.unstubAllEnvs();
  });
});
