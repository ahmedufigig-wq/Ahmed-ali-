import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" lets the built app load from the APK's local files.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "dist", sourcemap: false },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
