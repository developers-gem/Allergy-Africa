import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { deployFiles, moveSourceMaps, siteUrlInHtml } from "./build/deployFiles.js";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // In development the client calls /api/... on its own origin and Vite forwards to the API,
  // so the refresh cookie stays first-party. Production sets VITE_API_URL instead.
  const proxy = { "/api": { target: env.DEV_API_PROXY_TARGET || "http://localhost:4000", changeOrigin: false } };
  return {
    plugins: [react(), tailwindcss(), siteUrlInHtml(env), deployFiles(env), moveSourceMaps(fileURLToPath(new URL(".", import.meta.url)))],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, strictPort: true, proxy },
    preview: { port: 4173, strictPort: true, proxy },
    build: {
      // Maps are generated for error tracking but not referenced from the shipped files.
      sourcemap: "hidden",
      // Fonts stay separate files: inlined data: URLs would need a weaker font-src in the CSP.
      assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
      rollupOptions: {
        output: {
          // Libraries change less often than app code: separate chunks stay cached across deploys.
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "vendor-react";
            if (id.includes("node_modules/react-router")) return "vendor-router";
            if (/node_modules\/(@tanstack|axios)\//.test(id)) return "vendor-data";
            return "vendor";
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.js"],
      include: ["src/**/*.test.{js,jsx}", "build/**/*.test.js"],
      css: false,
    },
  };
});
