"use client";

import { forwardRef, memo, Suspense, lazy, useEffect, useRef } from "react";
import { AuthHydrator } from "@/components/landing/AuthHydrator";
import { BrandHead } from "@/components/brand/BrandHead";
import { useLandingAdmin } from "@/lib/hooks/useLandingAdmin";
import { useLandingCta } from "@/lib/hooks/useLandingCta";
import { useAuthStore } from "@/lib/store/authStore";
import { useUIStore } from "@/lib/store/uiStore";
import { trackFroyek } from "@/lib/froyek/track";
import { FROYEK_LANDING_DEV_HTML } from "./froyekLandingDevHtml";
import {
  initFroyekLandingDev,
  type FroyekDevLead,
  type FroyekLandingDevController,
} from "./initFroyekLandingDev";
import "./froyek-landing-dev.css";

const LoginModal = lazy(() =>
  import("@/components/landing/LoginModal").then((m) => ({ default: m.LoginModal })),
);

const STATIC_FROYEK_HTML = { __html: FROYEK_LANDING_DEV_HTML };

const StaticFroyekMarkup = memo(
  forwardRef<HTMLDivElement>(function StaticFroyekMarkup(_props, ref) {
    return (
      <div
        ref={ref}
        className="froyek-lp-root"
        data-froyek-lp="dev"
        suppressHydrationWarning
        dangerouslySetInnerHTML={STATIC_FROYEK_HTML}
      />
    );
  }),
);

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

export function FroyekLandingDev() {
  const rootRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<FroyekLandingDevController | null>(null);
  const { isAdmin } = useLandingAdmin();
  const { openLogin } = useLandingCta();
  const isLoginModalOpen = useUIStore((state) => state.isLoginModalOpen);
  const user = useAuthStore((state) => state.user);
  const isLoggedIn = Boolean(user);

  const isAdminRef = useRef(isAdmin);
  const isLoggedInRef = useRef(isLoggedIn);
  const openLoginRef = useRef(openLogin);
  isAdminRef.current = isAdmin;
  isLoggedInRef.current = isLoggedIn;
  openLoginRef.current = openLogin;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next") || "";
    if (params.get("login") === "1" && next.startsWith("/admin")) {
      window.location.replace(`/admin/login?next=${encodeURIComponent(next)}`);
    }
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const controller = initFroyekLandingDev(root, {
      getIsAdmin: () => isAdminRef.current,
      getIsLoggedIn: () => isLoggedInRef.current,
      onOpenLogin: () => openLoginRef.current(),
      onLeadSubmit: async (lead: FroyekDevLead) => {
        trackFroyek("cta_click", {
          section: "checkout_wizard",
          plan: lead.plan,
          period: lead.period,
        });

        try {
          window.fbq?.("track", "Lead", {
            content_name: `Froyek ${lead.plan} (${lead.period})`,
            value: lead.total,
            currency: "IDR",
          });
        } catch {
          // ignore pixel error
        }

        const sessionId =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? `froyek-lp-${crypto.randomUUID()}`
            : `froyek-lp-${Date.now()}`;

        const res = await fetch("/api/crm/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            name: `${lead.name} (${lead.business} · ${lead.type})`,
            phone: lead.whatsapp,
            planTier: lead.plan === "Standard" ? "standard" : "pro",
            amount: lead.total,
            checkoutStep: 3,
            status: "new",
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
      },
    });

    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.syncAuthState();
  }, [isAdmin, isLoggedIn]);

  return (
    <>
      <BrandHead pageTitle="Froyek — Fokus Jualan. Sisanya, Froyek." />
      <AuthHydrator />
      <StaticFroyekMarkup ref={rootRef} />
      {isLoginModalOpen && (
        <Suspense fallback={null}>
          <LoginModal />
        </Suspense>
      )}
    </>
  );
}
