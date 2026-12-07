# Route Files, Layouts & Placement

Read when creating or naming a route file, choosing between a branch layout, a pathless group and a
breakout route, or checking how a filename maps to a URL.

For the decision about _which_ resource URL to expose, read [structure.md](structure.md) first. This
page covers how a chosen URL becomes a file.

---

## 1. File Naming & URL Mapping

A route file ends in `.<verb>.ts` (or `.tsx`). Its path from `routesDir` sets the URL, and its default
export builds the endpoint from a literal path string that must match.

| File (`src/routes/…`)       | URL                     | Access                                        |
| :-------------------------- | :---------------------- | :-------------------------------------------- |
| `index.get.ts`              | `GET /`                 | —                                             |
| `reports.get.ts`            | `GET /reports`          | —                                             |
| `reports/index.get.ts`      | `GET /reports`          | Same as above; defining both is a collision   |
| `reports/$id.get.ts`        | `GET /reports/:id`      | `req.params.id`                               |
| `posts/{-$category}.get.ts` | `GET /posts/:category?` | `req.params.category` (`string \| undefined`) |
| `files/$.get.ts`            | `GET /files/*`          | `req.params._splat`                           |
| `sitemap[.]xml.get.ts`      | `GET /sitemap.xml`      | Escaped literal dot                           |
| `[_]health.get.ts`          | `GET /_health`          | Escaped literal underscore                    |

Dots and slashes are equivalent: `reports.$id.get.ts` and `reports/$id.get.ts` define the same endpoint.
`[index].get.ts` serves `/index`, while `index.get.ts` serves `/`.

**Supported verbs**: `.get`, `.post`, `.put`, `.patch`, `.delete`, `.options`, `.query`, `.any`, `.all`.
There is no `.head.ts` — Hono answers `HEAD` from the matching `GET`.

**Ignored files**: any path segment starting with `-` is invisible to the scanner. Use it for
co-located helpers and middleware: `reports/-guards.ts`, `-utils/format.ts`.

```ts title="src/routes/reports/$id.get.ts"
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t.get("/reports/:id").handler(({ req }) => json({ id: req.params.id }));
```

The literal path is the compile-time anchor linking the file to its manifest entry. Never hand-maintain
it: create the empty file while `pnpm dev` runs and the CLI scaffolds the matching verb and path, or run
`taser generate` and fix what it reports.

---

## 2. Multi-Method Files

One path, several verbs, one file — use it for webhook endpoints and proxies where the verbs share a
handler body.

```ts title="src/routes/webhooks/stripe.any.ts"
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t.any("/webhooks/stripe", ["GET", "POST"]).handler(({ req }) => {
  if (req.method === "GET") return json({ status: "webhook endpoint active" });
  return json({ received: true }, { status: 202 });
});
```

`t.all(path)` matches every verb and belongs on a subtree fallback (`proxy/$.all.ts`, which declares
`"/proxy/*"`), not as a stand-in for `t.any()`. Both produce terminal routes with their own
`.handler()`; for per-branch logic with cascading `state`, use a layout.

Prefer separate `.get.ts` / `.post.ts` files for a REST resource: the typed client and `.returns()`
contracts work one method at a time, and a resource's verbs rarely share a body.

---

## 3. Layouts

A layout runs middleware once for a URL subtree. Any file without a verb suffix is a layout, and its
builder ID is `"/<segment>/*"`.

| File                       | Layout ID           | Wraps                                  |
| :------------------------- | :------------------ | :------------------------------------- |
| `$.ts`                     | `/*`                | Every route in the app                 |
| `admin.ts` or `admin/$.ts` | `/admin/*`          | `/admin` and all its descendants       |
| `admin/billing.ts`         | `/admin/billing/*`  | Everything under `/admin/billing`      |
| `_authenticated.ts`        | `/_authenticated/*` | Its subtree, with no URL segment added |
| `orgs/$orgId.ts`           | `/orgs/:orgId/*`    | Everything under one org               |

```ts title="src/routes/admin.ts"
import { t } from "@taserjs/router";
import { unauthorized } from "@taserjs/router/reply";

import { requireUser } from "../middleware/auth.js";

export default t.layout("/admin/*").use(requireUser);
```

Execution runs outermost to innermost, and each layer sees the `state` its ancestors set. A layout can
also validate inputs, which then merge into `req` for every child route:

```ts title="src/routes/orgs/$orgId.ts"
import { t } from "@taserjs/router";
import { z } from "zod";

export default t
  .layout("/orgs/:orgId/*")
  .params(z.object({ orgId: z.string().uuid() }))
  .use(async ({ req, ctx }, next) => {
    const org = await ctx.db.findOrg(req.params.orgId);
    return next({ org });
  });
```

Sibling (`admin.ts`) and nested (`admin/$.ts`) layouts describe the same branch — pick one; defining
both is a generation error.

---

## 4. Pathless Groups

Prefix a segment with `_` to keep it out of the URL. `_auth.ts` wraps `/_auth/*`, and every folder named
`_auth/` inherits it — including one that has no sibling layout file of its own:

