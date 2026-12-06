# Migration Playbook

Read when adopting Taser.js in an existing Express, Fastify, Hono, or Next.js codebase, incrementally or
as a full rewrite.

The path is always the same: keep the legacy server, put Taser in front of it, move endpoints one at a
time, then delete the legacy entry. No big-bang cutover, no downtime.

---

## 1. Host Pass-Through

Rename nothing; instead, export your existing app as the default export from the host entry the plugin
looks for:

| Runtime   | File                 | Hosts                       |
| :-------- | :------------------- | :-------------------------- |
| Node HTTP | `src/server.node.ts` | Express, Fastify            |
| Web Fetch | `src/server.ts`      | Hono, Elysia, plain `fetch` |

```text
Request ──► Taser routes ── match ──► Taser handler
                  │
                  └── no match ──► Host app ──► legacy handler / host 404
```

```ts title="src/server.node.ts (Express)"
import express from "express";

const app = express();
app.use(express.json());

app.get("/legacy/users", (_req, res) => res.json({ legacy: true }));

export default app;
```

```ts title="src/server.node.ts (Fastify)"
import Fastify from "fastify";

const app = Fastify();
app.get("/legacy/users", async () => ({ legacy: true }));

await app.ready();

export default app.routing;
```

Taser's plugin resolves the host's request listener itself (a function, or an object exposing `routing`
as Fastify does). Export the app; do not wrap it.

Scaffold this directly with `pnpm create taserjs@latest my-app --host express -y`
(`express | fastify | hono | elysia`).

---

## 2. Keep Both Running

1. Leave every legacy route untouched.
2. Build all **new** endpoints under `routes/` so they get file-based URLs, schema validation, and client
   inference from day one.
3. Move existing endpoints one at a time, URL by URL. Taser wins on any path it defines; the rest falls
   through, so a half-migrated app is a working app.
4. Delete the host entry when the last legacy route is gone, and uninstall the legacy framework.

---

## 3. Concept Mapping

| Express / Fastify            | Taser.js                                                                       |
| :--------------------------- | :----------------------------------------------------------------------------- |
| `app.use("/admin", auth)`    | `src/routes/admin.ts` → `t.layout("/admin/*")`                                 |
| `req.user = user`            | `return next({ user })` → `state.user`                                         |
| `req.params.id`              | `.params(schema)` → `req.params.id`                                            |
| `req.query.page`             | `.query(schema)` → `req.query.page`                                            |
| `req.body`                   | `.body(schema)` → `req.body`                                                   |
| `res.status(201).json(data)` | `return created(data)`                                                         |
| `res.status(404).json({…})`  | `return notFound({…})`                                                         |
| `app.use(errorHandler)`      | `defineTaser().onError(...)`, plus layout `try/catch` for validation envelopes |
| `app.get("/users/:id", h)`   | `src/routes/users/$id.get.ts`                                                  |

---

## 4. Recipes

### Express handler → route

```ts
// Before
app.post("/users", async (req, res) => {
  const { email, name } = req.body;
  if (!email) return res.status(400).json({ error: "Email required" });
  const user = await db.users.create({ email, name });
  return res.status(201).json(user);
});
```

```ts title="src/routes/users.post.ts"
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

export default t
  .post("/users")
  .body(z.object({ email: z.string().email(), name: z.string().min(1) }))
  .returns({ 201: z.object({ id: z.string(), email: z.string(), name: z.string() }) })
  .handler(async ({ req, ctx }) => created(await ctx.db.users.create(req.body)));
```

The hand-written `if (!email) → 400` disappears: the schema rejects it with `422` before the handler
runs. Do not reproduce manual validation alongside a schema.

### Express middleware → Taser middleware

```ts
// Before
function auth(req, res, next) {
  const token = req.headers["authorization"];
  if (!token) return res.status(401).send("Unauthorized");
  req.user = verifyToken(token);
  next();
}
```

```ts title="src/middleware/auth.ts"
import { middleware } from "@taserjs/router";
import { unauthorized } from "@taserjs/router/reply";

export const auth = middleware(async ({ req }, next) => {
  const token = req.headers.get("authorization");
  if (!token) return unauthorized({ message: "Unauthorized" });
  return next({ user: verifyToken(token) });
});
```

### Hono handler → route

```ts
// Before
app.get("/items/:id", async (c) => {
  const item = await getItem(c.req.param("id"));
  return item ? c.json(item) : c.json({ message: "Not found" }, 404);
});
```

```ts title="src/routes/items/$id.get.ts"
import { t } from "@taserjs/router";
import { notFound, ok } from "@taserjs/router/reply";
import { z } from "zod";

export default t
  .get("/items/:id")
  .params(z.object({ id: z.string() }))
  .handler(async ({ req, ctx }) => {
    const item = await ctx.db.getItem(req.params.id);
    return item ? ok(item) : notFound({ message: "Not found" });
  });
```

### Next.js Route Handler → route

```ts
// Before: src/app/api/users/[id]/route.ts
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  return Response.json({ id: params.id });
}
```

```ts title="src/server/routes/users/$id.get.ts"
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t.get("/users/:id").handler(({ req }) => json({ id: req.params.id }));
```

---

## 5. Migrating Guards

The riskiest translation is auth, because a misplaced guard fails open. After each move:

1. `taser generate && tsc --noEmit` — branch-scoped middleware mounted outside its branch is a compile
   error, which is the whole point.
2. Diff the protected URL set: hit every migrated path without credentials and expect `401`.
3. Keep the guard on the layout that owns the prefix, not on each route. Copy-pasting `.use(auth)` onto
   ten routes is how the eleventh ships unprotected.

---

## Verify

1. `pnpm dev` serves migrated paths from `routes/` and legacy paths from the host.
2. `curl -i` each migrated path without credentials returns `401`, with credentials returns `2xx`.
3. `rg "app\.(get|post|put|patch|delete)\(" src` shows only the shrinking host file.
4. After the last migration, deleting the host entry leaves every route still answering.
