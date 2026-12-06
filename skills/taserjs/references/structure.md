# Structure, Resource URLs & Atomic Middleware

Read when planning a route tree, naming an endpoint, deciding whether a check belongs in a handler,
a middleware, or a service, or deciding whether splitting a file is worth it.

Two decisions produce most of the quality in a Taser.js API, and both are made before the handler is
written: the **URL is a resource**, and each **request-lifecycle check** lives at the layer that owns
it. The third decision is restraint — splitting for its own sake produces an API nobody can read.

---

## 1. The Layering Model

Four layers, one job each. A file's folder tells you which layer it is in.

| Layer          | Lives in                             | Owns                                                                                                                       | Never contains                                                    |
| :------------- | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------- |
| **Route**      | `routes/**/*.<verb>.ts`              | HTTP translation: validate input, call a service or middleware-provided facet, pick a status                               | Business rules, multi-step domain logic, retry/pagination loops   |
| **Middleware** | `routes/**` inline, or `middleware/` | Request-lifecycle decisions: authenticate, authorize, load the parent resource, parse shared input, transform the response | Domain rules that would be identical outside HTTP                 |
| **Service**    | `services/`                          | Pure domain logic and persistence over `ctx` clients                                                                       | Reading `req`, building `Response` objects, knowing the URL shape |
| **Context**    | `context.ts`                         | Boot singletons and per-request metadata                                                                                   | Anything branch-specific                                          |

A handler reads as a short translation, in this order: guard (middleware) → validation (schemas) →
delegate (service) → reply (helper). When a handler starts containing `if` branches about _who is
calling_, that check belongs in a middleware. When it starts containing loops or multi-step domain
rules, that belongs in a service.

```ts title="src/routes/admin/reports/$id.delete.ts"
import { t } from "@taserjs/router";
import { noContent, notFound } from "@taserjs/router/reply";
import { z } from "zod";

import { removeReport } from "../../../services/reports.js";

export default t
  .delete("/admin/reports/:id")
  .params(z.object({ id: z.string().uuid() }))
  .handler(async ({ req, ctx }) => {
    const removed = await removeReport(ctx.db, req.params.id);
    return removed ? noContent() : notFound({ message: "Report not found" });
  });
```

Auth lives in the `admin.ts` layout, ownership lives in the service, and the handler is three lines.

---

## 2. Design the URL as a Resource

The URL names a thing; the HTTP method names the action. That single rule removes most of the
endpoint-naming ambiguity, and it makes the typed client read like a data structure
(`api.admin.reports._id.$patch(...)`).

Rules that hold for every route:

- **Plural nouns** for collections: `/reports`, `/sessions`, `/users`.
- **kebab-case, lowercase** segments: `/audit-events`, not `/auditEvents`.
- **Nest only for ownership**, and stop at two levels: `/users/:id/sessions` is ownership;
  `/users/:id/sessions/:sessionId/events` is time to promote `events` to its own top-level resource.
- **The item lives under its collection**: `/reports/:id`, never `/report/:id` or `/reports/:id/detail`.
- **Filters, sorting, and pagination are query parameters**, not path segments:
  `/reports?status=draft&page=2&limit=20`.
- **IDs are opaque**: the schema validates shape (`uuid`, `min(1)`), never meaning.
- **Content negotiation stays in headers**, not the path (`Accept: text/csv`, not `/reports.csv`).

| Need                             | Endpoint                                  |
| :------------------------------- | :---------------------------------------- |
| List a collection                | `GET /reports`                            |
| Create into a collection         | `POST /reports` → `201` + `Location`      |
| Read one item                    | `GET /reports/:id`                        |
| Replace / partial-update an item | `PUT /reports/:id` / `PATCH /reports/:id` |
| Delete an item                   | `DELETE /reports/:id` → `204`             |
| Sub-resource owned by an item    | `GET /reports/:id/downloads`              |
| The caller's own view            | `GET /me`, `PATCH /me`                    |
| Liveness / readiness             | `GET /health`, `GET /admin/health`        |

**RPC verbs in the path are the smell.** `POST /createReport`, `GET /getUser?id=1`, and
`POST /users/:id/delete` each break one rule above. When an operation genuinely is not a CRUD verb —
publish, retry, rotate, reconcile — model the _effect_ as a sub-resource first
(`POST /reports/:id/publications`), and only fall back to a verb segment when the domain has no noun
for it. Mark that one route with a comment explaining the exception.

