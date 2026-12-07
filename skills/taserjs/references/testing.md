# Testing

Read when writing unit, integration, or end-to-end tests for Taser.js endpoints without starting an
HTTP server.

The compiled `app` in `${serverDir}/.taserjs/routes.gen.ts` is a Hono instance. Tests run the real
pipeline — layouts, middleware, validation, contracts — in-process, in milliseconds.

---

## 1. Setup

```bash
pnpm add -D vitest @vitest/coverage-v8
```

```json title="package.json"
{
  "scripts": {
    "test": "taser generate && vitest run",
    "test:watch": "vitest"
  }
}
```

Generate before typing tests: a clean checkout has no `routes.gen.ts`, and importing it is a normal
module import.

<Callout type="warn" title="Keep test files out of `routesDir`">
  Every non-verb file inside `routesDir` is parsed as a layout, so `src/routes/health.test.ts` fails
  `taser generate` with *Missing default export in layout file "health.test.ts"*. Use a sibling
  `tests/` directory, or prefix the file with `-` (`src/routes/-health.test.ts`) so the scanner skips it.
</Callout>

---

## 2. Call a Route

Two equivalent entry points; use whichever reads better.

```ts title="tests/reports/$id.test.ts"
import { describe, expect, it } from "vitest";

import { app } from "../src/.taserjs/routes.gen.js";

describe("GET /reports/:id", () => {
  it("answers a valid id", async () => {
    const res = await app.request("/reports/2f1c7d3a-0d6e-4a1b-9d3c-8f2b6a5e4c11");

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ id: "2f1c7d3a-0d6e-4a1b-9d3c-8f2b6a5e4c11" });
  });

  it("rejects a malformed id with 422", async () => {
    const res = await app.request("/reports/not-a-uuid");

    expect(res.status).toBe(422);
    await expect(res.json()).resolves.toMatchObject({ errors: [{ path: ["id"] }] });
  });

  it("returns 404 for an unknown path", async () => {
    expect((await app.request("/nope")).status).toBe(404);
  });
});
```

`app.request(path, init)` takes a string path or a `Request`. `app.fetch(request)` takes a Web
`Request` and is what hosts call, so it is the better choice when you are asserting on request headers
or a streamed body.

The origin is irrelevant — only the path is routed. If the app sets `basePath("/api")`, include it in
the path.

---

## 3. Cover the Boundary, Not Just the Happy Path

Layout guards are the security perimeter: assert both the rejection and the success that proves the
guard is mounted on the right branch.

```ts title="tests/admin-reports.test.ts"
import { expect, it } from "vitest";

import { app } from "../src/.taserjs/routes.gen.js";

const postReport = (token?: string) =>
  app.fetch(
    new Request("http://localhost/admin/reports", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ title: "Q4 Metrics" }),
    }),
  );

it("rejects a request with no token", async () => {
  expect((await postReport()).status).toBe(401);
});

it("rejects a suspended principal", async () => {
  expect((await postReport("token-bob")).status).toBe(403);
});

it("creates for an active principal", async () => {
  const res = await postReport("token-alice");
  expect(res.status).toBe(201);
  await expect(res.json()).resolves.toMatchObject({ title: "Q4 Metrics" });
});
```

Per route, aim for this matrix. It catches the failures that actually ship:

| Layer         | Assert                                                    | Catches                                    |
| :------------ | :-------------------------------------------------------- | :----------------------------------------- |
| Path & method | `404` on a missing route, `405`/`404` on a wrong verb     | A renamed file that silently moved the URL |
| Input schemas | `422` per invalid facet; `415` on a wrong `Content-Type`  | Schema drift in the public surface         |
| Layout guards | `401` without credentials, `403` with insufficient rights | A guard mounted on the wrong branch        |
| Happy path    | `2xx` plus one payload field                              | Broken `state`/`ctx` wiring                |
| Error path    | Your `.onError()` envelope                                | Unhandled errors leaking internals         |

Not worth testing: the routing table (the manifest encodes it), and facet splitting (`tsc` covers it).

---

## 4. Replace Boot Services

Build the app with a substituted definition and the **real** route manifest, so the routes under test
are the production ones.

```ts title="tests/orders.test.ts"
import { createContext, defineTaser } from "@taserjs/router";
import { createTaserApp } from "@taserjs/runtime";
import { expect, it, vi } from "vitest";

import { routeManifest } from "../src/.taserjs/routes.gen.js";

const findOrder = vi.fn();

const app = createTaserApp(
  routeManifest,
  defineTaser().context(createContext({ boot: () => ({ db: { findOrder } }) })),
);

it("returns the order from the injected db", async () => {
  findOrder.mockResolvedValue({ id: "ord_1", total: 4200 });

  const res = await app.fetch(new Request("http://localhost/orders/ord_1"));

  expect(res.status).toBe(200);
  await expect(res.json()).resolves.toEqual({ id: "ord_1", total: 4200 });
  expect(findOrder).toHaveBeenCalledWith("ord_1");
});
```

Override at the definition. `vi.mock("@taserjs/router")` or mocking `context.ts` leaves the real
`createContext()` wiring untested and hides mistakes in the boot function. If a stub needs many methods,
the handler is doing too much — extract a service instead.

Services injected per request are better tested through the middleware that provides them: assert the
`Set-Cookie` a cookie middleware emits rather than reaching into `ctx`.

---

## 5. Response Contracts Under Test

`.returns()` is enforced by `tsc`, so a test's job is the contract, not the compiler's work:

```ts title="tests/profile.test.ts"
import { expect, it } from "vitest";

import { app } from "../src/.taserjs/routes.gen.js";

it("matches the declared 200 contract", async () => {
  const res = await app.request("/profile");

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(
    expect.objectContaining({ id: expect.any(String), email: expect.stringContaining("@") }),
  );
});
```

Runtime validation is on by default outside production for every route with `.returns()`. That means a
payload that drifts fails the test with a `500 ResponseValidationError` instead of your assertion — which
obscures the real failure. Either assert the shape directly (above), or disable it in the test
definition: `defineTaser({ response: { validate: false } })`.

---

## 6. Cookies, Headers, and Streams

```ts
it("sets a signed session cookie", async () => {
  const res = await app.request("/session", { method: "POST" });
  expect(res.headers.get("set-cookie")).toContain("sid=");
});

it("reads an incoming cookie", async () => {
  const res = await app.request("/session", { headers: { Cookie: "theme=dark" } });
  await expect(res.json()).resolves.toMatchObject({ theme: "dark" });
});
```

For SSE or streamed endpoints, read `res.body` incrementally and assert the first frame, then cancel the
reader — do not `await res.text()` on an open stream.

---

## 7. Typed Client in Tests

When the client itself is what you are testing, point `fetch` at the app:

```ts
import { createClient } from "@taserjs/client";

import { app, type AppManifest } from "../src/.taserjs/routes.gen.js";

const client = createClient<AppManifest>({
  fetch: (input, init) => app.fetch(new Request(input, init)),
});

const res = await client.reports._id.$get({ param: { id: "rep_123" } });
```

This also proves the client's path mapping still matches the manifest after a route rename.

---

## Verify

1. `pnpm test` passes with no open port.
2. Every new route has at least a happy-path assertion and its guard rejection.
3. Deleting a guard from a layout fails a test rather than passing silently.
