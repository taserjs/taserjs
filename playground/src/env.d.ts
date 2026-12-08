declare module "*.css" {}

declare module "*?worker" {
  const WorkerFactory: { new (): Worker };
  export default WorkerFactory;
}

/** Vite HMR handle + eager raw-glob (only the API surface the playground uses). */
interface ImportMeta {
  readonly hot?: { readonly decline: () => void };
  readonly glob: <T = unknown>(
    pattern: string,
    options: { eager: true; query?: string; import?: string },
  ) => Record<string, T>;
}

declare module "virtual:taser-dts" {
  const dts: Record<string, string>;
  export default dts;
}

declare module "esbuild-wasm/esbuild.wasm?url" {
  const url: string;
  export default url;
}
