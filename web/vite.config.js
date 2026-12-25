import { defineConfig } from "vite";
const proxy = {
  target: process.env.URL_BASE || "http://127.0.0.1:9080",
  changeOrigin: false,
};
export default defineConfig({
  build: { assetsInlineLimit: 0 },
  server: {
    host: "127.0.0.1",
    port: 5187,
    proxy: { "/api/": proxy, "/ws": { ...proxy, ws: true } },
  },
});
