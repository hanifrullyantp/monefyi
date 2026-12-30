import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isSinglefile = process.env.VITE_SINGLEFILE === '1';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    ...(isSinglefile ? [viteSingleFile()] : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    proxy: {
      "/api": { target: "http://localhost:8787", changeOrigin: true },
    },
  },
  build: {
    // Code-splitting bundel utama (Gelombang 4): vite-plugin-singlefile butuh
    // satu chunk, jadi manualChunks hanya aktif saat build normal (non-singlefile).
    rollupOptions: isSinglefile
      ? {}
      : {
          output: {
            manualChunks: {
              "vendor-three": ["three"],
              "vendor-react": ["react", "react-dom"],
            },
          },
        },
  },
});
