# @taserjs/openapi

OpenAPI 3.1 generation and Scalar API reference plugin for Taser.js.

## Installation

```bash
npm install @taserjs/openapi
# or
pnpm add @taserjs/openapi
```

## Usage

Enable the plugin in `taserjs.config.ts` to generate `.taserjs/openapi.json` and serve the Scalar UI at `/.openapi`:

```ts
import { defineConfig } from "@taserjs/cli";
import { openapi } from "@taserjs/openapi/plugin";

export default defineConfig({
  plugins: [
    openapi({
      title: "My API",
      version: "1.0.0",
    }),
  ],
});
```

Annotate routes, layouts, and middlewares with `openapi()` (or `openapi.hide()`) from `@taserjs/openapi`:

```ts
import { openapi } from "@taserjs/openapi";
import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

export default t
  .get("/users")
  .meta(openapi({ summary: "List users", tags: ["Users"] }))
  .handler(() => ok({ users: [] }));
```

Subpath exports:

- `@taserjs/openapi` — `openapi`, `openapi.hide()`, and metadata types
- `@taserjs/openapi/plugin` — `openapi(options?)` `TaserPlugin` and `generateOpenApi()`
- `@taserjs/openapi/runtime` — `serveOpenApi(document, options?)` for manual runtime mounting

## Documentation

Guides and API reference: [taserjs.dev](https://taserjs.dev/docs/reference/openapi)

## License

[ISC](https://github.com/taserjs/taserjs/blob/main/LICENSE)
