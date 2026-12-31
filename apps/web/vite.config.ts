import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { publicBuildGuard } from "./buildGuard";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveSupabaseFromProcess(env: Record<string, string>) {
  const url =
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    env.SUPABASE_URL ||
    "";
  const anonKey =
    env.VITE_SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    "";
  return { url, anonKey };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const { url, anonKey } = resolveSupabaseFromProcess(env);

  return {
    root: __dirname,
    plugins: [react(), tailwindcss(), publicBuildGuard(env.VITE_DEV_DEMO_AUTH)],
    // Vercel Supabase integration exposes NEXT_PUBLIC_*; map all safe client vars into VITE_* at build.
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    define: {
      ...(url ? { "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(url) } : {}),
      ...(anonKey
        ? { "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(anonKey) }
        : {}),
      ...(url ? { "import.meta.env.SUPABASE_URL": JSON.stringify(url) } : {}),
      ...(anonKey
        ? { "import.meta.env.SUPABASE_ANON_KEY": JSON.stringify(anonKey) }
        : {}),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
        "@domain": path.resolve(__dirname, "vendor/packages/domain/src"),
        "@agent-core": path.resolve(__dirname, "vendor/agent-core/src"),
        "@rab-module": path.resolve(__dirname, "../../modul-rab-arena/src"),
        "@rab-repo-ahsp": path.resolve(__dirname, "../../data/katalog/se-47-2026/katalog.json"),
        "@rab-repo-harga": path.resolve(__dirname, "../../data/harga/2026-Q4/referensi-draft.json"),
        "@froyek-readiness": path.resolve(__dirname, "../../data/readiness/froyek-readiness.json"),
        "@froyek-docs-bundle": path.resolve(__dirname, "../../data/readiness/froyek-docs-bundle.generated.json"),
         "@froyek-workspace": path.resolve(__dirname, "../../data/readiness/froyek-workspace.json"),
         "@froyek-feature-tree": path.resolve(__dirname, "../../data/readiness/froyek-feature-tree.json"),
          "@froyek-system-index": path.resolve(__dirname, "../../data/readiness/froyek-system-index.generated.json"),
          "@froyek-kanban-snapshot": path.resolve(__dirname, "../../data/readiness/froyek-kanban-snapshot.json"),
          "@froyek-dev-report": path.resolve(__dirname, "../../data/readiness/dev-admin-report.json"),
        "react": path.resolve(__dirname, "node_modules/react"),
        "react-dom": path.resolve(__dirname, "node_modules/react-dom"),
        "lucide-react": path.resolve(__dirname, "node_modules/lucide-react"),
        "dexie": path.resolve(__dirname, "node_modules/dexie"),
        "three/addons": path.resolve(__dirname, "node_modules/three/examples/jsm"),
        "three": path.resolve(__dirname, "node_modules/three"),
        "zod": path.resolve(__dirname, "node_modules/zod"),
        "clsx": path.resolve(__dirname, "node_modules/clsx"),
        "tailwind-merge": path.resolve(__dirname, "node_modules/tailwind-merge"),
        "@supabase/supabase-js": path.resolve(__dirname, "node_modules/@supabase/supabase-js"),
      },
    },
    test: {
      root: __dirname,
      globals: false,
      environment: 'node',
      include: [path.resolve(__dirname, 'src/**/*.test.{ts,tsx}')],
      exclude: [path.resolve(__dirname, '../../.kilo/**'), '**/node_modules/**'],
    },
  };
});
