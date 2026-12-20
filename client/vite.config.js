import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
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
      "/api": "http://localhost:4000",
      "/sitemap.xml": "http://localhost:4000",
      "/socket.io": { target: "http://localhost:4000", ws: true },
    },
  },
});
