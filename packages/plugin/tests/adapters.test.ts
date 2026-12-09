import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { taser as esbuildTaser } from "../src/esbuild.js";
import { taser as nitroTaser } from "../src/nitro.js";
import { taser as rolldownTaser } from "../src/rolldown.js";
import { taser as rollupTaser } from "../src/rollup.js";
import { taser as rspackTaser } from "../src/rspack.js";
import { taser as viteTaser } from "../src/vite.js";
import { taser as webpackTaser } from "../src/webpack.js";

const pluginName = (plugin: any) => (Array.isArray(plugin) ? plugin[0] : plugin).name;

describe("bundler subpath adapters", () => {
  it.each([
    ["vite", viteTaser],
    ["rollup", rollupTaser],
    ["rolldown", rolldownTaser],
    ["esbuild", esbuildTaser],
    ["nitro", nitroTaser],
  ])("%s adapter creates a named plugin", (_bundler, taser) => {
    expect(pluginName(taser())).toBe("taserjs:plugin");
  });

  it.each([
    ["webpack", webpackTaser],
    ["rspack", rspackTaser],
  ])("%s adapter creates an applicable plugin", (_bundler, taser) => {
    expect(typeof taser().apply).toBe("function");
  });

  it("vite plugin carries the Nitro hook, and the nitro module exposes setup", () => {
    expect(typeof viteTaser().nitro.setup).toBe("function");
    expect(typeof nitroTaser().setup).toBe("function");
  });

  it("nitro setup executes configured TaserPlugins in build mode", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "taser-nitro-plugin-"));
    try {
      const routesDir = join(tempDir, "src", "routes");
      mkdirSync(routesDir, { recursive: true });
      writeFileSync(
        join(routesDir, "ping.get.ts"),
        'import { t } from "@taserjs/router";\nexport default t.get("/ping").handler(() => new Response("ok"));\n',
      );
      writeFileSync(
        join(tempDir, "taserjs.config.ts"),
        `import { writeFileSync } from "node:fs";
import { join } from "node:path";
export default {
  plugins: [
    {
      name: "nitro-test-plugin",
      generate(ctx: any) {
        writeFileSync(join(ctx.paths.outputDir, "nitro-plugin.json"), '{"ok":true}');
        return {
          imports: ['import nitroRuntime from "./nitro-runtime.js";'],
          runtimePlugins: ["nitroRuntime"],
        };
      },
    },
  ],
};
`,
      );

      const nitroMock: any = {
        options: { rootDir: tempDir, dev: false },
        hooks: { hook: () => {} },
      };

      await nitroTaser().setup(nitroMock);

      expect(existsSync(join(tempDir, "src", ".taserjs", "nitro-plugin.json"))).toBe(true);
      const manifest = readFileSync(join(tempDir, "src", ".taserjs", "routes.gen.ts"), "utf-8");
      expect(manifest).toContain("{ plugins: [nitroRuntime] }");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
