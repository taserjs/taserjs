<p align="center">
  <a href="https://taserjs.dev">
    <img src="https://raw.githubusercontent.com/taserjs/taserjs/refs/heads/main/docs/src/assets/logo.svg" alt="Taser.js" width="210" />
  </a>
</p>

<h3 align="center">Type-safe, file-based REST APIs, compiled to standard Hono.</h3>

<p align="center">
  Taser.js brings TanStack Router's filesystem mental model to your backend.<br />
  Folder layouts cascade typed <code>state</code> into child routes, branch-scoped middleware is enforced by
  <code>tsc</code>, and <code>@taserjs/client</code> infers every request and response with zero casts or OpenAPI codegen.
</p>

<p align="center">
  <a href="https://play.taserjs.dev"><strong>▶ Try the Playground</strong></a>
  &nbsp;·&nbsp;
  <a href="https://taserjs.dev">Documentation</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Quick Start</a>
  &nbsp;·&nbsp;
  <a href="https://discord.gg/Q3AQUBKqt">Discord</a>
  &nbsp;·&nbsp;
  <a href="https://x.com/taserjs">X / Twitter</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@taserjs/router">
    <img alt="npm version" src="https://img.shields.io/npm/v/@taserjs/router?style=for-the-badge&logo=npm&logoColor=white&label=npm" />
  </a>
  <a href="https://github.com/taserjs/taserjs/actions/workflows/scaffold-e2e.yml">
    <img alt="CI" src="https://img.shields.io/github/actions/workflow/status/taserjs/taserjs/scaffold-e2e.yml?style=for-the-badge&logo=github&label=CI" />
  </a>
  <a href="https://github.com/taserjs/taserjs/blob/main/LICENSE">
    <img alt="license" src="https://img.shields.io/npm/l/@taserjs/router?style=for-the-badge&logo=open-source-initiative&logoColor=white&label=license" />
  </a>
  <a href="https://discord.gg/Q3AQUBKqt">
    <img alt="discord" src="https://img.shields.io/badge/Discord-Join%20Community-5865F2?style=for-the-badge&logo=discord&logoColor=white" />
  </a>
</p>

<br />

## Quick View

Most TypeScript backends drift over time: `Variables` generics get duplicated, `req.user as User` casts creep in, and auth middleware ends up mounted on the wrong URL branch.

Taser.js makes your **filesystem** the single source of truth via a generated manifest (`src/.taserjs/routes.gen.ts`):

```text
src/routes/
├── admin.ts              # Layout: authenticates & injects `state.user`
└── admin/
    └── reports.post.ts   # Route: inherits `state.user` with zero casts
```

### 1. Parent layouts cascade typed `state`

Any non-verb file in `src/routes/` acts as a layout for its entire subtree:

```ts
// src/routes/admin.ts
import { t } from "@taserjs/router";
import { unauthorized } from "@taserjs/router/reply";

export default t.layout("/admin/*").use(async ({ ctx, req }, next) => {
  const user = await ctx.db.verifyUser(req.headers.get("authorization"));
  if (!user) return unauthorized();

  return next({ user }); // Flows into every route under /admin/*
});
```

### 2. Scoped middleware is enforced by TypeScript

Bind reusable middleware to a layout branch. It inherits the layout's `state` and fails `tsc` if mounted anywhere else:

```ts
// src/middleware/require-active.ts
import { middleware } from "@taserjs/router";
import { forbidden } from "@taserjs/router/reply";

export const requireActiveUser = middleware("/admin/*", async ({ state }, next) => {
  if (!state.user.isActive) return forbidden({ message: "Account suspended" });
  return next({ userTier: state.user.tier });
});
```

### 3. Handlers get full state + validated inputs

```ts
// src/routes/admin/reports.post.ts
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

import { requireActiveUser } from "../../middleware/require-active.js";

export default t
  .post("/admin/reports")
  .use(requireActiveUser) // ✅ Allowed under /admin, ❌ Compile error on /public/*
  .body(z.object({ title: z.string().min(1) }))
  .handler(({ req, state }) => {
    // state.user (from admin.ts), state.userTier (from requireActiveUser), req.body (from Zod)
    return created({ id: crypto.randomUUID(), by: state.user.id, title: req.body.title });
  });
```

