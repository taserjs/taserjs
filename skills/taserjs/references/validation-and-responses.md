# Validation, Contracts & Responses

Read when validating params, query, or body with any Standard Schema library (Zod, Valibot, ArkType),
declaring `.returns()` contracts, choosing status codes and reply helpers, or reshaping error envelopes.

---

## 1. Builder Order

A route builder moves through three phases, enforced by the type system:

```text
Phase 1               Phase 2                                  Phase 3
.use(mw1).use(mw2) -> .params() .query() .body() .returns() -> .handler(({ req, ctx, state, ...services }) => …)
```

`.use()` is only available in phase 1; the first schema call removes it from the type. Middleware
therefore always runs before route-level input validation. Handler arguments arrive facet-split:
`req`, `ctx`, `state`, plus any `next.provide(...)` services.

`req.headers` is a raw Web `Headers` accessor and is not a validation facet — read it with
`req.headers.get("authorization")` inside a middleware. There is no `.headers()` builder.

---

## 2. Input Schemas

```ts title="src/routes/reports/$id.get.ts"
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";
import { z } from "zod";

export default t
  .get("/reports/:id")
  .params(z.object({ id: z.string().uuid() }))
  .query(
    z.object({
      include: z.enum(["author", "downloads"]).optional(),
      page: z.coerce.number().int().min(1).default(1),
    }),
  )
  .handler(({ req }) => json({ id: req.params.id, page: req.query.page }));
```

Query strings arrive as strings: coerce numbers and booleans in the schema and give defaults there, so
handlers never see `"1"` masquerading as `1`.

Validate the **shape** of an ID, never invent meaning from it. Resource authorization belongs in a
middleware or service that loads the record; a schema cannot know who owns row `42`.

### Body modes

`.body(schema, mode?)` defaults to JSON. The union is exactly `"json" | "form" | "urlencoded" | "text" |
"raw"` — there is no `"multipart"`; `"form"` accepts both multipart and urlencoded.

| Mode               | Accepts                                                    | Parsed as                     |
| :----------------- | :--------------------------------------------------------- | :---------------------------- |
| `"json"` (default) | `application/json`, `*/*+json`                             | Parsed JSON                   |
| `"form"`           | `multipart/form-data`, `application/x-www-form-urlencoded` | Fields plus `File` / `File[]` |
| `"urlencoded"`     | `application/x-www-form-urlencoded`                        | Field object                  |
| `"text"`           | `text/*`                                                   | Raw string                    |
| `"raw"`            | Anything                                                   | The untouched `Request`       |

A mismatched `Content-Type` returns `415`. With `mode` omitted the runtime infers from the header.

```ts title="src/routes/avatars.post.ts"
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

export default t
  .post("/avatars")
  .body(z.object({ label: z.string().min(1), file: z.instanceof(File) }), "form")
  .handler(({ req }) => created({ label: req.body.label, bytes: req.body.file.size }));
```

---

## 3. Status Codes and Reply Helpers

Status follows the resource (see [structure.md](structure.md)); the helper makes the literal status part
of the type so `.returns()` and the client can infer it.

| Helper                           | Status | Use for                                                           |
| :------------------------------- | :----- | :---------------------------------------------------------------- |
| `ok(data)` / `json(data, init?)` | `200`  | Read, replace, update                                             |
| `created(data)`                  | `201`  | Create; add a `Location` header when clients follow it            |
| `accepted(data?)`                | `202`  | Queued or async work                                              |
| `noContent()`                    | `204`  | Delete, or an update with no body                                 |
| `redirect(url, status?)`         | `302`  | Redirect                                                          |
| `badRequest(data?)`              | `400`  | Malformed syntax the schema cannot express (bad JSON, bad header) |
| `unauthorized(data?)`            | `401`  | No or invalid credentials                                         |
| `forbidden(data?)`               | `403`  | Known principal, insufficient rights                              |
| `notFound(data?)`                | `404`  | Missing item                                                      |
| `methodNotAllowed(data?)`        | `405`  | Wrong verb on an existing path                                    |
| `conflict(data?)`                | `409`  | Uniqueness or state conflict                                      |
| `payloadTooLarge(data?)`         | `413`  | Body over the cap                                                 |
| `unsupportedMediaType(data?)`    | `415`  | Wrong `Content-Type` for the declared mode                        |
| `unprocessable(data?)`           | `422`  | Schema-valid but rejected input (`ValidationError` uses this)     |
| `tooManyRequests(data?)`         | `429`  | Rate limit; set `Retry-After`                                     |
| `internalServerError(data?)`     | `500`  | Unhandled failure                                                 |

The 422 helper is `unprocessable`; there is no `unprocessableEntity` export.

---

## 4. Return Contracts

