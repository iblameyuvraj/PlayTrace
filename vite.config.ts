import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import pkg from "./package.json";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./",
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./app"),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
