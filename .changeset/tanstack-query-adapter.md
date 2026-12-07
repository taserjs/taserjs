---
"@taserjs/tanstack-query": minor
---

Add `@taserjs/tanstack-query`, a TanStack Query adapter for Taser.js clients.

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
- Deterministic keys — `[...keyPrefix, ...urlSegments, [paramName, value], { query }, { body }]` — with object key order normalised and empty facets dropped.
- Non-2xx responses reject with `TaserQueryError`, since the client itself never throws.

`@tanstack/query-core` stays a peer dependency and is never imported at runtime: the returned objects are structural `queryKey` / `queryFn` shapes, so the adapter is framework-agnostic (React, Vue, Solid, Svelte).
