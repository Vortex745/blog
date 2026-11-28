import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Workspace root holds .env (admin UI rewrites it); load it from there in dev.
  const envDir = "../../";
  // Vite only exposes env via import.meta.env; server code reads process.env.
  for (const [key, value] of Object.entries(loadEnv(mode, envDir, ""))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  return {
    envDir,
    css: {
      postcss: {
        plugins: [
          {
            postcssPlugin: "optional-font-display",
            AtRule: {
              "font-face"(rule) {
                rule.walkDecls("font-display", (declaration) => {
                  declaration.value = "optional";
                });
              },
            },
          },
        ],
      },
    },
    server: {
      allowedHosts: ["zijin.online", "blog.zijin.online", "www.zijin.online", "localhost"],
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
  };
});
