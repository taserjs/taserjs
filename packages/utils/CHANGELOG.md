# @taserjs/utils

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

## 0.3.4

### Patch Changes

- c397216: Add `@taserjs/tanstack-query`, a TanStack Query adapter for Taser.js clients.

  `createQueryUtils()` builds the client and decorates it in one call, so `@taserjs/client` no longer needs to be installed separately — it ships as a dependency:

  ```ts
  const api = createQueryUtils<AppManifest>({ baseUrl: "/api", keyPrefix: ["taser"] });
  ```

  Every `createClient` option (`baseUrl`, `headers`, `fetch`, `onRequest`, `onResponse`) is accepted alongside `keyPrefix`. To decorate a client you already configured, pass it as `client` instead; the two forms are mutually exclusive and the supplied client is reused, not rebuilt.

  Helpers, all inferred from `AppManifest`:

  - `queryKey` and `queryOptions` on `$get` / `$query`, with inputs typed by the route's schemas (required path params make the argument mandatory).
  - `mutationOptions` on `$post` / `$put` / `$patch` / `$delete`, with variables typed as the method's input. An optional `mapInput` remaps caller variables; when supplied, the variables type is inferred from its parameter instead of the route input.
  - Response decoding follows the route's format, so `text()`, `blob()`, and `sse()` routes resolve with the matching payload rather than failing on `json()`.
  - `mutationKey()`, exposing the key `mutationOptions()` derives, for `useIsMutating`.
  - `key()`, a **partial-match** key at any level — root, branch, or leaf — for `invalidateQueries` / `useIsFetching` without hand-written array literals.
  - Deterministic keys — `[...keyPrefix, ...urlSegments, "$verb", [paramName, value], { query }, { body }]` — with object key order normalised, the verb kept as a discriminator, and bodies preserved whole so `{}`, `[]`, and array positions stay distinct.
  - Non-2xx responses reject with `TaserQueryError`, since the client itself never throws on a status; transport failures (offline, abort) still reject the promise and surface unchanged.

  `@tanstack/query-core` is a peer dependency and is never imported at runtime: the returned objects are structural `queryKey` / `queryFn` shapes, so the adapter is framework-agnostic (React, Vue, Solid, Svelte).

  Companion changes in this release:

  - `ClientResponse.json` is a conditional **property**, so on a `text()` / `blob()` / stream route `res.json` is `never` and the call fails to compile instead of returning `never` from a callable method.
  - Reply helpers stamp `x-taser-format` on the response, so the route's format survives serialization; `safe()` reads it before falling back to `Content-Type`. A JSON-typed `Blob` and a content-type-less `pipe()` stream now decode correctly.
  - `safe()` reads the body as text and only returns `undefined` when **parsing** fails; a failed body read rejects so callers see the transport error.
  - `ok()` / `created()` / `accepted()` / error helpers serialize numbers and booleans as JSON, matching the `json` format they are stamped with.
  - `InferRequestType` / `InferResponseType` accept any response format, so non-JSON routes no longer infer `never`.
  - `InferReturnsResponse` leaves the format open, so a `.returns()` route can answer with any reply helper — `text()` for a string schema, `blob()` for a Blob schema. Previously the target forced `"json"` and those handlers failed to type-check.
  - `InferredResponseFormat` takes the format from the handler's reply helper instead of forcing `"json"` whenever `.returns()` is present; the payload still comes from the schemas.
  - `ok(new URLSearchParams(…))` and `ok(new FormData())` report `"text"`, matching the form-urlencoded and multipart bodies `Response` sends. They declared `"json"` before, so `safe()` typed the result as the form object and then failed to parse it.
  - `sse()` infers its status from `init.status`, defaulting to the literal `200`, as `pipe()` already did.
  - A query that succeeds with an empty body resolves `null`: TanStack throws on `undefined` query data. Mutation results are unchanged.
  - `$`-prefixed path aliases such as `$well_known` stay traversable. They were treated as method leaves, so `$.$well_known.jwks.$get.queryOptions()` never resolved.
  - Query keys mirror the values the client puts in the URL, so `{ page: 1 }` and `{ page: "1" }` share a key while `null`, empty arrays, and empty objects key like an omitted query. Path params follow the same rule, so `param: { id: 1 }` and `param: { id: "1" }` are one entry.

## 0.3.3

### Patch Changes

- 4654998: chore: update deps

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- 7ddf99a: tweak: Playground for making route generation node independent

## 0.3.0

No changes in this release.

## 0.2.8

### Patch Changes

- 31995f1: refactor: Clean refactor of the dev tooling (cli, plugin, utils)

  - cli: drop the `formatting` option, always scaffold `taser.ts`, replace `yargs`/`picocolors` with Node built-ins, export `watchRoutes`, ESM-only with a dedicated `dist/bin.js`.
  - plugin: split into focused modules, one `shouldRegenerate` check, one route watcher shared with the CLI, realpath-aware Vite invalidation (newly added routes are served without a restart), no package root export, remove `withTaser` and `runNextTaserGeneration`.
  - runtime: add `mountFetchHost` (`@taserjs/runtime/serve`) and `mountNodeHost` (`@taserjs/runtime/serve/node`), and re-export `toNodeHandler`.
  - utils: one typed-response core, shared header defaults, shared zero-trace error base, lazy 415 response, remove `validateStandardSchema`.

- f98ff9d: fix (client): remove trailing slash causing 404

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

## 0.2.6

### Patch Changes

- d7d2985: feat: Optional Path Params Support
  fix: Optimize router types and builder immutability

## 0.2.5

### Patch Changes

- ff53de8: Remove Duplicate and Unused Exports, use standard json in scaffold

## 0.2.4

### Patch Changes

- 66b4561: Smart Merge State, Service and Strict Return Types

## 0.2.3

### Patch Changes

- 6333a73: feat: Support Breakout Segment Routing

## 0.2.2

### Patch Changes

- c5fe1b6: Fix Vite Watch & HMR Create / Delete Routes

## 0.2.1

### Patch Changes

- 4516b29: Plugin & Runtime Fixes and Improvements

## 0.2.0

### Minor Changes

- 06b544f: 0.2.0: Architectural Rewrite

  - Refactored the entire routing system to be more modular and flexible.
  - Renamed packages to be more consistent and descriptive.
  - Segregated ctx and state into request, state, and context facets.
  - Taser is now a Router-Only package and can have many runtimes.
  - It is not trying to be a Backend Framework beyond the scope of the router.