```text
src/routes/
├── _auth.ts                    t.layout("/_auth/*")
└── _auth/
    ├── profiles.post.ts        POST /profiles      inherits /_auth/*
    ├── sessions/$id.get.ts     GET  /sessions/:id  inherits /_auth/*
    └── items/
        ├── index.get.ts        GET  /items         inherits /_auth/*
        └── $id.ts              t.layout("/_auth/items/:id/*")
```

Reach for a pathless group when the guard is about _who is calling_ and the routes do not share a
URL prefix — `/me`, `/sessions`, `/notifications` all behind one session check. When the routes already
share a prefix, a normal branch layout is simpler.

---

## 5. Breakout Routes

A trailing `_` on a segment skips **the layout registered at that segment**, while keeping the URL text.
Skipping a layout also skips every layout below it, since those are its descendants. Ancestors above the
skipped segment still run.

Verified chains, read from a generated `routes.gen.ts`:

| File                           | URL                         | Layouts              | Effect                                    |
| :----------------------------- | :-------------------------- | :------------------- | :---------------------------------------- |
| `admin/reports.post.ts`        | `POST /admin/reports`       | `["/*", "/admin/*"]` | Normal                                    |
| `admin_/status.get.ts`         | `GET /admin/status`         | `["/*"]`             | Skips `admin.ts`                          |
| `admin_.health.get.ts`         | `GET /admin/health`         | `["/*"]`             | Same chain, spelled flat                  |
| `admin/health_.get.ts`         | `GET /admin/health`         | `["/*", "/admin/*"]` | **No effect** — no `health` layout exists |
| `health_.get.ts`               | `GET /health`               | `[]`                 | Skips the root layout too                 |
| `tasks/$id_.complete.patch.ts` | `PATCH /tasks/:id/complete` | `["/*", "/tasks/*"]` | Skips `tasks/$id.ts`, keeps `tasks.ts`    |

```ts title="src/routes/admin_/status.get.ts"
import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

// Public probe that must answer without an admin token.
export default t.get("/admin/status").handler(() => ok({ status: "ok" }));
```

The underscore must name a segment that actually has a layout, which is why the two rows above behave so
differently: `admin/health_` targets a nonexistent `health` layout and silently does nothing, while
`admin_/` targets the real `admin` layout and drops it.

Three rules keep this honest:

- **Verify the chain, do not assume it.** After adding a breakout, regenerate and read `layouts` for
  that entry in `routes.gen.ts` — it is the compiler's own answer.
- **Breakouts are the exception, not the layout tool.** One endpoint escaping a guarded branch is a
  legitimate probe or a public webhook. Many breakouts under one prefix means the branch boundary is
  wrong: move the public routes to their own prefix instead.
- **Layouts cannot break out.** A layout file ending in `_` is a generation error; use a pathless group
  for parallel chains.

### How this differs from TanStack Router

Taser borrows TanStack's `segment_` spelling but binds it to an explicit `LayoutTree` key, so the two
differ on leaf segments. Running TanStack's own generator over the same filenames:

| File                      | TanStack Router                     | Taser.js                                      |
| :------------------------ | :---------------------------------- | :-------------------------------------------- |
| `admin/health_.tsx`       | parent `admin`, id `/health_`       | keeps `admin.ts` (no `health` layout to drop) |
| `admin_/health.tsx`       | parent `root`, path `/admin/health` | same URL, `admin.ts` skipped                  |
| `posts_.$id.preview.tsx`  | parent `root` — drops `posts.tsx`   | same                                          |
| `tasks/$id_.complete.tsx` | drops `tasks/$id.tsx`               | same                                          |

So on **leaf** segments TanStack's `_` still detaches the route from the parent, because the parent is
whatever route _id_ matches the remaining prefix. Taser instead requires a layout at the exact skipped
segment, which is why `admin/health_.get.ts` is inert here but would break out in TanStack. Both agree
on the mid-segment and directory forms (`posts_.…`, `tasks/$id_.…`).

---

## 6. Collisions

`taser generate` fails with a named collision instead of picking a winner:

| Message                                                                               | Cause                                                                       |
| :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------- |
| `Route collision detected: Method and path "GET /users" is defined in multiple files` | Two files map to one endpoint, e.g. `users.get.ts` and `users/index.get.ts` |
| `Sibling layout collision: admin.ts and admin/$.ts both target /admin/*`              | Both layout spellings for one branch                                        |
| `Invalid layout file … trailing underscores`                                          | Breakout syntax used on a layout                                            |
| `Route path mismatch`                                                                 | The literal path string disagrees with the file's location                  |

---

## Verify

1. `taser generate` reports no collisions or mismatches.
2. `tsc --noEmit` passes — layout IDs are `LayoutTree` keys, and every `.use()` mount is branch-legal.
3. `routes.gen.ts` shows the `layouts` array you expected for each new route, including breakouts.
4. `curl -i` each new path returns the intended status, and `curl -i` on a wrong method returns `404`
   or `405`, not a handler response.
