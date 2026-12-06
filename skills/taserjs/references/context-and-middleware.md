# Context, Layouts & Middleware

Read when defining boot/request context, authoring or mounting middleware, cascading `state`,
injecting services, or configuring cookies and the built-in middleware suite.

For _where a guard belongs_ in the route tree, read [structure.md](structure.md). This page is the
mechanics of each layer.

---

## 1. Context (`createContext`)

Context holds what every route needs regardless of URL branch. `boot` runs once at startup; `request`
runs per request.

```ts title="src/context.ts"
import { createContext } from "@taserjs/router";

import { createDb } from "./db/index.js";
import { createLogger } from "./logger.js";

export const context = createContext({
  boot: () => ({
    db: createDb(),
    logger: createLogger(),
  }),
  request: (req) => ({
    requestId: req.headers.get("x-request-id") ?? crypto.randomUUID(),
  }),
});
```

```ts title="src/taser.ts"
import { defineTaser } from "@taserjs/router";

import { context } from "./context.js";

export default defineTaser().context(context);
```

Read it as `ctx` in any layout, middleware, or handler. Reserved names are `req`, `ctx`, `state`, and
`context`; `request` must not overwrite a key `boot` already defines.

**What belongs here**: pools, HTTP clients, loggers, parsed config, and universal request metadata.
**What does not**: anything that only exists after an auth check (`state`), or a live helper built for a
branch (`next.provide`).

Validate environment variables in `boot` so a misconfigured deploy fails at startup, not on first use:

```ts title="src/context.ts"
import { z } from "zod";

const env = z
  .object({ DATABASE_URL: z.string().min(1), JWT_SECRET: z.string().min(32) })
  .parse(process.env);

export const context = createContext({ boot: () => ({ env }) });
```

---

## 2. Layouts Are Middleware Mounted by Path

A layout's body is middleware; the file location is the mount point.

```ts title="src/routes/$.ts"
import { t } from "@taserjs/router";
import { cookie } from "@taserjs/router/middleware/cookie";
import { secureHeaders } from "@taserjs/router/middleware/secure-headers";

export default t
  .layout("/*")
  .use(secureHeaders())
  .use(cookie({ secret: process.env.COOKIE_SECRET! }));
```

A layout must return a `Response`: `return next()` to continue, `return next({ ... })` to cascade state,
or a reply helper to short-circuit. Forgetting the `return` hands the handler's response ownership to
nobody and the request hangs.

Keep cross-cutting _infrastructure_ on the root layout (security headers, cookies, CORS, body limits).
Keep _authorization_ on the branch that owns it (`admin.ts`, `_authenticated.ts`) — a guard on the root
layout either protects everything by accident or is bypassed by the next branch added.

---

## 3. Cascading State vs. Provided Services

Two channels, and keeping them apart is what removes `req.user as User` casts.

| Channel      | Call                        | Lands on                  | Use for                                                            |
| :----------- | :-------------------------- | :------------------------ | :----------------------------------------------------------------- |
| **State**    | `next({ user })`            | `state.user`              | Serializable request data: IDs, roles, tenant keys, loaded records |
| **Services** | `next.provide({ cookies })` | `cookies` (top-level arg) | Live objects and helpers: jars, clients, formatters                |

```ts title="src/routes/admin.ts"
import { t } from "@taserjs/router";
import { unauthorized } from "@taserjs/router/reply";

export default t.layout("/admin/*").use(async ({ ctx, req }, next) => {
  const user = await ctx.db.verifyUser(req.headers.get("authorization"));
  if (!user) return unauthorized({ message: "Unauthorized" });

  return next({ user }); // state.user for every route under /admin/*
});
```

State accumulates: a nested layout can read `state.user` because its ancestor set it, and the terminal
handler sees the union of every ancestor. Keep `state` plain data — a live database client on `state`
makes the shape non-serializable and blurs what "logged in user" means.

`next.provide` accepts state as a second argument when a middleware produces both:

```ts title="src/middleware/tenant-client.ts"
import { middleware } from "@taserjs/router";

export const withTenantClient = middleware("/tenants/*", async ({ ctx, state }, next) => {
  const tenantDb = ctx.db.forTenant(state.tenantId);
  return next.provide({ tenantDb }, { tenantResolved: true });
});
```

---

## 4. Middleware Floors

