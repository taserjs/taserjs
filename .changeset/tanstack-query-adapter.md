---
"@taserjs/tanstack-query": minor
---

Add `@taserjs/tanstack-query`, a TanStack Query adapter for `@taserjs/client`.

`createTanStackQueryUtils(client)` decorates an existing typed client in place and infers everything from `AppManifest`:

- `queryKey` and `queryOptions` on `$get` / `$query`, with inputs typed by the route's schemas (required path params make the argument mandatory).
- `mutationOptions` on `$post` / `$put` / `$patch` / `$delete`, with variables typed as the method's input and an optional `mapInput` for remapping.
- Deterministic keys — `[...keyPrefix, ...urlSegments, [paramName, value], { query }, { body }]` — with object key order normalised and empty facets dropped.
- Non-2xx responses reject with `TaserQueryError`, since the client itself never throws.

`@tanstack/query-core` is a peer dependency and is never imported at runtime: the returned objects are structural `queryKey` / `queryFn` shapes, so the adapter is framework-agnostic (React, Vue, Solid, Svelte).

Added `key()` and `mutationKey()`:

- `key()` returns a **partial-match** key at any level — root, branch, or leaf — for `invalidateQueries` / `useIsFetching` without hand-written array literals.
- `mutationKey()` exposes the key `mutationOptions()` derives, for `useIsMutating` and friends. It is only present on mutation verbs.
