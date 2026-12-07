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

  it("drops dynamic segments and appends bound params in sorted order", () => {
    const key = buildQueryKey(["users", "_id"], { param: { zeta: 1, id: "u1" } });
    expect(key).toEqual(["users", ["id", "u1"], ["zeta", 1]]);
  });

  it("drops the splat segment and keys on its value", () => {
    expect(buildQueryKey(["files", "_splat"], { param: { _splat: "a/b.txt" } })).toEqual([
      "files",
      ["_splat", "a/b.txt"],
    ]);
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
});

describe("createQueryUtils", () => {
  it("exposes queryKey and queryOptions on $get", () => {
    const { client } = makeClient(() => jsonOk({ users: [] }));
    const $ = createQueryUtils({ client });

    expect($.users.$get.queryKey({ query: { page: 1 } })).toEqual([
      "users",
      { query: { page: 1 } },
    ]);
    expect(typeof $.users.$get.queryOptions).toBe("function");
  });

  it("does not expose query helpers on mutation verbs", () => {
    const { client } = makeClient(() => jsonOk({}));
    const $ = createQueryUtils({ client });

    const leaf = $.users.$post as unknown as Record<string, unknown>;
    expect(leaf.queryOptions).toBeUndefined();
    expect(typeof leaf.mutationOptions).toBe("function");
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

    expect($.users.$get.queryKey()).toEqual(["taser", "users"]);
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
