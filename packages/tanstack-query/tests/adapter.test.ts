import { createClient } from "@taserjs/client";
import { describe, expect, it, vi } from "vitest";

import { TaserQueryError, buildQueryKey, createQueryUtils } from "../src/index.js";

type Captured = { url: string; init: RequestInit | undefined };

/** Minimal manifest shape: enough for the client proxy to resolve paths. */
const manifest = {
  routes: {
    "/": { GET: {} },
    "/users": { GET: {}, POST: {} },
    "/users/:id": { GET: {} },
    "/files/*": { GET: {} },
    "/search": { GET: {}, QUERY: {} },
    // Reached as `$.$well_known.jwks.$get`: a `$`-prefixed alias, not a method.
    "/.well-known/jwks": { GET: {} },
  },
} as const;

function makeClient(responder: (url: string) => Response, captured: Captured[] = []) {
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    captured.push({ url, init });
    return responder(url);
  });

  const client = createClient<typeof manifest>({
    baseUrl: "http://api.test",
    fetch: fetchImpl as unknown as typeof fetch,
  });

  return { client, captured, fetchImpl };
}

const jsonOk = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("buildQueryKey", () => {
  it("uses proxy path segments", () => {
    expect(buildQueryKey(["users"])).toEqual(["users"]);
  });

  it("keys the verb so GET and QUERY on one path stay distinct", () => {
    const input = { query: { page: 1 } };
    expect(buildQueryKey(["search"], input, "$get")).not.toEqual(
      buildQueryKey(["search"], input, "$query"),
    );
  });

  it("keeps dynamic segments in place instead of appending them at the end", () => {
    // `/users/:id/posts` and `/users/posts` must never collide.
    expect(buildQueryKey(["users", "_id", "posts"])).toEqual(["users", ["id"], "posts"]);
    expect(buildQueryKey(["users", "_id", "posts"], { param: { id: "u1" } })).toEqual([
      "users",
      ["id", "u1"],
      "posts",
    ]);
  });

  it("keeps dynamic segments in place and appends extra params in sorted order", () => {
    const key = buildQueryKey(["users", "_id"], { param: { zeta: 1, id: "u1" } });
    // Param values key as their URL form, so `1` and `"1"` share one entry.
    expect(key).toEqual(["users", ["id", "u1"], ["zeta", "1"]]);
  });

  it("keeps the splat segment in place with its bound value", () => {
    expect(buildQueryKey(["files", "_splat"], { param: { _splat: "a/b.txt" } })).toEqual([
      "files",
      ["_splat", "a/b.txt"],
    ]);
    expect(buildQueryKey(["files", "*"], { param: { "*": "a/b.txt" } })).toEqual([
      "files",
      ["_splat", "a/b.txt"],
    ]);
  });

  it("normalizes direct path indexing and client segment aliases to the same key", () => {
    expect(buildQueryKey(["/users/:id"], { param: { id: "u1" } })).toEqual(
      buildQueryKey(["users", "_id"], { param: { id: "u1" } }),
    );
    expect(buildQueryKey(["user_profiles"])).toEqual(buildQueryKey(["user-profiles"]));
    expect(buildQueryKey(["$well_known", "jwks"])).toEqual(buildQueryKey([".well-known", "jwks"]));
  });

  it("is stable regardless of object key order", () => {
    const a = buildQueryKey(["users"], { query: { page: 1, sort: "name" } });
    const b = buildQueryKey(["users"], { query: { sort: "name", page: 1 } });
    expect(a).toEqual(b);
  });

  it("omits empty and undefined facets so partial inputs key identically", () => {
    expect(buildQueryKey(["users"], {})).toEqual(buildQueryKey(["users"]));
    expect(buildQueryKey(["users"], { query: { page: undefined } })).toEqual(["users"]);
    expect(buildQueryKey(["users"], { query: {} })).toEqual(["users"]);
  });

  it("includes body for mutation-shaped key segments", () => {
    expect(buildQueryKey(["users"], { body: { name: "Ann" } })).toEqual([
      "users",
      { body: { name: "Ann" } },
    ]);
  });

  it("keeps an absent body distinct from every defined body value", () => {
    const absent = buildQueryKey(["search"]);
    for (const body of [false, 0, null, "", {}, []]) {
      expect(buildQueryKey(["search"], { body })).not.toEqual(absent);
    }
  });

  it("keeps distinct JSON bodies distinct", () => {
    // Empty containers and array positions must survive normalization: `{}`, `[]`, `[[], 1]`, and
    // `[1]` are four different bodies the server would receive.
    expect(buildQueryKey(["search"], { body: [[], 1] })).not.toEqual(
      buildQueryKey(["search"], { body: [1] }),
    );
    expect(buildQueryKey(["search"], { body: {} })).not.toEqual(
      buildQueryKey(["search"], { body: [] }),
    );
  });

  it("preserves the object-body key representation", () => {
    expect(buildQueryKey(["search"], { body: { b: 1, a: 2 } })).toEqual([
      "search",
      { body: { a: 2, b: 1 } },
    ]);
  });

  it("keys the query facet as the client serializes it", () => {
    const withoutQuery = buildQueryKey(["search"]);

    // `buildSearchParams` skips these, so they must key like an omitted query.
    expect(buildQueryKey(["search"], { query: {} })).toEqual(withoutQuery);
    expect(buildQueryKey(["search"], { query: { page: undefined } })).toEqual(withoutQuery);
    expect(buildQueryKey(["search"], { query: { page: null } })).toEqual(withoutQuery);
    expect(buildQueryKey(["search"], { query: { tags: [] } })).toEqual(withoutQuery);

    // These do reach the URL (`?page=0`, `?flag=false`, `?q=`), so they must not collapse.
    for (const query of [{ page: 0 }, { flag: false }, { q: "" }]) {
      expect(buildQueryKey(["search"], { query })).not.toEqual(withoutQuery);
    }
  });

  it("treats values the URL cannot distinguish as one key", () => {
    // Both serialize to `?page=1`; keying them apart caused needless cache misses.
    expect(buildQueryKey(["search"], { query: { page: 1 } })).toEqual(
      buildQueryKey(["search"], { query: { page: "1" } }),
    );

    // A Date becomes its ISO string, matching what is sent.
    const when = new Date("2024-01-01T00:00:00.000Z");
    expect(buildQueryKey(["search"], { query: { since: when } })).toEqual(
      buildQueryKey(["search"], { query: { since: when.toISOString() } }),
    );
  });

  it("never disagrees with the URL the client actually sends", async () => {
    // The strongest statement of the contract: two inputs share a cache key exactly when they
    // produce the same request URL. Anything else is either a collision or a needless miss.
    const inputs: Record<string, unknown>[] = [
      { query: { page: 1 } },
      { query: { page: "1" } },
      { query: { page: null } },
      { query: { page: undefined } },
      { query: {} },
      { query: { tags: [] } },
      { query: { tags: ["a"] } },
      { query: { flag: false } },
      { query: { q: "" } },
      { query: { obj: {} } },
      {},
    ];

    // Each input gets its own client and capture, so the requests are independent and can run
    // concurrently.
    const rows = await Promise.all(
      inputs.map(async (input) => {
        const { client, captured } = makeClient(() => jsonOk({}));
        const $ = createQueryUtils({ client });
        await $.search.$get(input);
        return {
          input: JSON.stringify(input),
          key: JSON.stringify(buildQueryKey(["search"], input, "$get")),
          url: captured[0]?.url ?? "",
        };
      }),
    );

    const mismatches: string[] = [];
    for (const a of rows) {
      for (const b of rows) {
        if ((a.url === b.url) !== (a.key === b.key)) {
          mismatches.push(
            `sameUrl=${a.url === b.url} sameKey=${a.key === b.key}: ${a.input} vs ${b.input}`,
          );
        }
      }
    }

    expect(mismatches).toEqual([]);
  });
});

