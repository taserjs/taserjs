# Basic Taser.js Application

The reference application for Taser.js. It exists to keep the documentation honest: every pattern the
docs describe is implemented here, and `pnpm typecheck` fails if a documented API drifts.

## Structure

- `src/context.ts` — per-request context (`requestId`).
- `src/taser.ts` — the `defineTaser()` application definition.
- `src/services/` — domain logic over plain values, callable from a route, a job, or a test.
  - `reports.ts` — builds a report artifact; `admin/reports.post.ts` only translates HTTP into it.
- `src/middleware/` — one decision per file:
  - `auth.ts` — unscoped guard, because a layout cannot mount middleware scoped to its own branch.
  - `plan.ts` — branch-scoped to `/admin/*`, mounted per route rather than per branch.
  - `storage.ts` — declares its precondition with `.requires<>()` and provides a `storage` service.
- `src/routes/`:
  - `$.ts` — root layout that cascades an app-wide `state` patch and validates a query schema
    (`.query()` on a layout narrows `req.query` for every child route).
  - `_auth.ts`, `_auth/` — pathless group that adds no URL segment.
    - `_auth/profiles.post.ts` — create a resource from a `"form"` body (`POST /profiles`).
    - `_auth/sessions/$id.get.ts` — item under a collection (`GET /sessions/:id`).
    - `_auth/items/index.get.ts`, `_auth/items/$id.ts`, `_auth/items/$id/index.get.ts` — nested layout
      under the pathless group, with a dynamic param.
  - `admin.ts`, `admin/reports.post.ts` — cascading auth layout plus the tutorial's terminal route, which
    delegates to `services/reports.ts`.
  - `avatars.post.ts` — file upload using the `"form"` body mode.
  - `secure.ts`, `secure/ping.get.ts` — JWKS-guarded branch.
  - `users.get.ts` — collection endpoint.
  - `posts.{-$category}.get.ts` — optional path parameter.
  - `files.$.get.ts` — catch-all splat.
  - `[.well-known].get.ts` — escaped literal dot in a path segment.
- `src/docs-contract.test.ts` — asserts the status codes and envelopes the docs promise.
- `src/api.ts` — typed client wired to the generated manifest.

Route URLs follow the resource conventions in the docs: plural collections, items nested under them,
verbs left to the HTTP method.

## Scripts

| Script           | What it does                                               |
| :--------------- | :--------------------------------------------------------- |
| `pnpm dev`       | Vite dev server with HMR over `src/routes/`.               |
| `pnpm build`     | Production build into `dist/`.                             |
| `pnpm start`     | Run the built server (`node dist/serve.mjs`).              |
| `pnpm typecheck` | Regenerate the manifest, then `tsc --noEmit`.              |
| `pnpm test`      | Regenerate the manifest, then run the docs-contract tests. |

## Why this app is typechecked in CI

Documentation bugs slipped through in the past because no example compiled the snippet that contained
them:

1. `middleware("/admin", ...)` instead of `middleware("/admin/*", ...)` — `plan.ts` is scoped to
   `"/admin/*"` and mounted by `admin/reports.post.ts`.
2. `.body(schema, "multipart")` — not a member of `BodyMode`; `avatars.post.ts` uses `"form"` instead.
3. `jwk({ jwks_uri })` without the required `alg` allow-list — `secure.ts` passes `alg: ["RS256"]`.
4. `middleware("/admin/*", ...)` mounted by `src/routes/admin.ts` — circular layout type (`TS2502`);
   `auth.ts` stays unscoped for that reason.

Cases 1–4 are compiled here, so the root `pnpm typecheck` catches a regression.

Two further claims are **not** covered by this app, because they are scanner and layout behaviours
rather than type errors:

- Breakout placement (`admin/health_.get.ts` does not skip `admin.ts`; the underscore belongs on
  `admin_/`). Covered by `packages/cli/tests/generator.test.ts`.
- `.headers(schema)` does not exist; `req.headers` is a raw Web `Headers`. A real middleware using it
  (`withStorage`) declares its precondition with `.requires<>()` instead.