Pick the smallest form that satisfies the need. First, a one-off check stays in the route that needs it:

```ts title="src/routes/reports.get.ts"
import { t } from "@taserjs/router";
import { json, unauthorized } from "@taserjs/router/reply";

export default t
  .get("/reports")
  .use(async ({ req }, next) => {
    if (!req.headers.get("x-api-key")) return unauthorized({ message: "API key required" });
    return next();
  })
  .handler(() => json({ reports: [] }));
```

The moment a second endpoint needs the same logic, promote it to a `middleware()` unit:

```ts title="src/middleware/index.ts"
import { middleware } from "@taserjs/router";
import { forbidden } from "@taserjs/router/reply";
import { z } from "zod";

// 1. Portable unit: depends only on ctx/req, mountable anywhere
export const requestTimer = middleware(async ({ ctx }, next) => {
  const start = performance.now();
  const res = await next();
  res.headers.set("x-response-time", `${(performance.now() - start).toFixed(1)}ms`);
  return res;
});

// 2. Branch-scoped unit: inherits /admin/* state, tsc rejects other mounts
export const requireActiveUser = middleware("/admin/*", async ({ state }, next) => {
  if (!state.user.isActive) return forbidden({ message: "Account suspended" });
  return next({ userTier: state.user.tier });
});

// 3. Structural precondition: usable on several branches
export const requireRole = (role: "admin" | "editor") =>
  middleware()
    .requires<{ state: { user: { role: string } } }>()
    .handler(({ state }, next) => {
      if (state.user.role !== role) return forbidden({ message: `Requires ${role} role` });
      return next({ verifiedRole: role });
    });

// 4. Input-parsing unit: validates and narrows req for the handler
export const pagination = middleware().query(
  z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
);
```

A middleware that parses input merges its schema into `req` for downstream code, and its failures return
the standard `422` envelope. A route may layer its own `.body()` on top of a middleware `.body()`; the
middleware validates first (`400` from your handler, `422` from the schema, both arrive before the route
handler runs).

A branch-scoped middleware is typed against its **layout** branch, not the routes beneath it, so
`req.params` inside `middleware("/admin/*", …)` is only `_splat`. Anything that reads a route param
declares it on the middleware or requires it structurally:

```ts title="src/middleware/with-report.ts"
import { middleware } from "@taserjs/router";
import { notFound } from "@taserjs/router/reply";
import { z } from "zod";

export const withReport = middleware()
  .params(z.object({ id: z.string().uuid() })) // validates, coerces, and types req.params.id
  .handler(async ({ ctx, req }, next) => {
    const report = await ctx.db.reports.find(req.params.id);
    return report ? next({ report }) : notFound({ message: "Report not found" });
  });
```

**Branch IDs are generated `LayoutTree` keys and keep the `/*` suffix.** `middleware("/admin")` does not
compile; `middleware("/admin/*")` does. `"/*"` is the root layout, `"/_authenticated/*"` a pathless one.

**A layout cannot mount middleware scoped to its own branch.** `middleware("/admin/*")` mounted inside
`src/routes/admin.ts` makes the layout's type depend on itself and `tsc` reports `TS2502`/`TS7022`; the
generated manifest inherits the same circularity. Mount such a guard from a _sibling_ branch's layout or
from a route below it, or drop the branch argument and cascade state explicitly:

```ts title="src/middleware/auth.ts"
import { middleware } from "@taserjs/router";
import { forbidden, unauthorized } from "@taserjs/router/reply";

// Unscoped, so the /admin/* layout can mount it. Consumers that need extra facets declare
// them with .requires<>(); see storage.ts.
export const requireAuth = middleware(async ({ ctx, req }, next) => {
  const user = await ctx.db.verifyUser(req.headers.get("authorization"));
  if (!user) return unauthorized({ message: "Missing or invalid bearer token" });
  if (!user.isActive) return forbidden({ message: "Account suspended" });
  return next({ user, userTier: user.tier });
});
```

A middleware mounted by a **nested** layout may still be scoped to an ancestor branch, because the
ancestor is not the mounted layout:

```ts title="src/routes/admin/billing.ts"
import { t } from "@taserjs/router";

import { requirePaidPlan } from "../../middleware/plan.js";

export default t.layout("/admin/billing/*").use(requirePaidPlan);
```

---

## 5. Response Passes (Onion)