Status codes follow the resource, not the framework mood: `201` with the created body on create,
`204` on delete, `400` for a malformed request, `401` unauthenticated, `403` authenticated but not
allowed, `404` for a missing item _and_ for a missing route, `409` for a uniqueness or state
conflict, `422` for schema-valid-but-rejected input, `428`/`412` for preconditions you actually check.

---

## 3. Map the URL onto Files

One file per endpoint, under the folder that spells the URL prefix:

```text
src/routes/
├── $.ts                            /*            root layout
├── health_.get.ts                  GET /health   breakout (skips the root layout)
├── _auth.ts                        /_auth/*      pathless: guard, no URL segment
├── _auth/
│   ├── profiles.post.ts            POST /profiles
│   ├── sessions/
│   │   └── $id.delete.ts           DELETE /sessions/:id
│   └── items/                      folder only — still inherits /_auth/*
│       ├── index.get.ts            GET /items
│       └── $id.ts                  /_auth/items/:id/*   nested layout
├── admin.ts                        /admin/*      branch layout: role + storage
├── admin/
│   ├── reports.get.ts              GET /admin/reports
│   ├── reports.post.ts             POST /admin/reports
│   └── reports/
│       ├── $id.get.ts              GET /admin/reports/:id
│       ├── $id.patch.ts            PATCH /admin/reports/:id
│       └── $id.delete.ts           DELETE /admin/reports/:id
└── admin_/
    └── health.get.ts               GET /admin/health   breakout (skips the admin layout)
```

Every file under a `_`-prefixed folder inherits that group's layout, even when the folder has no
matching `_auth.ts` sibling of its own.

Three placement tools, each with one trigger:

| Trigger                                                                    | Tool                                                                                         |
| :------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| Every endpoint under a URL prefix needs the same check or the same `state` | **Branch layout** — `admin.ts` → `t.layout("/admin/*")`                                      |
| A group of endpoints shares a guard but the URL must not grow a segment    | **Pathless layout** — `_authenticated.ts` → `t.layout("/_authenticated/*")`                  |
| Exactly one endpoint under a guarded prefix must stay open                 | **Breakout** — `admin_/health.get.ts` serves `/admin/health` with the `admin` layout skipped |

**Breakout syntax is per segment.** The trailing `_` goes on the _segment whose layout you skip_, and
the segment keeps its URL text. Skipping a layout also skips every layout below it:

- `src/routes/admin_/status.get.ts` → `GET /admin/status`, layouts `["/*"]` — the `admin` layout is skipped.
- `src/routes/admin_.health.get.ts` → same chain, spelled flat.
- `src/routes/health_.get.ts` → `GET /health` with an **empty** layout chain, including the root `$.ts`.
- `src/routes/tasks/$id_.complete.patch.ts` → skips `tasks/$id.ts` but keeps `tasks.ts`.

The underscore must name a segment that actually has a layout. `admin/health_.get.ts` does **not** skip
`admin.ts`: it targets a `health` layout that does not exist, so the route still runs under `admin/*`.
Breakouts are route-only; a layout file ending in `_` is a generation error.

This is where Taser diverges from TanStack Router, which detaches on the leaf too: in TanStack,
`admin/health_.tsx` gets parent `root` and drops `admin`'s layout, while in Taser it keeps `admin.ts`
because no `health` layout exists to drop. Both agree on the directory and mid-segment forms
(`posts_.…`, `tasks/$id_.…`).

After adding or moving files, regenerate and read the chain the compiler actually built — every route
entry in `routes.gen.ts` lists its `layouts`, which is the authoritative answer:

```bash
taser generate
```

```ts title="src/.taserjs/routes.gen.ts (generated excerpt)"
"/admin/health": { GET: { layouts: ["/*"], route: route_5 } },      // breakout: admin skipped
"/admin/reports": { POST: { layouts: ["/*", "/admin/*"], route: route_6 } },
```

---

## 4. Move Pre-Checks into Atomic Middleware

Route handlers should not accumulate checks. A guard, a pre-check, or a "load the parent then reject
if missing" step is a middleware, and it stays **atomic**: one decision, one short-circuit reply, one
value forwarded.

Decide the layer in this order, and stop at the first line that answers the question:

1. **Inline middleware in the route** — the default for a check only this endpoint needs.
2. **A `middleware()` unit** — when a second endpoint needs the same check, when the check encodes a
   security boundary, or when inlining it pushes the handler past a screen.
