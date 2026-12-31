import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    env: {
      DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
      GEMINI_API_KEY: "test",
      OPENAI_API_KEY: "test",
      YOUTUBE_API_KEY: "test",
    },
  },
});
