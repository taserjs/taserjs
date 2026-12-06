# Framework & Host Integrations

Read when mounting a Taser API inside a fullstack framework (Next.js, TanStack Start, React Router,
Nuxt, SvelteKit, Vite SPA) or in front of an existing Express, Fastify, Hono, or Elysia server.

Two shapes, one rule:

- **Inside a fullstack framework**: Taser owns a URL prefix (`basePath("/api")`) and the framework
  forwards that prefix to `app.fetch(request)`.
- **In front of an existing server**: Taser answers the routes it knows and forwards everything else to
  the host, so you can migrate endpoint by endpoint.

`taser()` goes first in the Vite plugin array; the framework's plugin or `nitro()` follows it, so the
compiled Taser app is what they wrap.

---

## 1. Next.js (App Router)

```ts title="next.config.ts"
import { createTaser } from "@taserjs/plugin/next";
import type { NextConfig } from "next";

const withTaser = createTaser();
const nextConfig: NextConfig = {};

export default withTaser(nextConfig);
```

```ts title="src/server/taser.ts"
export default defineTaser().basePath("/api").context(context);
```

```ts title="src/app/api/[[...slug]]/route.ts"
import { app } from "@/server/.taserjs/routes.gen";

const handler = (req: Request) => app.fetch(req);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
```

```ts title="src/client.ts"
import { createClient } from "@taserjs/client";

import type { AppManifest } from "@/server/.taserjs/routes.gen";

export const api = createClient<AppManifest>({ baseUrl: "/api" });
```

---

## 2. TanStack Start

```ts title="vite.config.ts"
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { taser } from "@taserjs/plugin/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [taser(), tanstackStart()] });
```

```tsx title="src/routes/api/$.tsx"
import { createFileRoute } from "@tanstack/react-router";

import { app } from "../../server/.taserjs/routes.gen.js";

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      ANY: ({ request }) => app.fetch(request),
    },
  },
});
```

`ANY` forwards every verb, including `PATCH` and `DELETE`, which a `GET`-only handler silently drops.

---

## 3. React Router (framework mode)

```ts title="vite.config.ts"
import { reactRouter } from "@react-router/dev/vite";
import { taser } from "@taserjs/plugin/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [taser(), reactRouter()] });
```

```ts title="app/routes/api.ts"
import { app } from "../server/.taserjs/routes.gen.js";
import type { Route } from "./+types/api";

export const loader = ({ request }: Route.LoaderArgs) => app.fetch(request);
export const action = ({ request }: Route.ActionArgs) => app.fetch(request);
```

```ts title="app/routes.ts"
import { type RouteConfig, route } from "@react-router/dev/routes";

export default [route("api/*", "routes/api.ts")] satisfies RouteConfig;
```

`loader` covers `GET`, `action` covers the mutating verbs.

---

## 4. Nuxt

Nuxt owns `server/` and `app/`, so Taser lives under `api/`:

```ts title="taserjs.config.ts"
import { defineConfig } from "@taserjs/cli";

export default defineConfig({ serverDir: "api" });
```

```ts title="nuxt.config.ts"
import { taser } from "@taserjs/plugin/vite";

export default defineNuxtConfig({
  vite: { plugins: [taser({ cwd: process.cwd() })] },
});
```

```ts title="server/api/[...slug].ts"
import { fromWebHandler } from "h3";

import { app } from "../../api/.taserjs/routes.gen";

export default fromWebHandler((request) => app.fetch(request));
```

```ts title="server/api/index.ts"
export { default } from "./[...slug]";
```

The second file is required: a splat route does not match bare `/api`.

---

## 5. SvelteKit

```ts title="vite.config.ts"
import { sveltekit } from "@sveltejs/kit/vite";
import { taser } from "@taserjs/plugin/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [taser(), sveltekit()] });
```

```ts title="src/routes/api/[...path]/+server.ts"
import { app } from "../../../server/.taserjs/routes.gen";
import type { RequestHandler } from "./$types";

const handle: RequestHandler = ({ request }) => app.fetch(request);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
```

---

## 6. Vite SPA

The API and the SPA share one dev server; Taser must register as a handler rather than own the pipeline:

```ts title="vite.config.ts"
import { taser } from "@taserjs/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [taser({ standalone: false }), react(), nitro()],
});
```

---

## 7. Host Pass-Through

Create one host entry in `serverDir`; the plugin detects it and routes unmatched requests to it:

| Runtime   | Entry file           | Hosts                             |
| :-------- | :------------------- | :-------------------------------- |
| Node HTTP | `src/server.node.ts` | Express, Fastify                  |
| Web Fetch | `src/server.ts`      | Hono, Elysia, any `fetch` handler |

```ts title="src/server.node.ts (Express)"
import express from "express";

const app = express();
app.use(express.json());
app.get("/legacy/health", (_req, res) => res.json({ host: "express" }));

export default app;
```

```ts title="src/server.node.ts (Fastify)"
import Fastify from "fastify";

const app = Fastify();
app.get("/legacy/health", async () => ({ host: "fastify" }));

await app.ready();

export default app.routing; // Fastify exposes its request listener here
```

Fastify's default export is not a request listener; export `app.routing` (after `await app.ready()`) or
the plugin cannot mount it.

```ts title="src/server.ts (Hono)"
import { Hono } from "hono";

export default new Hono().get("/legacy/health", (c) => c.json({ host: "hono" }));
```

Migration order that keeps production stable: add the host entry, move new endpoints into `routes/`
first, translate `app.use("/admin", auth)` into `src/routes/admin.ts`, then delete the host file when the
last legacy route is gone. See [migration.md](migration.md).

Node hosts (Express, Fastify) cannot run on `cloudflare-module`; use `node-server` or a Fetch-native
host for edge targets.

---

## 8. Client Base URL

The client needs the same prefix the framework mounts:

| Mount                  | `baseUrl`                                                  |
| :--------------------- | :--------------------------------------------------------- |
| Standalone server      | `"http://localhost:3000"` in dev, or `""` when same-origin |
| Framework under `/api` | `"/api"`                                                   |

Server Components on the same host need an absolute URL, or should call the service layer directly.

---

## Verify

1. `pnpm dev` and request a Taser route through the framework's prefix: `curl -i localhost:3000/api/health`.
2. `tsc --noEmit`: the client's `AppManifest` import resolves from the server directory.
3. A method other than `GET` reaches the API (`curl -X POST`), proving the mount forwards all verbs.
4. With pass-through enabled, a legacy path still answers from the host app.
