import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { dirname } from "pathe";

import type { PluginGenerateResult, ResolvedTaserConfig } from "./config-shared.js";
import { resolvePaths } from "./config-shared.js";
import { renderManifest } from "./render.js";
import { APP_STUB } from "./scaffold.js";
import type { ScanResult } from "./scan-types.js";
import { scanRoutes } from "./scanner.js";

export function writeIfChanged(filePath: string, content: string): boolean {
  if (existsSync(filePath) && readFileSync(filePath, "utf-8") === content) return false;
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, "utf-8");
  return true;
}

export interface GenerateResult {
  manifestPath: string;
  manifestWritten: boolean;
  content: string;
}

export function generateManifest(
  scanResult: ScanResult,
  config: ResolvedTaserConfig,
  cwd: string = process.cwd(),
  pluginResults?: readonly PluginGenerateResult[],
): GenerateResult {
  const { diagnostics } = scanResult;
  if (diagnostics.length > 0) {
    const errors = diagnostics.map((d) => `  - ${d.filePath}: ${d.message}`).join("\n");
    throw new Error(`Build failed with ${diagnostics.length} diagnostic error(s):\n${errors}`);
  }

  const content = renderManifest(scanResult, config, cwd, pluginResults);
  const { manifestFile } = resolvePaths(config, cwd);
  return {
    manifestPath: manifestFile,
    manifestWritten: writeIfChanged(manifestFile, content),
    content,
  };
}

export interface ExecuteGenerateOptions {
  cwd?: string | undefined;
  config: ResolvedTaserConfig;
  /** Fill empty route and layout files with starter stubs (dev and watch mode). */
  scaffold?: boolean | undefined;
  /** Previously collected plugin results to preserve in `routes.gen.ts` during fast watch re-scans. */
  pluginResults?: readonly PluginGenerateResult[] | undefined;
}

export interface ExecuteGenerateResult {
  scanResult: ScanResult;
  generateResult: GenerateResult;
}

export interface PluginRunResult {
  results: PluginGenerateResult[];
  generateResult: GenerateResult | null;
}

/**
 * Scans routes and writes the manifest. Returns null (after warning) when the routes directory
 * is missing so callers never overwrite an existing manifest with an empty one.
 */
export function executeGenerate(options: ExecuteGenerateOptions): ExecuteGenerateResult | null {
  const { config, scaffold, pluginResults } = options;
  const cwd = options.cwd ?? process.cwd();
  const { routesDir, appFile } = resolvePaths(config, cwd);

  if (!existsSync(routesDir)) {
    console.warn(
      `[taserjs] Routes directory not found: ${routesDir}. Skipping manifest generation.`,
    );
    return null;
  }

  if (!existsSync(appFile)) {
    mkdirSync(dirname(appFile), { recursive: true });
    writeFileSync(appFile, APP_STUB, "utf-8");
  }

  const scanResult = scanRoutes({ routesDir, cwd, scaffold });
  return {
    scanResult,
    generateResult: generateManifest(scanResult, config, cwd, pluginResults),
  };
}

function hasManifestPatches(results: readonly PluginGenerateResult[]): boolean {
  return results.some(
    (r) => (r.imports && r.imports.length > 0) || (r.runtimePlugins && r.runtimePlugins.length > 0),
  );
}

async function runPlugins(
  options: ExecuteGenerateOptions & { isCurrent?: (() => boolean) | undefined },
  baseResult: ExecuteGenerateResult,
): Promise<PluginRunResult> {
  const { config } = options;
  if (config.plugins.length === 0) return { results: [], generateResult: null };

  const cwd = options.cwd ?? process.cwd();
  const paths = resolvePaths(config, cwd);
  const settled = await Promise.allSettled(
    config.plugins.map((plugin) =>
      Promise.resolve().then(() =>
        plugin.generate?.({
          scanResult: baseResult.scanResult,
          config,
          paths,
          cwd,
        }),
      ),
    ),
  );
  const rejected = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (rejected) throw rejected.reason;

  const results = settled
    .map((r) => (r as PromiseFulfilledResult<PluginGenerateResult | void>).value)
    .filter((r): r is PluginGenerateResult => Boolean(r));
  if (options.isCurrent && !options.isCurrent()) {
    return { results, generateResult: null };
  }
  const updated = generateManifest(baseResult.scanResult, config, cwd, results);

  return {
    results,
    generateResult: hasManifestPatches(results) || updated.manifestWritten ? updated : null,
  };
}

/**
 * Runs configured `TaserPlugin.generate()` hooks after `routes.gen.ts` has been written.
 * Re-renders `routes.gen.ts` (via `writeIfChanged`) when plugins contribute or remove runtime wiring.
 */
export async function executeGeneratePlugins(
  options: ExecuteGenerateOptions,
  baseResult: ExecuteGenerateResult,
): Promise<GenerateResult | null> {
  const { generateResult } = await runPlugins(options, baseResult);
  return generateResult;
}

export interface ManifestRunnerOptions {
  readonly debounceMs?: number | undefined;
  readonly onManifestUpdated?: ((result: GenerateResult) => void | Promise<void>) | undefined;
  readonly onPluginError?: ((error: unknown) => void) | undefined;
}

export interface ManifestRunner {
  /**
   * Writes `routes.gen.ts` immediately (preserving last known plugin wiring in watch mode
   * to avoid temporary 404s and redundant reloads), then runs `TaserPlugin.generate()` hooks
   * synchronously in build mode or debounced and serialized in watch mode.
   */
  run(
    options: ExecuteGenerateOptions & { watch?: boolean | undefined },
  ): Promise<ExecuteGenerateResult | null>;
  dispose(): void;
}

export function createManifestRunner(runnerOptions: ManifestRunnerOptions = {}): ManifestRunner {
  const delayMs = runnerOptions.debounceMs ?? 250;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();
  let lastPluginResults: PluginGenerateResult[] | undefined;
  let generation = 0;
  let disposed = false;

  const handlePluginError =
    runnerOptions.onPluginError ??
    ((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[taserjs] Plugin generation warning: ${message}`);
    });

  return {
    async run(options) {
      if (disposed) return null;

      const hasPlugins = options.config.plugins.length > 0;
      const baseResult = executeGenerate({
        ...options,
        pluginResults: options.watch && hasPlugins ? lastPluginResults : undefined,
      });
      if (!baseResult) return null;
      if (!hasPlugins) {
        lastPluginResults = undefined;
        return baseResult;
      }

      if (!options.watch) {
        const { results, generateResult } = await runPlugins(options, baseResult);
        lastPluginResults = results;
        return generateResult ? { scanResult: baseResult.scanResult, generateResult } : baseResult;
      }

      const runGeneration = ++generation;
      clearTimeout(timer);
      timer = setTimeout(() => {
        running = running.then(async () => {
          if (disposed || runGeneration !== generation) return;
          try {
            const { results, generateResult } = await runPlugins(
              { ...options, isCurrent: () => !disposed && runGeneration === generation },
              baseResult,
            );
            if (disposed || runGeneration !== generation) return;
            lastPluginResults = results;
            if (generateResult?.manifestWritten && runnerOptions.onManifestUpdated) {
              await runnerOptions.onManifestUpdated(generateResult);
            }
          } catch (error) {
            handlePluginError(error);
          }
        });
      }, delayMs);

      return baseResult;
    },

    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}

export type { ScanDiagnostic } from "./scan-types.js";
