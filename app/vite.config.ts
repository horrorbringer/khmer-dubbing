import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5179,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@tauri-apps")) return "vendor-tauri";
          if (
            id.includes("antd") ||
            id.includes("@ant-design") ||
            id.includes("@rc-component") ||
            id.includes("rc-")
          ) {
            return "vendor-antd";
          }
          if (
            id.includes("react-dom") ||
            id.includes("scheduler") ||
            id.includes("\\react\\") ||
            id.includes("/react/")
          ) {
            return "vendor-react";
          }
          return undefined;
        },
      },
    },
  },
});
