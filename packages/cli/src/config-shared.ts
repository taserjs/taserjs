import { resolve } from "pathe";

import type { ScanResult } from "./scan-types.js";

export interface PluginGenerateContext {
  readonly scanResult: ScanResult;
  readonly config: ResolvedTaserConfig;
  readonly paths: TaserPaths;
  readonly cwd: string;
}

export interface PluginGenerateResult {
  /** Extra import statements emitted into `routes.gen.ts`. */
  readonly imports?: readonly string[] | undefined;
  /** Runtime plugin expressions passed into `createTaserApp(routeManifest, taser, { plugins })`. */
  readonly runtimePlugins?: readonly string[] | undefined;
}

export interface TaserPlugin {
  readonly name: string;
  generate?(
    ctx: PluginGenerateContext,
  ): Promise<PluginGenerateResult | void> | PluginGenerateResult | void;
}

export interface TaserConfig {
  server?: boolean | undefined;
  serverDir?: string | undefined;
  routesDir?: string | undefined;
  outputDir?: string | undefined;
  app?: string | undefined;
  /** Import suffix in generated code: `true` -> `.js`, `false` -> none, string -> custom. */
  extension?: boolean | string | undefined;
  plugins?: readonly TaserPlugin[] | undefined;
}

export type TaserConfigExport = TaserConfig | (() => TaserConfig | Promise<TaserConfig>);

export interface ResolvedTaserConfig {
  server?: boolean | undefined;
  serverDir: string;
  routesDir: string;
  outputDir: string;
  app: string;
  importExt: string;
  plugins: readonly TaserPlugin[];
  configFile?: string | undefined;
}

export interface TaserPaths {
  serverDir: string;
  routesDir: string;
  outputDir: string;
  appFile: string;
  manifestFile: string;
}

export function defineConfig<T extends TaserConfigExport>(config: T): T {
  return config;
}

function toImportExt(extension: boolean | string = true): string {
  if (typeof extension === "boolean") return extension ? ".js" : "";
  const bare = extension.trim().replace(/^\.+/, "");
  return bare && `.${bare}`;
}

export function resolveConfig(raw: TaserConfig = {}, configFile?: string): ResolvedTaserConfig {
  return {
    server: raw.server,
    serverDir: raw.serverDir ?? "src",
    routesDir: raw.routesDir ?? "routes",
    outputDir: raw.outputDir ?? ".taserjs",
    app: raw.app ?? "taser.ts",
    importExt: toImportExt(raw.extension),
    plugins: raw.plugins ?? [],
    configFile,
  };
}

/** `routesDir`, `outputDir` and `app` are relative to `serverDir` (absolute paths are kept). */
export function resolvePaths(config: ResolvedTaserConfig, cwd: string = process.cwd()): TaserPaths {
  const inServerDir = (sub: string) => resolve(cwd, config.serverDir, sub);
  const outputDir = inServerDir(config.outputDir);
  return {
    serverDir: resolve(cwd, config.serverDir),
    routesDir: inServerDir(config.routesDir),
    outputDir,
    appFile: inServerDir(config.app),
    manifestFile: resolve(outputDir, "routes.gen.ts"),
  };
}
