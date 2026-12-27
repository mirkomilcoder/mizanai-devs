import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = process.env.API ?? "http://127.0.0.1:8080";
export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", assetsInlineLimit: 0, cssCodeSplit: true, reportCompressedSize: false },
  server: { proxy: { "/api": api, "/hooks": api } },
});