> **Why is `"/admin/reports"` written inside the file?** The literal path is what lets TypeScript
> resolve ancestor layout types from `routes.gen.ts` — the same pattern TanStack Router uses. You never
> maintain it by hand: creating `src/routes/admin/reports.post.ts` scaffolds the synced path under the
> Vite/Nitro dev watcher (or `taser generate --watch`); a plain `taser generate` only checks that the
> path and filename agree.

### 4. End-to-end typed client

`@taserjs/client` infers paths, inputs, and return payloads straight from your handlers:

```ts
// src/client.ts
import { createClient } from "@taserjs/client";

import type { AppManifest } from "./.taserjs/routes.gen.js";

const api = createClient<AppManifest>({ baseUrl: "http://localhost:3000" });

const res = await api.admin.reports.$post({ body: { title: "Q4 Metrics" } });
const data = await res.json();
//    ^? { id: string; by: string; title: string }
```

> Want compile-time response contracts, with runtime checks in dev/staging only? Chain an optional
> `.returns({ 201: Schema })`. It tightens `tsc` everywhere; the runtime check is hard-disabled when
> `NODE_ENV` is `production`.

---

## Why Developers Switch to Taser.js

| What You Get                | Why It Matters                                                                                                                               |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cascading Layout State**  | Folder hierarchy defines middleware order and flows typed `state` downward with zero `as` casts or global `Variables` generics.              |
| **Compile-Time Guardrails** | Branch-bound middleware fails `tsc` on the wrong route, and `.use()` is locked out after schemas so middleware order can't break.            |
| **End-to-End Proxy Client** | RPC-style autocomplete and response inference straight from `AppManifest` with no OpenAPI codegen step, plus opt-in `.returns()` contracts.  |
| **Batteries Included**      | Standard Schema validation (**Zod**, **Valibot**, **ArkType**) plus built-in `cors`, `jwt`/`jwk`, signed `cookie`, `csrf`, `etag`, and more. |
| **Facet-Split Handlers**    | `{ req, ctx, state, ...services }` cleanly separates HTTP inputs, `createContext()` boot/request singletons, and middleware state.           |
| **Built for AI Agents**     | Filesystem routing + `taser generate && tsc --noEmit` catches route collisions and missing auth boundaries before code lands.                |

---

## Adopt Without Rewriting

Because Taser.js compiles to a standard **Hono / Web Fetch** handler, you can adopt it at your own pace:

- **Standalone API**: Vite-native HMR in dev; deploy anywhere via Nitro presets (Node, Bun, Deno, Cloudflare Workers, Vercel, Netlify, AWS Lambda) or Docker.
- **Side-by-Side Drop-In**: Mount Taser.js in front of **Express, Fastify, Hono, or Elysia** via host pass-through. New file-based routes run through Taser.js; unmatched requests fall straight through to your existing server.
- **Inside Full-Stack Frameworks**: Mount under `/api` with end-to-end typed clients in **Next.js, TanStack Start, Nuxt, SvelteKit, or React Router**.