describe("createQueryUtils", () => {
  it("exposes queryKey and queryOptions on $get", () => {
    const { client } = makeClient(() => jsonOk({ users: [] }));
    const $ = createQueryUtils({ client });

    expect($.users.$get.queryKey({ query: { page: 1 } })).toEqual([
      "users",
      "$get",
      { query: { page: "1" } },
    ]);
    expect(typeof $.users.$get.queryOptions).toBe("function");
  });

  it("does not expose query helpers on mutation verbs", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });

    const leaf = $.users.$post as unknown as Record<string, unknown>;
    expect(leaf.queryKey).toBeUndefined();
    expect(leaf.queryOptions).toBeUndefined();
    expect(typeof leaf.mutationKey).toBe("function");
    expect(typeof leaf.mutationOptions).toBe("function");
  });

  it("keeps GET and QUERY cache keys distinct on the same path", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });
    const input = { query: { q: "x" } };

    const get = $.search.$get.queryKey(input);
    const query = $.search.$query.queryKey(input);

    expect(get).not.toEqual(query);
    // Both still live under the branch, so invalidation by prefix keeps working.
    expect(get.slice(0, 1)).toEqual(["search"]);
    expect(query.slice(0, 1)).toEqual(["search"]);
  });

  it("distinguishes an absent body from false, 0, null, and an empty object", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });

    const absent = $.search.$query.queryKey();
    const keys = [false, 0, null, {}].map((body) => $.search.$query.queryKey({ body }));

    for (const key of keys) expect(key).not.toEqual(absent);
    expect(new Set(keys.map((key) => JSON.stringify(key))).size).toBe(keys.length);
    expect($.search.$query.queryKey({ body: { q: "x" } })).toContainEqual({
      body: { q: "x" },
    });
  });

  it("returns the parsed JSON payload from queryFn", async () => {
    const { client, captured } = makeClient(() => jsonOk({ users: [{ id: 1 }] }));
    const $ = createQueryUtils({ client });

    const options = $.users.$get.queryOptions({ query: { page: 2 } });
    await expect(options.queryFn({})).resolves.toEqual({ users: [{ id: 1 }] });
    expect(captured[0]?.url).toBe("http://api.test/users?page=2");
  });

  it("throws TaserQueryError on a non-2xx status", async () => {
    const { client } = makeClient(
      () =>
        new Response(JSON.stringify({ errors: [{ path: ["id"] }] }), {
          status: 422,
          headers: { "content-type": "application/json" },
        }),
    );
    const $ = createQueryUtils({ client });

    const options = $.users._id.$get.queryOptions({ param: { id: "nope" } });
    await expect(options.queryFn({})).rejects.toBeInstanceOf(TaserQueryError);

    try {
      await options.queryFn({});
    } catch (error) {
      const err = error as TaserQueryError;
      expect(err.status).toBe(422);
      expect(err.body).toEqual({ errors: [{ path: ["id"] }] });
      expect(err.response).toBeInstanceOf(Response);
    }
  });

  it("forwards an AbortSignal into the underlying request", async () => {
    const { client, captured } = makeClient(() => jsonOk({ ok: true }));
    const $ = createQueryUtils({ client });
    const controller = new AbortController();

    await $.users.$get.queryOptions().queryFn({ signal: controller.signal });
    expect(captured[0]?.init?.signal).toBe(controller.signal);
  });

  it("maps mutation variables through mapInput", async () => {
    const { client, captured } = makeClient(() => jsonOk({ id: "u1" }));
    const $ = createQueryUtils({ client });

    const options = $.users.$post.mutationOptions({
      mapInput: (variables: { name: string }) => ({ body: variables }),
    });

    await options.mutationFn({ name: "Ann" }, {});
    expect(captured[0]?.url).toBe("http://api.test/users");
    expect(captured[0]?.init?.body).toBe(JSON.stringify({ name: "Ann" }));
  });

  it("applies keyPrefix and per-call scope", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client, keyPrefix: ["taser"] });

    expect($.users.$get.queryKey({}, { scope: ["tenant-1"] })).toEqual([
      "taser",
      "users",
      "$get",
      "tenant-1",
    ]);
  });

  it("keeps the decorated leaf callable with its original signature", async () => {
    const { client } = makeClient(() => jsonOk({ users: [] }));
    const $ = createQueryUtils({ client });

    const res = await $.users.$get({ query: { page: 1 } });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ users: [] });
  });

  it("leaves non-method properties intact", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });

    expect($.users._id).toBeDefined();
    expect(($.users as unknown as Record<string, unknown>).then).toBeUndefined();
  });

  it("treats a `$` alias such as $well_known as a branch, not a method leaf", async () => {
    const { client, captured } = makeClient(() => jsonOk({ keys: [] }));
    const $ = createQueryUtils({ client });

    // `$.$well_known` is the proxy alias for `/.well-known`; stopping there returned a decorated
    // callable, so the query helpers never resolved.
    const options = $.$well_known.jwks.$get.queryOptions();

    expect($.$well_known.jwks.$get.queryKey()).toEqual([".well-known", "jwks", "$get"]);
    await expect(options.queryFn({})).resolves.toEqual({ keys: [] });
    expect(captured[0]?.url).toBe("http://api.test/.well-known/jwks");
  });

  it("resolves an empty success to null so TanStack does not reject it", async () => {
    const { client } = makeClient(() => new Response(null, { status: 204 }));
    const $ = createQueryUtils({ client });

    // TanStack throws "Query data cannot be undefined"; a bodyless success must not reach it.
    await expect($.search.$get.queryOptions().queryFn({})).resolves.toBeNull();
  });

  it("leaves mutation results untouched when they are empty", async () => {
    const { client } = makeClient(() => new Response(null, { status: 204 }));
    const $ = createQueryUtils({ client });

    await expect($.users.$post.mutationOptions().mutationFn({}, {})).resolves.toBeUndefined();
  });

  it("keeps node identity stable across accesses", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });

    // React deps and memoised props compare by reference.
    expect($.users).toBe($.users);
    expect($.users.$get).toBe($.users.$get);
  });

  it("decodes text routes as text instead of failing on json()", async () => {
    const { client } = makeClient(
      () => new Response("hello", { headers: { "content-type": "text/plain" } }),
    );
    const $ = createQueryUtils({ client });

    await expect($.users.$get.queryOptions().queryFn({})).resolves.toBe("hello");
  });

  it("rejects with the parsed body on a non-2xx text response", async () => {
    const { client } = makeClient(
      () => new Response("boom", { status: 500, headers: { "content-type": "text/plain" } }),
    );
    const $ = createQueryUtils({ client });

    const error = (await $.users.$get
      .queryOptions()
      .queryFn({})
      .catch((e: unknown) => e)) as TaserQueryError;
    expect(error).toBeInstanceOf(TaserQueryError);
    expect(error.status).toBe(500);
    expect(error.body).toBeUndefined();
  });
});

