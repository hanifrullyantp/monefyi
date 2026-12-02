import { describe, expect, it, vi } from 'vitest';
import {
  buildCheckoutUrl,
  normalizeCheckoutProduct,
  readPaymentReturnStatus,
  redirectToCheckoutAsync,
} from './checkout';
import { ESTIMATOR_PRICE_IDR, ESTIMATOR_UPGRADE_DELTA_IDR, PRO_PRICE_MONTHLY_IDR } from './entitlement';

const { mockInvoke } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: {
    functions: {
      invoke: mockInvoke,
    },
  },
}));

describe('checkout - buildCheckoutUrl & Midtrans default', () => {
  it('normalizes legacy estimator to estimator_standard', () => {
    expect(normalizeCheckoutProduct('estimator')).toBe('estimator_standard');
    expect(normalizeCheckoutProduct('pro')).toBe('planner_pro');
  });

  it('builds Lynk checkout with org and user when base URL configured', () => {
    vi.stubEnv('VITE_LYNK_ESTIMATOR_STANDARD', 'https://lynk.id/store/estimator-standard/checkout');
    const url = buildCheckoutUrl('estimator', {
      orgId: 'org-1',
      userId: 'user-1',
      email: 'a@test.com',
      returnUrl: 'https://planner.test/app/estimator',
    });
    expect(url.startsWith('https://lynk.id/store/estimator-standard/checkout?')).toBe(true);
    expect(url).toContain('org_id=org-1');
    expect(url).toContain('user_id=user-1');
    expect(url).toContain('product=estimator_standard');
    expect(url).toContain(`amount=${ESTIMATOR_PRICE_IDR}`);
    expect(url).toContain(encodeURIComponent('https://planner.test/app/estimator'));
    vi.unstubAllEnvs();
  });

  it('includes credit param for planner pro upgrade', () => {
    vi.stubEnv('VITE_LYNK_PLANNER_PRO', 'https://lynk.id/store/planner-pro/checkout');
    const url = buildCheckoutUrl('pro', {
      orgId: 'org-1',
      userId: 'user-1',
      creditAmount: 99000,
      returnUrl: 'https://planner.test/app',
    });
    expect(url).toContain(`amount=${PRO_PRICE_MONTHLY_IDR}`);
    expect(url).toContain('credit=99000');
    expect(url).toContain('product=planner_pro');
    vi.unstubAllEnvs();
  });

  it('includes upgrade delta for estimator pro upgrade', () => {
    vi.stubEnv('VITE_LYNK_ESTIMATOR_PRO', 'https://lynk.id/store/estimator-pro/checkout');
    const url = buildCheckoutUrl('estimator_pro', {
      orgId: 'org-1',
      userId: 'user-1',
      checkoutAmount: ESTIMATOR_UPGRADE_DELTA_IDR,
      upgradeFrom: 'estimator_standard',
    });
    expect(url).toContain(`amount=${ESTIMATOR_UPGRADE_DELTA_IDR}`);
    expect(url).toContain('upgrade_from=estimator_standard');
    expect(url).toContain('product=estimator_pro');
    vi.unstubAllEnvs();
  });

  it('invokes planner-checkout with provider midtrans by default', async () => {
    vi.stubEnv('VITE_PLANNER_PAYMENT_PROVIDER', '');
    mockInvoke.mockResolvedValueOnce({
      data: {
        ok: true,
        provider: 'midtrans',
        redirectUrl: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/demo-token',
      },
      error: null,
    });

    const originalWindow = globalThis.window;
    const hrefSetter = vi.fn();
    Object.defineProperty(globalThis, 'window', {
      value: { location: { get href() { return ''; }, set href(v: string) { hrefSetter(v); } } },
      configurable: true,
    });

    try {
      await redirectToCheckoutAsync('estimator_pro', {
        orgId: 'org-1',
        userId: 'user-1',
        email: 'user@froyek.com',
        checkoutAmount: 199000,
      });

      expect(mockInvoke).toHaveBeenCalledWith(
        'planner-checkout',
        expect.objectContaining({
          body: expect.objectContaining({
            provider: 'midtrans',
            product: 'estimator_pro',
            orgId: 'org-1',
            userId: 'user-1',
          }),
        }),
      );
      expect(hrefSetter).toHaveBeenCalledWith('https://app.sandbox.midtrans.com/snap/v2/vtweb/demo-token');
    } finally {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
      mockInvoke.mockReset();
      vi.unstubAllEnvs();
    }
  });

  it('recognizes Midtrans transaction_status return query params', () => {
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '?order_id=FYK-123&status_code=200&transaction_status=settlement' } },
      configurable: true,
    });
    expect(readPaymentReturnStatus()).toBe('success');

    Object.defineProperty(globalThis, 'window', {
      value: { location: { search: '?order_id=FYK-123&status_code=202&transaction_status=deny' } },
      configurable: true,
    });
    expect(readPaymentReturnStatus()).toBe('failed');
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
  });
});
