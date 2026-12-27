import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { createApi } from "./server/api.ts";

export default defineConfig({
  server: { port: 5176, strictPort: true },
  plugins: [
    react(),
    tailwindcss(),
    {
      // Development uses its own data folder, so trying things out can't touch real goals.
      name: "data-file",
      configureServer(server) {
        const api = createApi("data-dev");
        server.middlewares.use((req, res, next) => (req.url?.startsWith("/api/") ? void api(req, res) : next()));
      },
    },
  ],
  test: {
    environment: "node",
    setupFiles: ["tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
