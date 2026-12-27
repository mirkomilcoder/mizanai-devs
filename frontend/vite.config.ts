import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = process.env.API ?? "http://127.0.0.1:8080";
export default defineConfig({
  plugins: [react(), {
    // kirish sahifasi bo'lagi asosiy kod bilan birga yuklanadi, navbat kutmaydi
    name: "kirish-oldindan",
    transformIndexHtml: { order: "post", handler: (_h, c) => {
      const l = Object.values(c.bundle ?? {}).find((x) => x.type === "chunk" && x.name === "Login");
      return l?.type === "chunk" ? [l.fileName, ...l.imports.filter((i) => !i.includes("/index-"))].map((f) => ({ tag: "link", attrs: { rel: "modulepreload", href: "/" + f, crossorigin: true }, injectTo: "head" as const })) : [];
    } },
  }],
  build: { target: "es2022", assetsInlineLimit: 0, cssCodeSplit: true, reportCompressedSize: false },
  server: { proxy: { "/api": api, "/hooks": api } },
});
