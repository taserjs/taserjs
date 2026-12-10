# @taserjs/plugin

## 0.3.5

### Patch Changes

- 1e3e1ef: Add `@taserjs/openapi` for OpenAPI 3.1.0 specification generation and Scalar API reference serving, backed by a `TaserPlugin` / `TaserRuntimePlugin` ecosystem:

  - **`@taserjs/openapi`**:
    - Root (`@taserjs/openapi`): `openapi(...)` and `openapi.hide()` metadata helpers for `.meta()` on routes, layouts, and middlewares with field-aware outer-to-inner cascade merging.
    - Plugin (`@taserjs/openapi/plugin`): `openapi(options?)` `TaserPlugin` (enabled by default) and `generateOpenApi()` programmatic generator with Standard Schema input/output conversion, TypeScript `HandlerReturn` / `MiddlewareReturn` / layout `_responses` inference, `anyOf` response unions, automatic `422` (`ValidationError`) and `500` (`onError`) responses, `:param?` prefix expansion, and `.body()` shallow-merging.
    - Runtime (`@taserjs/openapi/runtime`): `serveOpenApi()` runtime plugin serving `/.openapi.json` and the Scalar UI at `/.openapi` under `basePath`.
  - **`@taserjs/router`**: Add immutable, variadic `.meta(...entries)` on `MiddlewareBuilder`, `MiddlewareDefinition`, `LayoutBuilder`, and `RouteBuilder`, plus `TaserMetaEntry` and `metadata` fields on route/layout/middleware definitions.
  - **`@taserjs/cli`**: Add `plugins` (`TaserPlugin[]`) support to `taserjs.config.ts`, `createManifestRunner()` with watch-mode plugin debouncing, `Promise.allSettled` hook barriers, stale-generation guarding, and `taser` export in `routes.gen.ts`.
  - **`@taserjs/runtime`**: Add `TaserRuntimePlugin` support (`createTaserApp(..., { plugins })`) mounted under `basePath`.
  - **`@taserjs/plugin`**: Wire `createManifestRunner()` across Vite/Nitro/Next/unplugin builds and reset the runner cleanly on `buildEnd()` for watch rebuilds.
  - **`@taserjs/utils`**: Export `DEFAULT_HTTP_METHODS`, `joinRoutePath`, and `normalizeBasePath`.

- Updated dependencies [1e3e1ef]
  - @taserjs/cli@0.3.5
  - @taserjs/runtime@0.3.5

## 0.3.4

### Patch Changes

- @taserjs/cli@0.3.4
  - @taserjs/runtime@0.3.4

## 0.3.3

### Patch Changes

- 4654998: chore: update deps
- Updated dependencies [4654998]
- Updated dependencies [4654998]
  - @taserjs/cli@0.3.3
  - @taserjs/runtime@0.3.3

## 0.3.2

### Patch Changes

- Updated dependencies [ced93fa]
- Updated dependencies [948ce8d]
  - @taserjs/runtime@0.3.2
  - @taserjs/cli@0.3.2

## 0.3.1

### Patch Changes

- 7ddf99a: tweak: Playground for making route generation node independent
- Updated dependencies [7ddf99a]
  - @taserjs/cli@0.3.1
  - @taserjs/runtime@0.3.1

## 0.3.0

### Patch Changes

