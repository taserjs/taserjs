import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import { join } from "pathe";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createManifestRunner,
  executeGenerate,
  executeGeneratePlugins,
  resolveConfig,
} from "../src/index.js";

const tempDirs: string[] = [];

function makeTempProject(): string {
  const dir = mkdtempSync(join(tmpdir(), "taser-cli-plugins-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "src/routes"), { recursive: true });
  writeFileSync(
    join(dir, "src/taser.ts"),
    'import { t } from "@taserjs/router"; export default t.app();\n',
  );
  writeFileSync(
    join(dir, "src/routes/index.get.ts"),
    'import { t } from "@taserjs/router"; export default t.get("/").handler(() => new Response("ok"));\n',
  );
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("TaserPlugin execution", () => {
  it("runs plugin.generate after routes.gen.ts and embeds runtimePlugins into routes.gen.ts", async () => {
    const cwd = makeTempProject();
    let seenRouteCount = 0;

    const config = resolveConfig({
      plugins: [
        {
          name: "mock-openapi",
          generate(ctx) {
            seenRouteCount = ctx.scanResult.routes.length;
            writeFileSync(join(ctx.paths.outputDir, "openapi.json"), '{"openapi":"3.1.0"}');
            return {
              imports: ['import openapiPlugin from "./openapi.gen.js";'],
              runtimePlugins: ["openapiPlugin"],
            };
          },
        },
      ],
    });

    const base = executeGenerate({ cwd, config });
    expect(base).not.toBeNull();
    expect(base!.generateResult.content).toContain("createTaserApp(routeManifest, taser);");

    const updated = await executeGeneratePlugins({ cwd, config }, base!);
    expect(seenRouteCount).toBe(1);
    expect(updated).not.toBeNull();
    expect(updated!.manifestWritten).toBe(true);

    const finalManifest = readFileSync(base!.generateResult.manifestPath, "utf-8");
    expect(finalManifest).toContain('import openapiPlugin from "./openapi.gen.js";');
    expect(finalManifest).toContain(
      "createTaserApp(routeManifest, taser, { plugins: [openapiPlugin] });",
    );
    expect(readFileSync(join(cwd, "src/.taserjs/openapi.json"), "utf-8")).toBe(
      '{"openapi":"3.1.0"}',
    );
  });

  it("removes runtimePlugins from routes.gen.ts when a plugin flips to disabled", async () => {
    const cwd = makeTempProject();
    let enabled = true;

    const config = resolveConfig({
      plugins: [
        {
          name: "toggleable",
          generate() {
            if (!enabled) return;
            return {
              imports: ['import p from "./p.js";'],
              runtimePlugins: ["p"],
            };
          },
        },
      ],
    });

    const runner = createManifestRunner();
    const first = await runner.run({ cwd, config, watch: false });
    expect(first!.generateResult.content).toContain("{ plugins: [p] }");

    enabled = false;
    const second = await runner.run({ cwd, config, watch: false });
    expect(second!.generateResult.content).not.toContain("import p from");
    expect(second!.generateResult.content).toContain("createTaserApp(routeManifest, taser);");
    runner.dispose();
  });

  it("preserves plugin wiring across subsequent watch re-scans without stripping or double-writing", async () => {
    const cwd = makeTempProject();
    let generateCalls = 0;
    const onManifestUpdated = vi.fn();

    const config = resolveConfig({
      plugins: [
        {
          name: "mock-openapi",
          generate() {
            generateCalls++;
            return {
              imports: ['import openApiRuntimePlugin from "./openapi.gen.js";'],
              runtimePlugins: ["openApiRuntimePlugin"],
            };
          },
        },
      ],
    });

    const runner = createManifestRunner({ debounceMs: 20, onManifestUpdated });

    await runner.run({ cwd, config, watch: true });
    await vi.waitFor(() => expect(generateCalls).toBe(1));
    await vi.waitFor(() => expect(onManifestUpdated).toHaveBeenCalledTimes(1));

    // Add a new route and re-run in watch mode: manifest must keep plugin wiring immediately
    writeFileSync(
      join(cwd, "src/routes/health.get.ts"),
      'import { t } from "@taserjs/router"; export default t.get("/health").handler(() => new Response("ok"));\n',
    );

    const immediate = await runner.run({ cwd, config, watch: true });
    expect(immediate!.generateResult.content).toContain(
      "createTaserApp(routeManifest, taser, { plugins: [openApiRuntimePlugin] });",
    );

    await vi.waitFor(() => expect(generateCalls).toBe(2));
    // Plugin output was unchanged, so routes.gen.ts is NOT rewritten a second time
    expect(onManifestUpdated).toHaveBeenCalledTimes(1);
    runner.dispose();
  });

  it("recovers cleanly when a plugin throws during watch mode instead of poisoning the queue", async () => {
    const cwd = makeTempProject();
    let shouldFail = true;
    let succeeded = 0;
    const onPluginError = vi.fn();

    const config = resolveConfig({
      plugins: [
        {
          name: "flaky",
          generate() {
            if (shouldFail) throw new Error("syntax error mid-edit");
            succeeded++;
            return {
              imports: ['import okPlugin from "./ok.js";'],
              runtimePlugins: ["okPlugin"],
            };
          },
        },
      ],
    });

    const runner = createManifestRunner({ debounceMs: 20, onPluginError });

    await runner.run({ cwd, config, watch: true });
    await vi.waitFor(() => expect(onPluginError).toHaveBeenCalledTimes(1));
    expect(succeeded).toBe(0);

    shouldFail = false;
    await runner.run({ cwd, config, watch: true });
    await vi.waitFor(() => expect(succeeded).toBe(1));

    const manifestPath = join(cwd, "src/.taserjs/routes.gen.ts");
    expect(readFileSync(manifestPath, "utf-8")).toContain("{ plugins: [okPlugin] }");
    runner.dispose();
  });
});
