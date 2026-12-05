import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [viteSingleFile()],
  server: {
    host: "127.0.0.1",
    port: 43117,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 43117,
    strictPort: true,
  },
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    modulePreload: false,
  },
});