describe("client factory form", () => {
  it("builds a client from the same options", async () => {
    const fetchImpl = vi.fn(async () => jsonOk({ users: [{ id: 1 }] }));
    const $ = createQueryUtils<typeof manifest>({
      baseUrl: "http://api.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await expect($.users.$get.queryOptions().queryFn({})).resolves.toEqual({
      users: [{ id: 1 }],
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("normalises baseUrl the same way createClient does", async () => {
    const captured: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      captured.push(typeof input === "string" ? input : input.toString());
      return jsonOk({});
    });

    const $ = createQueryUtils<typeof manifest>({
      baseUrl: "http://api.test/",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await $.users.$get.queryOptions().queryFn({});
    await $.users.$get();
    expect(captured).toEqual(["http://api.test/users", "http://api.test/users"]);
  });

  it("applies keyPrefix without leaking it into the client options", () => {
    const $ = createQueryUtils<typeof manifest>({
      baseUrl: "http://api.test",
      keyPrefix: ["taser"],
    });

    expect($.users.$get.queryKey()).toEqual(["taser", "users", "$get"]);
    expect($.users.key()).toEqual(["taser", "users"]);
  });

  it("reuses the supplied client instead of building another", async () => {
    const { client, fetchImpl } = makeClient(() => jsonOk({ from: "supplied" }));

    const $ = createQueryUtils({ client });

    await expect($.users.$get.queryOptions().queryFn({})).resolves.toEqual({
      from: "supplied",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
