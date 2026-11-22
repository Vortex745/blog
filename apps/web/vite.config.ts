import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Workspace root holds .env (admin UI rewrites it); load it from there in dev.
  envDir: "../../",
  server: {
    allowedHosts: ["zijin.online", "www.zijin.online", "localhost"],
    watch: {
      ignored: ["**/.env"],
    },
  },
  plugins: [
    tailwindcss(),
    // react's vite plugin must come after start's vite plugin
    tanstackStart(),
    viteReact(),
  ],
});
