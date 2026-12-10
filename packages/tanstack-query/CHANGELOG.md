# @taserjs/tanstack-query

## 0.3.5

### Patch Changes

- @taserjs/client@0.3.5

## 0.3.4

### Patch Changes

- c397216: Add `@taserjs/tanstack-query`, a TanStack Query adapter for Taser.js clients.

  `createQueryUtils()` builds the client and decorates it in one call, so `@taserjs/client` no longer needs to be installed separately — it ships as a dependency:

  ```ts
  const api = createQueryUtils<AppManifest>({ baseUrl: "/api", keyPrefix: ["taser"] });
  ```

  Every `createClient` option (`baseUrl`, `headers`, `fetch`, `onRequest`, `onResponse`) is accepted alongside `keyPrefix`. To decorate a client you already configured, pass it as `client` instead; the two forms are mutually exclusive and the supplied client is reused, not rebuilt.

  Helpers, all inferred from `AppManifest`:

  - `queryKey` and `queryOptions` on `$get` / `$query`, with inputs typed by the route's schemas (required path params make the argument mandatory).
  - `mutationOptions` on `$post` / `$put` / `$patch` / `$delete`, with variables typed as the method's input. An optional `mapInput` remaps caller variables; when supplied, the variables type is inferred from its parameter instead of the route input.
  - Response decoding follows the route's format, so `text()`, `blob()`, and `sse()` routes resolve with the matching payload rather than failing on `json()`.
  - `mutationKey()`, exposing the key `mutationOptions()` derives, for `useIsMutating`.
  - `key()`, a **partial-match** key at any level — root, branch, or leaf — for `invalidateQueries` / `useIsFetching` without hand-written array literals.
  - Deterministic keys — `[...keyPrefix, ...urlSegments, "$verb", [paramName, value], { query }, { body }]` — with object key order normalised, the verb kept as a discriminator, and bodies preserved whole so `{}`, `[]`, and array positions stay distinct.
  - Non-2xx responses reject with `TaserQueryError`, since the client itself never throws on a status; transport failures (offline, abort) still reject the promise and surface unchanged.

  `@tanstack/query-core` is a peer dependency and is never imported at runtime: the returned objects are structural `queryKey` / `queryFn` shapes, so the adapter is framework-agnostic (React, Vue, Solid, Svelte).

  Companion changes in this release:

  - `ClientResponse.json` is a conditional **property**, so on a `text()` / `blob()` / stream route `res.json` is `never` and the call fails to compile instead of returning `never` from a callable method.
  - Reply helpers stamp `x-taser-format` on the response, so the route's format survives serialization; `safe()` reads it before falling back to `Content-Type`. A JSON-typed `Blob` and a content-type-less `pipe()` stream now decode correctly.
  - `safe()` reads the body as text and only returns `undefined` when **parsing** fails; a failed body read rejects so callers see the transport error.
  - `ok()` / `created()` / `accepted()` / error helpers serialize numbers and booleans as JSON, matching the `json` format they are stamped with.
  - `InferRequestType` / `InferResponseType` accept any response format, so non-JSON routes no longer infer `never`.
  - `InferReturnsResponse` leaves the format open, so a `.returns()` route can answer with any reply helper — `text()` for a string schema, `blob()` for a Blob schema. Previously the target forced `"json"` and those handlers failed to type-check.
  - `InferredResponseFormat` takes the format from the handler's reply helper instead of forcing `"json"` whenever `.returns()` is present; the payload still comes from the schemas.
  - `ok(new URLSearchParams(…))` and `ok(new FormData())` report `"text"`, matching the form-urlencoded and multipart bodies `Response` sends. They declared `"json"` before, so `safe()` typed the result as the form object and then failed to parse it.
  - `sse()` infers its status from `init.status`, defaulting to the literal `200`, as `pipe()` already did.
  - A query that succeeds with an empty body resolves `null`: TanStack throws on `undefined` query data. Mutation results are unchanged.
  - `$`-prefixed path aliases such as `$well_known` stay traversable. They were treated as method leaves, so `$.$well_known.jwks.$get.queryOptions()` never resolved.
  - Query keys mirror the values the client puts in the URL, so `{ page: 1 }` and `{ page: "1" }` share a key while `null`, empty arrays, and empty objects key like an omitted query. Path params follow the same rule, so `param: { id: 1 }` and `param: { id: "1" }` are one entry.

- Updated dependencies [c397216]
  - @taserjs/client@0.3.4
