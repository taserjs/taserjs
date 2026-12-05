# Basic Taser.js Application

The reference application for Taser.js. It exists to keep the documentation honest: every pattern the
docs describe is implemented here, and `pnpm typecheck` fails if a documented API drifts.

## Structure

- `src/context.ts` — per-request context (`requestId`).
- `src/taser.ts` — the `defineTaser()` application definition.
- `src/middleware/require-active.ts` — branch-scoped middleware bound to `/admin/*`.
- `src/routes/`:
  - `$.ts` — root layout with CORS and a validated query schema.
  - `_auth.ts`, `_auth/` — pathless layout group that does not add a URL segment.
  - `admin.ts`, `admin/reports.post.ts` — cascading auth layout plus the tutorial's terminal route.
  - `avatars.post.ts` — file upload using the `"form"` body mode.
  - `secure.ts`, `secure/ping.get.ts` — JWKS-guarded branch.
  - `users.get.ts`, `users/$id.get.ts` — static and dynamic routes.
  - `posts.{-$category}.get.ts` — optional path parameter.
  - `files.$.get.ts` — catch-all splat.
  - `[.well-known].get.ts` — escaped literal dot in a path segment.
- `src/docs-contract.test.ts` — asserts the status codes and envelopes the docs promise.
- `src/api.ts` — typed client wired to the generated manifest.

## Scripts

| Script | What it does |
| :--- | :--- |
| `pnpm dev` | Vite dev server with HMR over `src/routes/`. |
| `pnpm build` | Production build into `dist/`. |
| `pnpm start` | Run the built server (`node dist/serve.mjs`). |
| `pnpm typecheck` | Regenerate the manifest, then `tsc --noEmit`. |
| `pnpm test` | Regenerate the manifest, then run the docs-contract tests. |

## Why this app is typechecked in CI

Three documentation bugs slipped through in the past because no example compiled the snippet that
contained them:

1. `middleware("/admin", ...)` instead of `middleware("/admin/*", ...)`
2. `.body(schema, "multipart")` — not a member of `BodyMode`
3. `jwk({ jwks_uri })` without the required `alg` allow-list

Each is now represented by a real file here, so the root `pnpm typecheck` catches a regression.
