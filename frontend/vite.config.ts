import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "..", "");
  const server = {
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"],
    },
    host: "127.0.0.1",
    port: Number(env.WEB_PORT || 5173),
    strictPort: true,
    proxy: {
      "/api/socket.io": {
        target: "http://127.0.0.1:" + (env.API_PORT || 4000),
        ws: true,
      },
      "/health": "http://127.0.0.1:" + (env.API_PORT || 4000),
      "/api": "http://127.0.0.1:" + (env.API_PORT || 4000),
    },
  };
  return { plugins: [react(), tailwindcss()], server, preview: server };
});
