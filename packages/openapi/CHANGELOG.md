# @taserjs/openapi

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
  - @taserjs/utils@0.3.5
