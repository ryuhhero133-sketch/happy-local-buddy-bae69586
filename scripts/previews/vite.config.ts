// Servidor isolado de fixtures: não carrega AuthGate, saves ou Supabase.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const repository = fileURLToPath(new URL("../../", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL("./", import.meta.url)),
  plugins: [react()],
  define: { __APP_RELEASE_ID__: JSON.stringify("preview-current") },
  resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
  server: { host: "127.0.0.1", port: 5176, strictPort: true, fs: { allow: [repository] },
    proxy: { "/__land-test": "http://127.0.0.1:5177" } },
});