3. **A layout** — when every endpoint in the branch needs it; mount it once instead of repeating
   `.use()` on each route.
4. **A service** — when the rule is domain logic that would be identical outside HTTP.

```ts title="src/routes/admin/reports.post.ts"
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

import { requirePaidPlan } from "../../middleware/plan.js";
import { createReport } from "../../services/reports.js";

export default t
  .post("/admin/reports")
  .use(requirePaidPlan) // route-scoped pre-check; auth arrived from admin.ts
  .body(z.object({ title: z.string().min(3), format: z.enum(["csv", "pdf"]).default("pdf") }))
  .handler(async ({ req, ctx, state, storage }) => {
    const report = await createReport(storage, ctx.requestId, req.body);
    return created({ ...report, by: state.user.id });
  });
```

The handler translates and nothing else: `state.user` was cascaded by the layout's guard, `storage` was
provided by the layout, `req.body` was validated by the schema, and the domain work lives in the service.

Pick the middleware flavour by what it needs, not by where it lives:

| Middleware needs                          | Shape                                                                               |
| :---------------------------------------- | :---------------------------------------------------------------------------------- |
| Only `req` / `ctx`                        | `middleware(async ({ req }, next) => …)` — portable, mount anywhere                 |
| `state` from one branch                   | `middleware("/admin/*", async ({ state }, next) => …)` — `tsc` rejects other mounts |
| `state` from several branches             | `middleware().requires<{ state: { user: { id: string } } }>()…`                     |
| Shared input parsing                      | `middleware().query(schema)` / `.params(schema)` / `.body(schema)`                  |
| A live helper for downstream handlers     | `return next.provide({ storage })`                                                  |
| Serializable data for downstream handlers | `return next({ user })`                                                             |

A branch-scoped middleware is typed against its **layout** branch, whose params are only `_splat`.
A guard that loads `/admin/reports/:id` must declare the param itself (`.params(schema)`) or require it
structurally (`.requires<{ params: { id: string } }>()`) — reading `req.params.id` on a
`middleware("/admin/*", …)` is a type error.

One constraint shapes where code goes:

- **A branch-scoped middleware cannot be mounted by the layout that defines its own branch.** Writing
  `middleware("/admin/*")` and mounting it in `src/routes/admin.ts` makes the layout's type depend on
  itself; `tsc` reports `TS2502` / `TS7022`. Keep the guard unscoped, cascade `state` explicitly, and
  let consumers declare what they need with `.requires<>()`.

---

## 5. Balance: Spend the Duplication Budget

Fragmentation is the failure mode on the other side of this page. Four one-line middlewares chained
in front of a handler hide the answer to "is this endpoint authenticated?" across four files.

Work to this budget:

- **First occurrence** — inline where it is used. No file, no export.
- **Second occurrence** — notice it. Extract only if the logic encodes a security boundary (auth,
  ownership, tenancy, rate limit), because divergent copies of a security check are a vulnerability,
  not a style problem.
- **Third occurrence** — extract. That is the signal the rule is shared, and by then the shape is
  known.

Then check the result against these smells:

- Every middleware is its own file, most mounted on exactly one route.
- A middleware whose only job is to set a boolean a later middleware reads.
- Schemas in a separate module that exactly one route imports.
- A `utils/` or `helpers/` folder holding a single export.
- A "save" or "delete" route whose URL mirrors the function name instead of the resource.
- A pathless group that contains one route.

Each of those costs a hop on every future read. When two of them appear in the same branch, collapse
them back into the route or the layout and revisit only when a third caller shows up.

The test for a finished tree is a read, not a count: open any one route and its layout, and you should
be able to answer _who may call this, what is validated, and what it writes_ without opening a third
file.

---

## Verify

1. `taser generate && tsc --noEmit` — zero diagnostics, no route collisions, no branch-mount errors.
2. Read `routes.gen.ts` and confirm each guard sits on the branch you intended: breakout routes show
   the shortened `layouts` array.
3. Request the matrix for one resource — `GET` collection, `POST` create, `GET` item, `PATCH` item,
   `DELETE` item, plus one unauthenticated call: expect `200`, `201`, `200`, `200`, `204`, `401`.
4. Grep for the guard's decision (for example `unauthorized(`) and confirm it appears once, in a
   middleware or layout, not in each handler.
