import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

/**
 * Repo-level static files live in assets/ at the repo root (the logo,
 * which is both the brand mark and the favicon). They sit outside
 * apps/web, so they are not public/ files and a root-relative URL would
 * not reach them in dev. Each named file is served at `/<name>` in dev
 * and emitted under the same name into the build output.
 */
function repoAssets(files: string[]): Plugin {
  const dir = fileURLToPath(new URL("../../assets/", import.meta.url));
  const types: Record<string, string> = {
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
  };
  const read = (name: string): Buffer => fs.readFileSync(path.join(dir, name));

  return {
    name: "mentro:repo-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = new URL(req.url ?? "/", "http://x").pathname.slice(1);
        if (!files.includes(name)) return next();
        res.writeHead(200, {
          "content-type":
            types[path.extname(name)] ?? "application/octet-stream",
        });
        res.end(read(name));
      });
    },
    generateBundle() {
      for (const name of files) {
        this.emitFile({ type: "asset", fileName: name, source: read(name) });
      }
    },
  };
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), repoAssets(["mentro-logo.svg"])],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    proxy: {
      "/api/ws": {
        target: "ws://127.0.0.1:37797",
        ws: true,
        rewriteWsOrigin: true,
      },
      "/api": "http://127.0.0.1:37797",
    },
  },
});
