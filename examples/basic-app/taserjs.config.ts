import { defineConfig } from "@taserjs/cli";
import { openapi } from "@taserjs/openapi/plugin";

export default defineConfig({
  serverDir: "src",
  routesDir: "routes",
  outputDir: ".taserjs",
  app: "taser.ts",
  plugins: [
    openapi({
      title: "Taser Basic App API",
      version: "0.0.1",
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
        },
      },
    }),
  ],
});
