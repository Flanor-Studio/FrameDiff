import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  root: ".",
  base: "./",
  build: {
    outDir: path.resolve(__dirname, "../src/framediff/ui_dist"),
    emptyOutDir: true,
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8484",
    },
  },
});
