import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "tanstack-query",
    dir: "./tests",
    environment: "node",
    globals: true,
    watch: false,
  },
});