👉 See the **[Deployment Docs](https://taserjs.dev/docs/guides/deployment-and-testing/deployment)** and **[Host Pass-Through & Migration Guide](https://taserjs.dev/docs/ecosystem/host-passthrough-migration)** for setup details.

---

## Quick Start

**Option 1: Zero-setup Playground.** Test cascading layout types and compile-time checks right in your browser at **[play.taserjs.dev](https://play.taserjs.dev)**.

**Option 2: Scaffold locally.**

```bash
pnpm create taserjs@latest my-api
# or: npm create taserjs@latest my-api
# or: bun create taserjs@latest my-api
```

<details>
<summary><strong>Non-interactive CI flags &amp; manual installation</strong></summary>

**Non-interactive setup:**

```bash
pnpm create taserjs@latest my-api \
  --framework none \
  --preset node-server \
  --db drizzle \
  --driver postgres \
  --validator zod \
  --logger pino \
  -y
```

**Add to an existing project:**

```bash
pnpm add @taserjs/runtime @taserjs/router @taserjs/client zod
pnpm add -D @taserjs/plugin @taserjs/cli vite
```

</details>

---

## AI Agent Setup

Equip Claude Code, Cursor, Codex, Windsurf, Gemini CLI, or any skill-aware agent with Taser.js conventions:

```bash
npx skills add taserjs/taserjs
```

LLM-friendly docs: [`/llms.txt`](https://taserjs.dev/llms.txt) · [`/llms-full.txt`](https://taserjs.dev/llms-full.txt)

---

## Packages

| Package                                                                            | Purpose                                                                                       |
| :--------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| [`@taserjs/router`](https://www.npmjs.com/package/@taserjs/router)                 | Route & layout builders (`t`), scoped `middleware()`, `defineTaser()`, reply & stream helpers |
| [`@taserjs/runtime`](https://www.npmjs.com/package/@taserjs/runtime)               | Hono-backed request execution engine (`createTaserApp()`)                                     |
| [`@taserjs/client`](https://www.npmjs.com/package/@taserjs/client)                 | Lightweight typed proxy client inferred from `AppManifest`                                    |
| [`@taserjs/tanstack-query`](https://www.npmjs.com/package/@taserjs/tanstack-query) | TanStack Query adapter: inferred `queryKey`, `queryOptions`, and `mutationOptions`            |
| [`@taserjs/plugin`](https://www.npmjs.com/package/@taserjs/plugin)                 | Bundler plugins for Vite, Next.js, Nitro, Webpack, Rspack, Rollup, Rolldown, and Esbuild      |
| [`@taserjs/cli`](https://www.npmjs.com/package/@taserjs/cli)                       | Route scaffolding and standalone `taser generate` for CI/typechecking                         |
| [`@taserjs/utils`](https://www.npmjs.com/package/@taserjs/utils)                   | Shared primitives, reply helpers, and Standard Schema validation utilities                    |
| [`create-taserjs`](https://www.npmjs.com/package/create-taserjs)                   | Interactive project scaffolding CLI                                                           |

---

## Documentation

- **[Quickstart Tutorial](https://taserjs.dev/docs/tutorials/quickstart)**: Scaffold and run your first API.
- **[Architecture & Lifecycle](https://taserjs.dev/docs/how-it-works/architecture)**: Layouts, routes, state, and the request lifecycle.
- **[Cascading Layouts](https://taserjs.dev/docs/guides/pipeline/layouts)** & **[Reusable Middleware](https://taserjs.dev/docs/guides/pipeline/middlewares)**: Cascading state, scoped middleware, and compile-time preconditions.
- **[Typed Client](https://taserjs.dev/docs/guides/client/typed-client)**: Inference, path conventions, and response typing.
- **[Deployments](https://taserjs.dev/docs/guides/deployment-and-testing/deployment)**: Nitro presets for every major runtime.
- **[CLI & Config](https://taserjs.dev/docs/reference/config)**: `taser generate`, scaffolding, and CI typechecking.

---

## Community & Support

Contributions, bug reports, and ideas are welcome via [GitHub Issues](https://github.com/taserjs/taserjs/issues), [Discussions](https://github.com/taserjs/taserjs/discussions), and [Discord](https://discord.gg/Q3AQUBKqt).

<table>
  <tr>
    <td align="center" width="100">
      <a href="https://github.com/tzsk">
        <img src="https://github.com/tzsk.png" width="76" height="76" alt="Kazi Ahmed" />
      </a>
    </td>
    <td>
      <strong>Kazi Ahmed</strong> · <em>Creator &amp; Maintainer</em><br />
      <a href="https://github.com/tzsk">GitHub</a> ·
      <a href="https://x.com/KaziAhmedDev">X (@KaziAhmedDev)</a> ·
      <a href="https://github.com/sponsors/tzsk">Sponsor on GitHub</a>
    </td>
  </tr>
</table>

[ISC License](LICENSE) · Copyright (c) 2026, [Kazi Ahmed](https://github.com/tzsk) & Taser.js contributors.
