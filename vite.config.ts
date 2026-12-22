import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { createApi } from "./server/api.ts";
import { handleNode } from "./server/node-adapter.ts";

const localApi = (): Plugin => ({
  name: "local-api",
  configureServer(server) {
    const api = createApi();
    server.middlewares.use((req, res, next) => {
      if (req.url?.startsWith("/api/")) handleNode(api, req, res).catch(next);
      else next();
    });
  },
});

export default defineConfig({ plugins: [react(), localApi()], cacheDir: "dist/.vite" });
