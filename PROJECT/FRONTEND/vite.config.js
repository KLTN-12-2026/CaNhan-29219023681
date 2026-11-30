import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const frontend = fileURLToPath(new URL("./", import.meta.url));
const ai = fileURLToPath(new URL("../AISERVICE/web", import.meta.url));
const catalog = fileURLToPath(new URL("../DATABASE/storefront", import.meta.url));
const publicDir = fileURLToPath(new URL("../DATABASE/data", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NOVA_");
  const proxy = {
    "/api": {
      target: env.NOVA_API_PROXY_TARGET || "http://localhost:5050",
      changeOrigin: true,
    },
  };

  return {
    plugins: [react()],
    publicDir,
    resolve: {
      alias: { "@store": frontend + "src", "@ai": ai, "@catalog": catalog },
      dedupe: ["react", "react-dom", "react-router-dom"],
    },
    server: { proxy, fs: { allow: [frontend, ai, catalog, publicDir] } },
    preview: { proxy },
  };
});
