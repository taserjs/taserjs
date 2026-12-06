---
name: taserjs
description: Builds and migrates type-safe REST APIs with Taser.js. Use when scaffolding a Taser project, planning a route tree or resourceful REST URLs, deciding where a guard or pre-check belongs, adding routes, layouts, pathless groups, breakout routes or middleware, validating schemas and response contracts, streaming replies or SSE, connecting typed RPC clients, testing in-process, integrating with Next.js, TanStack Start, React Router, Nuxt, SvelteKit, Vite, or Express/Fastify/Hono/Elysia hosts, deploying with Nitro, or migrating existing APIs.
license: ISC
compatibility: node >= 20.19
---

# Taser.js

Type-safe, file-based REST API framework for TypeScript. Runs standalone on Vite/Nitro or inside fullstack frameworks (Next.js, TanStack Start, React Router, Nuxt, SvelteKit, Vite SPA) and host servers (Express, Fastify, Hono, Elysia).

## Build Workflow

Follow these steps in sequence. Each step ends on a checkable completion criterion.

1. **Scaffold or detect project**:
   - New project: `pnpm create taserjs@latest <name> --framework none --preset node-server --validator zod -y`.
   - Existing project: confirm `taserjs.config.ts`, `${serverDir}/taser.ts`, and the framework plugin entry exist.
   - _Criterion_: `taserjs.config.ts` resolves `serverDir` and `routesDir`.

2. **Plan the route tree before writing files**: name resources, list the endpoints each one needs, and
   assign every guard to a layer (layout, middleware, or service).
   - _Criterion_: every planned endpoint maps to one file path and one resource URL, following
     [structure.md](references/structure.md).

3. **Generate the route manifest**: run `npx @taserjs/cli generate` (or start `pnpm dev`).
   - _Criterion_: `${serverDir}/.taserjs/routes.gen.ts` exists and exports `app` and `routeManifest`.

4. **Write routes, layouts, and middleware**: verb endpoints (`.get.ts`, `.post.ts`), layouts (`$.ts`,
   `admin.ts`, `_group.ts`), extracted middleware in `middleware/`.
   - Apply phased builder order: middleware, then contract schemas, then the terminal handler.
   - _Criterion_: each route's builder verb and path match its filename; layout IDs end with `/*`.

5. **Typecheck and verify contracts**: run `npx tsc --noEmit`.
   - _Criterion_: zero TypeScript diagnostics, including `.returns()` contracts and branch-scoped
     middleware mounts.

6. **Run and smoke test**: start `pnpm dev` or drive the compiled app in-process with `app.request(path, init)` (string path) or `app.fetch(request)` (Web `Request`).
   - Smoke test with `curl -i http://localhost:3000/<route>`.
   - _Criterion_: endpoints return the intended status and payload; invalid input returns `422`;
     guarded branches return `401`/`403` without credentials.

## Task Router

When the request matches a branch, read its reference.

| When you need to...                                                                                               | Read                                                                             |
| :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- |
| Plan a route tree, name resource URLs, place guards, decide when to extract or inline, avoid fragmentation        | [references/structure.md](references/structure.md)                               |
| Name route files, define parameters, optional segments, splats, layouts, pathless groups, breakout routes         | [references/routes.md](references/routes.md)                                     |
| Validate params, query, or body, declare `.returns()` contracts, send typed replies, map errors and statuses      | [references/validation-and-responses.md](references/validation-and-responses.md) |
| Define boot/request context, author layouts, cascade `state`, provide services, mount built-in middleware         | [references/context-and-middleware.md](references/context-and-middleware.md)     |
| Return Web streams, binary buffers, blobs, or Server-Sent Events (SSE)                                            | [references/streaming.md](references/streaming.md)                               |
| Call routes from a frontend or test suite with typed RPC (`@taserjs/client`), upload `FormData`                   | [references/client.md](references/client.md)                                     |
| Mount Taser in Next.js, TanStack Start, React Router, Nuxt, SvelteKit, Vite SPA, Express, Fastify, Hono, Elysia   | [references/integrations.md](references/integrations.md)                         |
| Build for production, configure Nitro presets (`node-server`, `cloudflare-module`, `vercel`), write start scripts | [references/deployment.md](references/deployment.md)                             |
| Configure a database ORM (Drizzle, Prisma, Kysely), logger (Pino, Winston), or validator (Zod, Valibot, ArkType)  | [references/addons.md](references/addons.md)                                     |
| Test routes in-process with `app.request`/`app.fetch` or `@taserjs/client`, without opening a port                | [references/testing.md](references/testing.md)                                   |
| Scaffold with CLI flags, read generated folder layouts, configure `taserjs.config.ts`, set CI scripts             | [references/project-setup.md](references/project-setup.md)                       |
| Migrate Express, Hono, Fastify, or Next.js codebases incrementally with zero downtime                             | [references/migration.md](references/migration.md)                               |

