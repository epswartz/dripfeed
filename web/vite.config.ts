/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const sharedDir = fileURLToPath(new URL("../shared", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@shared": sharedDir },
  },
  server: {
    fs: { allow: [".", sharedDir] },
    // Used when VITE_API=http in dev: forward /api to the local backend.
    proxy: {
      "/api": {
        target: process.env.DRIPFEED_API_ORIGIN ?? "http://localhost:8787",
        changeOrigin: false,
      },
    },
  },
  build: {
    sourcemap: true,
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
