import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function createAppVersion(): string {
  const buildTime = `${new Date().toISOString().slice(0, 16)}Z`;

  return [process.env.APP_VERSION, buildTime].filter(Boolean).join(" ");
}

export default defineConfig(({ command }) => ({
  define:
    command === "build"
      ? {
          "import.meta.env.VITE_APP_VERSION": JSON.stringify(
            createAppVersion(),
          ),
        }
      : {},
  plugins: [react(), tailwindcss()],
}));