`await next()` resolves to the downstream `Response`, so a middleware can mutate it on the way out:

```ts title="src/routes/$.ts"
import { t } from "@taserjs/router";

export default t.layout("/*").use(async ({ ctx }, next) => {
  const res = await next();
  res.headers.set("x-request-id", ctx.requestId);
  return res;
});
```

Reshape an error envelope the same way, by catching the framework error around `await next()`:

```ts title="src/routes/$.ts"
import { t, ValidationError } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t.layout("/*").use(async ({ ctx }, next) => {
  try {
    return await next();
  } catch (err) {
    if (!(err instanceof ValidationError)) throw err;
    return json(
      {
        code: "VALIDATION_ERROR",
        requestId: ctx.requestId,
        issues: err.issues.map((i) => ({ path: i.path, message: i.message })),
      },
      { status: 422 },
    );
  }
});
```

Do this once, at the layer that owns the envelope. If you adopt a custom shape, it becomes your API's
documented contract — update `.returns()` maps and client types with it.

---

## 6. Built-in Middleware

Each is a plain `MiddlewareDefinition`: mount with `.use()`, on a layout or a route.

| Middleware               | Import (`@taserjs/router/middleware/…`) | Provides / does                                                                   |
| :----------------------- | :-------------------------------------- | :-------------------------------------------------------------------------------- |
| `cors(options?)`         | `cors`                                  | CORS headers                                                                      |
| `cookie(options?)`       | `cookie`                                | `{ cookies }` jar via `next.provide`; flushes `Set-Cookie`                        |
| `csrf(options?)`         | `csrf`                                  | Origin / Sec-Fetch-Site checks                                                    |
| `bodyLimit({ maxSize })` | `body-limit`                            | `413` above the byte cap                                                          |
| `secureHeaders()`        | `secure-headers`                        | CSP, HSTS, `X-Frame-Options`, …                                                   |
| `etag(options?)`         | `etag`                                  | `ETag` + `304`                                                                    |
| `timing(options?)`       | `timing`                                | `Server-Timing`                                                                   |
| `compress(options?)`     | `compress`                              | gzip / deflate                                                                    |
| `jwt({ secret, alg })`   | `jwt`                                   | Verifies HS* tokens → `state.jwtPayload`; also exports `sign`, `verify`, `decode` |
| `jwk({ jwks_uri, alg })` | `jwk`                                   | Verifies RS*/ES* tokens → `state.jwtPayload`                                      |

`jwk()` requires an explicit asymmetric `alg` allow-list; `jwt()` defaults to `"HS256"`. Narrowing `alg`
to what your identity provider actually signs with blocks algorithm-confusion attacks.

```ts title="src/routes/api.ts"
import { t } from "@taserjs/router";
import { jwk } from "@taserjs/router/middleware/jwk";

export default t.layout("/api/*").use(
  jwk<{ sub: string; email: string }>({
    jwks_uri: "https://auth.example.com/.well-known/jwks.json",
    alg: ["RS256"],
  }),
);
```

Cookies: `cookie({ secret })` enables `cookies.setSigned` / `cookies.getSigned`; a stable secret of 32+
bytes per environment is required, and rotating it invalidates every signed cookie.

```ts title="src/routes/session.post.ts"
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t.post("/session").handler(async ({ cookies }) => {
  await cookies.setSigned("sid", "sess_abc123", { httpOnly: true, sameSite: "Lax", path: "/" });
  return json({ ok: true });
});
```

---

## 7. Bridging Hono Middleware

`t.hono()` wraps a Hono `(c, next) => …` handler. Pass a refine callback to forward what it put on
`c.get(...)` as typed state:

```ts title="src/routes/$.ts"
import { t } from "@taserjs/router";
import { requestId } from "hono/request-id";

export default t
  .layout("/*")
  .use(t.hono(requestId(), (c, next) => next({ honoRequestId: c.get("requestId") })));
```

---

## Verify

1. `taser generate && tsc --noEmit` — branch IDs resolve, no circular layout types.
2. Each middleware's decision appears once: `rg "unauthorized\(" src` should show the guard, not every
   handler that relies on it.
3. `routes.gen.ts` confirms which layouts wrap each route, and therefore which guards run.
4. Without credentials, guarded paths return `401`; with a valid but insufficient principal, `403`.