## Core Rules

1. **The URL is a resource**:
   - Plural nouns, kebab-case segments, items nested under collections (`/reports/:id`).
   - Filters, sort, and pagination are query parameters. Verbs in a path signal a modelling mistake.
   - Status codes follow the resource: `201` create, `204` delete, `404` missing, `409` conflict,
     `422` rejected input.

2. **Checks live in middleware, not handlers**:
   - A guard, pre-check, or parent-resource load is inline middleware on the route when one endpoint
     needs it, a `middleware()` unit when several do, and a layout when a whole branch does.
   - Keep each middleware atomic: one decision, one short-circuit reply, one forwarded value.
   - A service holds domain logic; a handler only translates HTTP into one service call.

3. **Extract at the third occurrence, not the first**:
   - Inline the first copy, extract when a second _security_ boundary appears or a third caller does.
   - Never ship a one-export `utils/` file, a one-use schema module, or a pathless group with one route.
   - A finished tree is readable: one route plus its layout should answer _who may call this, what is
     validated, and what it writes_.

4. **Phased builder lifecycle**:
   - `.use(...)` MUST precede `.params()`, `.query()`, `.body()`, and `.returns()`; the compiler strips
     `.use()` once the contract phase begins.
   - Terminal `.handler(...)` receives `{ req, ctx, state, ...services }`.

5. **Facet split**:
   - `req`: HTTP inputs (`params`, `query`, `headers`, `body`, `method`, `url`, `path`, `raw`).
   - `ctx`: boot and request services from `createContext` (`db`, `logger`, `requestId`).
   - `state`: cascaded serializable values from `next({ key: value })`.
   - `...services`: live helpers injected with `next.provide(...)` (for example `{ cookies }`).

6. **Application definition and manifest**:
   - Export `defineTaser({ ... })` from `${serverDir}/taser.ts`.
   - The manifest is compiled into `${serverDir}/.taserjs/routes.gen.ts`; import `app` from there in host
     entries and tests. Do not instantiate `defineTaser` manually.

## Documentation Map

- **Concise Index**: [`https://taserjs.dev/llms.txt`](https://taserjs.dev/llms.txt)
- **Per-Page Markdown**: `https://taserjs.dev/llms.mdx/docs/<slug>/content.md`, where `<slug>` drops the
  `/docs` prefix — `/docs/guides/api-design` becomes
  `https://taserjs.dev/llms.mdx/docs/guides/api-design/content.md`. The path segment is `content.md`
  (`.md` included); `https://taserjs.dev/docs/<slug>/content.md` is **not** a route.
- **API Design guide**: [`/docs/guides/api-design`](https://taserjs.dev/llms.mdx/docs/guides/api-design/content.md)
  covers the same ground as `references/structure.md` in more depth, with rendered tables and callouts.
- **Full Reference (large, use as a last resort)**: [`https://taserjs.dev/llms-full.txt`](https://taserjs.dev/llms-full.txt)