- fa1f828: fix: `createTaser` from `@taserjs/plugin/next` now supports function-style `next.config` (sync or async). Previously the wrapper spread the function and silently dropped every setting it returned.
- 82a5bcb: fix(vite): recognise frameworks whose plugins are returned as a promise (SvelteKit's `sveltekit()`), so Taser.js no longer switches to server mode and replaces the framework's server build, and watch routes that live outside the Vite root (Nuxt runs Vite from `app/`).
- @taserjs/cli@0.3.0
  - @taserjs/runtime@0.3.0

## 0.2.8

### Patch Changes

- 31995f1: refactor: Clean refactor of the dev tooling (cli, plugin, utils)

  - cli: drop the `formatting` option, always scaffold `taser.ts`, replace `yargs`/`picocolors` with Node built-ins, export `watchRoutes`, ESM-only with a dedicated `dist/bin.js`.
  - plugin: split into focused modules, one `shouldRegenerate` check, one route watcher shared with the CLI, realpath-aware Vite invalidation (newly added routes are served without a restart), no package root export, remove `withTaser` and `runNextTaserGeneration`.
  - runtime: add `mountFetchHost` (`@taserjs/runtime/serve`) and `mountNodeHost` (`@taserjs/runtime/serve/node`), and re-export `toNodeHandler`.
  - utils: one typed-response core, shared header defaults, shared zero-trace error base, lazy 415 response, remove `validateStandardSchema`.

- f98ff9d: fix (client): remove trailing slash causing 404
- Updated dependencies [31995f1]
- Updated dependencies [f98ff9d]
  - @taserjs/cli@0.2.8
  - @taserjs/runtime@0.2.8

## 0.2.7

### Patch Changes

- 9b61c25: perf: Runtime performance pass

  - Benchmark: replace the vitest bench with a node harness that runs against the built `dist` and reports paired Taser/Hono ratios, with `bench:node`, `bench:check` (fails on a >25% ratio regression against `bench/baseline.json`) and `bench:update`
  - Cookies: rewrite the cookie jar on top of the request's `Cookie` header and a single flush of `Set-Cookie` headers instead of routing every read and write through Hono's `Context`. `cookies.get()` always reflects the request header and returns a copy. Cookie scenario went from ~2.1x to ~1.35x of Hono
  - Cookies: `cookie()` writes `Set-Cookie` to returned and thrown `Response`s and to the default error response (500, or 422 for validation failures). A custom `onError` owns its own cookies. Documented in the cookies guide
  - Cookies: `hono()` middleware adapter re-adds downstream cookies only when both sides have some, instead of merging on every `next()`
  - Query: add a single-pass query string parser that matches Hono's decoding (`+` as space, empty names skipped, `#` fragment stripped, repeated keys become arrays, `__proto__` ignored) and share one frozen empty object for requests without a query string
  - Validation: report failures as a result instead of throwing on routes without middleware, so the 422 rejection no longer pays for an exception unwind. Invalid-body requests went from ~1.35x to ~1.05x of Hono. `ValidationError` is still thrown to middleware that wraps `next()`
  - Validation: stages that validate a subset keep the input later stages need. Each stage writes back its validated values merged over the original `params`, `query` and `body`
  - Pipeline: remove redundant promise hops from dispatch, `next`, `next.provide` and middleware execution, and build handler arguments only after validation. Middleware routes are 0.3 to 1.0 us faster
  - Context: create the boot promise once and reuse it, with a shared resolved result for apps without a boot
  - Prune dead code: unreachable branches in the pipeline, body parsing, `hono()` response handling and env detection, plus unused internal helpers
  - Remove unused exports: `mergeResponseCookies` from `@taserjs/utils`, the unused `Extract*FromLayout` and `ExtractServices/StateFromMiddleware` type helpers from `@taserjs/router`, and the unused type re-exports from `@taserjs/runtime`. Internal helpers (`isStandardSchema`, `JsonResponse`, `createReply`, `createTypedResponse`) are removed or made module-private
  - Remove `LayoutBuilder.schemas` and `LayoutDefinition.schemas`. Layout schemas already travel as a schema middleware in `middlewares`, so validation behavior is unchanged
  - Export `executeSchema` from `@taserjs/utils`

- Updated dependencies [9b61c25]
  - @taserjs/cli@0.2.7

## 0.2.6

### Patch Changes

- d7d2985: feat: Optional Path Params Support
  fix: Optimize router types and builder immutability
- Updated dependencies [d7d2985]
  - @taserjs/cli@0.2.6

## 0.2.5

### Patch Changes

- ff53de8: Remove Duplicate and Unused Exports, use standard json in scaffold
- Updated dependencies [ff53de8]
  - @taserjs/cli@0.2.5

## 0.2.4

### Patch Changes

- 66b4561: Smart Merge State, Service and Strict Return Types
- Updated dependencies [66b4561]
  - @taserjs/cli@0.2.4

## 0.2.3

### Patch Changes

- 6333a73: feat: Support Breakout Segment Routing
- Updated dependencies [6333a73]
  - @taserjs/cli@0.2.3

## 0.2.2

### Patch Changes

- c5fe1b6: Fix Vite Watch & HMR Create / Delete Routes
- Updated dependencies [c5fe1b6]
  - @taserjs/cli@0.2.2

## 0.2.1

### Patch Changes

- 4516b29: Plugin & Runtime Fixes and Improvements
- Updated dependencies [4516b29]
  - @taserjs/cli@0.2.1

## 0.2.0

### Minor Changes

- 06b544f: 0.2.0: Architectural Rewrite

  - Refactored the entire routing system to be more modular and flexible.
  - Renamed packages to be more consistent and descriptive.
  - Segregated ctx and state into request, state, and context facets.
  - Taser is now a Router-Only package and can have many runtimes.
  - It is not trying to be a Backend Framework beyond the scope of the router.

### Patch Changes

- Updated dependencies [06b544f]
  - @taserjs/cli@0.2.0
