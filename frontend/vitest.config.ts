import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { VITE_API_URL: "http://localhost:3000" },
    include: ["tests/**/*.test.ts"],
  },
});
