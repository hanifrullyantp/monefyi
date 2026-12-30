import type { NextConfig } from "next";
import { resolve } from "node:path";
import { ESTIMATOR_ORIGIN, PLANNER_ORIGIN, legacyHostRedirects } from "./src/lib/config/publicHosts";

function resolveOrigin(
  envKey: string,
  fallback: string,
): string {
  const raw = process.env[envKey]?.trim() || fallback;
  const normalized = raw.replace(/\/$/, "");
  if (!normalized || normalized.includes("SENSITIVE")) return fallback;
  return normalized.startsWith("http") ? normalized : `https://${normalized}`;
}

/** SPA backend (Vercel project monefyi-planner) — proxied as /app on public domain */
const plannerAppOrigin = resolveOrigin(
  "PLANNER_APP_ORIGIN",
  "https://monefyi-planner.vercel.app",
);

/** Landing v1 backend — proxied as /lp2 (skipped when ESTIMATOR_STANDALONE=true) */
const plannerLandingOrigin = resolveOrigin(
  "PLANNER_LANDING_ORIGIN",
  "https://planner-landing-henna.vercel.app",
);

const isEstimatorStandalone = process.env.ESTIMATOR_STANDALONE === "true";
const monorepoRoot = resolve(__dirname, "../..");

const publicPlannerUrl =
  process.env.NEXT_PUBLIC_PLANNER_APP_URL?.trim()?.replace(/\/$/, "") ||
  (isEstimatorStandalone ? ESTIMATOR_ORIGIN : PLANNER_ORIGIN);

const landingBasePath = (process.env.PLANNER_LANDING_BASE_PATH || "/lp2").replace(/\/$/, "") || "/lp2";

const allowedDevOrigins = (process.env.NEXT_ALLOWED_DEV_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  ...(allowedDevOrigins.length > 0 ? { allowedDevOrigins } : {}),
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  // Vercel can default to apps/landing and exclude the shared packages from tracing.
  outputFileTracingRoot: monorepoRoot,
  turbopack: { root: monorepoRoot },
  env: {
    NEXT_PUBLIC_PLANNER_APP_URL: publicPlannerUrl,
    NEXT_PUBLIC_ESTIMATOR_STANDALONE: isEstimatorStandalone ? 'true' : 'false',
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(self)" },
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://froyek.com https://*.froyek.com https://monefyi.com https://*.monefyi.com https://*.vercel.app http://localhost:* http://127.0.0.1:*",
          },
        ],
      },
      {
        source: "/froyek-home.html",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/vendor/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/images/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/fonts/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/brand/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/admin-sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript" },
        ],
      },
      {
        source: "/admin-manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Content-Type", value: "application/manifest+json" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      ...legacyHostRedirects().map((rule) => ({
        source: rule.source,
        has: [{ type: "host" as const, value: rule.host }],
        destination: rule.destination,
        permanent: rule.permanent,
      })),
      {
        source: "/admin",
        has: [{ type: "host" as const, value: "estimator.froyek.com" }],
        destination: "https://froyek.com/admin",
        permanent: false,
      },
      {
        source: "/admin/:path*",
        has: [{ type: "host" as const, value: "estimator.froyek.com" }],
        destination: "https://froyek.com/admin/:path*",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const lp = landingBasePath;
    const moleculabRewrites = [
      { source: "/moleculab", destination: "/moleculab/index.html" },
      {
        source: "/moleculab/:path((?!.*\\.[a-zA-Z0-9]+$).+)",
        destination: "/moleculab/:path/index.html",
      },
    ];
    const bonusMiniRewrites = [
      {
        source: "/bonus/mini/:path((?!.*\\.[a-zA-Z0-9]+$).*)",
        destination: "/bonus/mini/:path/index.html",
      },
    ];
    const spaRewrites = [
      { source: "/assets/:path*", destination: `${plannerAppOrigin}/assets/:path*` },
      { source: "/icons/:path*", destination: `${plannerAppOrigin}/icons/:path*` },
      {
        source: "/manifest.webmanifest",
        destination: isEstimatorStandalone
          ? `${plannerAppOrigin}/manifest-estimator.webmanifest`
          : `${plannerAppOrigin}/manifest.webmanifest`,
      },
      {
        source: "/manifest-estimator.webmanifest",
        destination: `${plannerAppOrigin}/manifest-estimator.webmanifest`,
      },
      { source: "/sw.js", destination: `${plannerAppOrigin}/sw.js` },
      { source: "/demo-embed", destination: `${plannerAppOrigin}/demo-embed` },
      { source: "/app", destination: `${plannerAppOrigin}/app` },
      { source: "/app/:path*", destination: `${plannerAppOrigin}/app/:path*` },
      { source: "/login", destination: `${plannerAppOrigin}/login` },
      { source: "/reset-password", destination: `${plannerAppOrigin}/reset-password` },
      { source: "/signup", destination: `${plannerAppOrigin}/signup` },
      { source: "/signup/:path*", destination: `${plannerAppOrigin}/signup/:path*` },
      { source: "/verify-email", destination: `${plannerAppOrigin}/verify-email` },
      { source: "/join", destination: `${plannerAppOrigin}/join` },
      { source: "/join-by-code", destination: `${plannerAppOrigin}/join-by-code` },
      { source: "/find-company", destination: `${plannerAppOrigin}/find-company` },
      { source: "/onboarding/:path*", destination: `${plannerAppOrigin}/onboarding/:path*` },
      { source: "/privacy", destination: `${plannerAppOrigin}/privacy` },
      { source: "/terms", destination: `${plannerAppOrigin}/terms` },
      { source: "/contact", destination: `${plannerAppOrigin}/contact` },
    ];
    const froyekHomeRewrites = isEstimatorStandalone
      ? []
      : [
          {
            source: "/",
            missing: [
              { type: "host" as const, value: "estimator\\..*" },
              { type: "query" as const, key: "login", value: "1" },
            ],
            destination: "/froyek-home.html",
          },
        ];
    if (isEstimatorStandalone) {
      return {
        beforeFiles: bonusMiniRewrites,
        afterFiles: spaRewrites,
        fallback: [],
      };
    }
    return {
      beforeFiles: [...froyekHomeRewrites, ...bonusMiniRewrites, ...moleculabRewrites],
      afterFiles: [
        { source: lp, destination: `${plannerLandingOrigin}${lp}` },
        { source: `${lp}/:path*`, destination: `${plannerLandingOrigin}${lp}/:path*` },
        ...spaRewrites,
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
