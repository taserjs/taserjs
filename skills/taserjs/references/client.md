# Typed Client (`@taserjs/client`)

Read when calling a Taser API from a frontend, a Node/Edge service, or a test suite with the
manifest-inferred typed proxy.

The client is a `fetch` wrapper driven by the generated `AppManifest` type. There is no codegen step
beyond the manifest the plugin already writes.

---

## 1. Create the Client

```ts title="src/lib/api.ts"
import { createClient } from "@taserjs/client";

import type { AppManifest } from "../server/.taserjs/routes.gen.js"; // "./.taserjs/routes.gen.js" in a standalone API

export const api = createClient<AppManifest>({
  baseUrl: "/api",
  headers: () => {
    const token = globalThis.localStorage?.getItem("token");
    // Build the record explicitly: a ternary widens to `{ Authorization?: undefined }`, which
    // does not satisfy the option's `Record<string, string>` type.
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  },
});
```

| Option       | Type                                                                                          | Notes                                                         |
| :----------- | :-------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `baseUrl`    | `string`                                                                                      | Prefix for every request; defaults to `""` (same origin)      |
| `headers`    | `Record<string, string> \| (() => Record<string, string> \| Promise<Record<string, string>>)` | Static or async resolver                                      |
| `fetch`      | `typeof fetch`                                                                                | Defaults to `globalThis.fetch`; override for in-process tests |
| `onRequest`  | `(req: Request) => Request \| Response \| void \| Promise<…>`                                 | Mutate or short-circuit before dispatch                       |
| `onResponse` | `(res: Response, req: Request) => Response \| void \| Promise<…>`                             | Inspect or replace the response                               |

Per call, a second argument overrides `headers`, `fetch`, and `init` (`{ signal, credentials, … }`).

---

## 2. Calling Routes

Path segments become properties; the HTTP verb becomes a `$<verb>` method.

```ts
// GET /reports                    → list
const res = await api.reports.$get({ query: { page: 2, limit: 20 } });
const page = await res.json();

// GET /reports/:id                → dynamic segment is `_id`, value passed in `param`
const one = await api.reports._id.$get({ param: { id: "rep_123" } });

// POST /reports                   → create
const created = await api.reports.$post({ body: { title: "Q4 Metrics" } });

// PATCH /reports/:id
await api.reports._id.$patch({ param: { id: "rep_123" }, body: { title: "Q4" } });

// DELETE /reports/:id
await api.reports._id.$delete({ param: { id: "rep_123" } });
```

Naming rules the proxy applies:

| URL                 | Property access                                                    |
| :------------------ | :----------------------------------------------------------------- |
| `/`                 | `api.$get()`                                                       |
| `/admin/reports`    | `api.admin.reports.$get()`                                         |
| `/reports/:id`      | `api.reports._id.$get({ param: { id } })`                          |
| `/files/*`          | `api.files._splat.$get({ param: { _splat: "a/b.txt" } })`          |
| `/.well-known/jwks` | `api.$well_known.jwks.$get()`                                      |
| `/audit-events`     | `api.audit_events.$get()`                                          |
| `/posts/:category?` | `api.posts[":category?"].$get({ param: { "category?": "news" } })` |

`param` keys are the bare parameter names — `_id` is the property, `id` is the key. Calling a dynamic
segment itself (`api.reports.id(...)`) throws `Invalid client method path`; `$` is reserved for verbs.

**Optional segments are the one rough edge.** `api.posts.$get()` does not exist when the route's
canonical path is `/posts/:category?`, because the segment is part of the type chain. The only spelling
that compiles and runtime-resolves is bracket access with the parameter name including the `?`, as
above. If a client needs a collection endpoint, model the unfiltered read as its own route
(`/posts` plus `/posts/by-category/:category`) rather than making the segment optional — it keeps both
the URL and the client idiomatic and matches how real APIs are consumed.

---

## 3. Typed Responses

`res.json()` is typed from the route: `.returns()` schemas win when declared, otherwise the union of the
handler's successful reply helpers. Both are inferred, so a backend change surfaces as a frontend type
error on the next `tsc` run.

```ts
import type { InferResponseType } from "@taserjs/client";

type ReportPage = InferResponseType<typeof api.reports.$get>;
```

Use `res.ok`/`res.status` for control flow — the client returns a real `Response`, so it never throws on
`4xx`/`5xx` by itself.

```ts title="src/lib/use-report.ts"
import { useQuery } from "@tanstack/react-query";

import { api } from "./api.js";

export function useReport(id: string) {
  return useQuery({
    queryKey: ["report", id],
    queryFn: async () => {
      const res = await api.reports._id.$get({ param: { id } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Failed to load report: ${res.status}`);
      return res.json();
    },
  });
}
```

---

## 4. Form Uploads

Server side declares `"form"`; client side uses `formBody()` so the payload stays typed:

```ts
import { formBody } from "@taserjs/client";

await api.avatars.$post({
  body: formBody({ label: "Profile", file: fileInput.files![0] }),
});
```

---

## 5. Testing In-Process

Point `fetch` at the compiled app — no port, no network:

```ts
import { createClient } from "@taserjs/client";
import { describe, expect, it } from "vitest";

import { app, type AppManifest } from "../src/.taserjs/routes.gen.js";

const client = createClient<AppManifest>({
  fetch: (input, init) => app.fetch(new Request(input, init)),
});

it("reads a report", async () => {
  const res = await client.reports._id.$get({ param: { id: "rep_123" } });
  expect(res.status).toBe(200);
});
```

`app.request(path, init)` accepts a string path and is shorter when you are not exercising the client
itself.

---

## 6. Interceptors

```ts
export const api = createClient<AppManifest>({
  baseUrl: "/api",
  onRequest(request) {
    request.headers.set("x-request-id", crypto.randomUUID());
  },
  async onResponse(response) {
    if (response.status === 401) globalThis.location?.assign("/login");
  },
});
```

Return a `Response` from `onRequest` to short-circuit dispatch (useful for caching), and return a new
`Response` from `onResponse` to replace the payload.

---

## Verify

1. `tsc --noEmit` — every call site's `param`, `query`, and `body` typecheck against the manifest.
2. `res.json()` autocompletes the payload fields; a backend field rename breaks the frontend build.
3. In-process test: the same call returns the status the server route produces.