`.returns({ [status]: schema })` makes TypeScript reject a handler that returns an undeclared status or a
mismatched payload, and it becomes the client's response type.

```ts title="src/routes/reports/$id.get.ts"
import { t } from "@taserjs/router";
import { notFound, ok } from "@taserjs/router/reply";
import { z } from "zod";

const Report = z.object({ id: z.string(), title: z.string() });

export default t
  .get("/reports/:id")
  .params(z.object({ id: z.string().uuid() }))
  .returns({
    200: Report,
    404: z.object({ message: z.string() }),
  })
  .handler(async ({ req, ctx }) => {
    const report = await ctx.db.reports.find(req.params.id);
    return report ? ok(report) : notFound({ message: "Report not found" });
  });
```

Runtime validation of outgoing bodies follows one rule:

```text
validate  ⇔  the route declares .returns()
          ∧  NODE_ENV !== "production"
          ∧  response.validate !== false
```

A mismatch raises `ResponseValidationError` → `500`, bypassing `.onError()`. Turn it off with
`defineTaser({ response: { validate: false } })`. Production is a hard gate; forcing `validate: true`
there does nothing.

Declare `.returns()` for every status the handler can return. It is the cheapest documentation in the
codebase and it is checked by `tsc`.

---

## 5. Error Handling

| Error                                    | Status           | Body                     | Reaches `.onError()`? |
| :--------------------------------------- | :--------------- | :----------------------- | :-------------------- |
| `ValidationError` (params/query/body)    | `422`            | `{ "errors": [...] }`    | No                    |
| `ResponseValidationError` (`.returns()`) | `500`            | Built-in envelope        | No                    |
| `UnsupportedMediaTypeError`              | `415`            | Built-in envelope        | No                    |
| Thrown `Response`                        | As thrown        | As returned              | No                    |
| Anything else                            | `500` (or yours) | Your `.onError()` output | **Yes**               |

`.onError((error, req) => Response)` and `.notFound(({ req }) => Response)` are set once, on the
application definition:

```ts title="src/taser.ts"
import { defineTaser } from "@taserjs/router";
import { internalServerError, notFound } from "@taserjs/router/reply";

import { context } from "./context.js";

export class ReportNotFoundError extends Error {}

export default defineTaser()
  .context(context)
  .onError((error, req) => {
    if (error instanceof ReportNotFoundError) return notFound({ message: error.message });
    console.error(`[${req.method} ${req.path}]`, error);
    return internalServerError({
      message:
        process.env.NODE_ENV === "production"
          ? "Internal Server Error"
          : error instanceof Error
            ? error.message
            : String(error),
    });
  })
  .notFound(({ req }) => notFound({ message: `No route for ${req.method} ${req.path}` }));
```

`error` is typed `unknown`; narrow it with `instanceof` before reading `.message`.

To reshape `ValidationError`, catch it in a layout around `await next()` — see
[context-and-middleware.md](context-and-middleware.md).

**Status discipline**: `401` means "who are you", `403` means "not for you", `404` hides existence,
`409` means try again at a different address, `422` means the payload parsed but was rejected. Returning
`400` for a failed schema silently breaks clients that branch on `422`.

---

## 6. Helper Extraction

When a handler grows past translation, extract the work — not the parsing:

```ts title="src/routes/reports/$id.get.ts"
import { t } from "@taserjs/router";
import { notFound, ok } from "@taserjs/router/reply";
import { z } from "zod";

import { findReport } from "../../services/reports.js";

const GET = t.get("/reports/:id").params(z.object({ id: z.string().uuid() }));

type RouteContext = Parameters<typeof GET.handler>[0];

async function load({ ctx, req }: RouteContext) {
  return findReport(ctx.db, req.params.id);
}

export default GET.handler(async (args) => {
  const report = await load(args);
  return report ? ok(report) : notFound({ message: "Report not found" });
});
```

Assign the builder to a constant first so `Parameters<typeof GET.handler>[0]` carries every ancestor
layout's `state`, the services, and the route schemas. Helpers in other modules narrow that type with
`Pick` to only the facets they use.

Two rules keep extraction honest:

- Prefer a **service function** that takes plain values (`ctx.db`, `id`) over a helper that takes the
  whole route context. Services are portable into jobs, scripts, and other routes; context-shaped
  helpers only work inside HTTP.
- Extract on the **third use**, not the first. A helper called once is indirection.

---

## Verify

1. `tsc --noEmit` passes: `.returns()` maps match every return path.
2. Invalid facet per route → `422` with `{ errors: [...] }`; wrong `Content-Type` → `415`.
3. `.returns()` drift is caught: temporarily add a field to the handler's payload and confirm `tsc`
   fails (development also throws `ResponseValidationError` at runtime).
4. Unhandled: throw from a handler and confirm your `.onError()` envelope appears with your status code.
