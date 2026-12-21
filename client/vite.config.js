import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
const pkg = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
const apiTarget = `http://127.0.0.1:${process.env.PORT || 4000}`;
const apiProxy = (ws = false) => ({
  target: apiTarget,
  changeOrigin: true,
  ws,
  configure: (proxy) => {
    proxy.on("error", (err, _req, res) => {
      const code = err?.code || err?.errors?.[0]?.code;
      if (["ECONNREFUSED", "ECONNRESET", "EPIPE"].includes(code)) {
        if (res && !res.headersSent && typeof res.writeHead === "function") {
          res.writeHead(503, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "API starting…" }));
        }
        return;
      }
      console.error("[vite proxy error]", err);
    });
    if (ws) {
      proxy.on("proxyReqWs", (_proxyReq, _req, socket) => {
        socket.on("error", () => {});
      });
    }
  },
});

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || "1.0.0"),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.js",
      devOptions: { enabled: true, type: "module", suppressWarnings: true },
      injectManifest: { globPatterns: ["**/*.{js,css,html,png,svg,woff2}"] },
      manifest: {
        name: "Keep in Touch",
        short_name: "Keep in Touch",
        description: "Stay close, no matter the distance.",
        theme_color: "#f6f5f2",
        background_color: "#f6f5f2",
        display: "standalone",
        id: "/",
        start_url: "/app/chats",
        scope: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": apiProxy(false),
      "/sitemap.xml": apiProxy(false),
      "/socket.io": apiProxy(true),
    },
  },
});
