import { partialMatchKey } from "@tanstack/query-core";
import { createClient } from "@taserjs/client";
import { describe, expect, it, vi } from "vitest";

import { createQueryUtils } from "../src/index.js";
import type { AppManifest } from "./fixture/routes.gen.js";

/** TanStack matches keys by prefix, so assert with the function it actually uses. */
const partialMatch = (full: readonly unknown[], prefix: readonly unknown[]): boolean =>
  partialMatchKey(full as never[], prefix as never[]);

function makeClient() {
  const fetchImpl = vi.fn(
    async () =>
      new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      }),
  );
  return createClient<AppManifest>({
    baseUrl: "http://api.test",
    fetch: fetchImpl as unknown as typeof fetch,
  });
}

describe("key()", () => {
  it("returns the branch path as a partial key", () => {
    const $ = createQueryUtils({ client: makeClient() });

    expect($.users.key()).toEqual(["users"]);
    expect($.key()).toEqual([]);
  });

  it("prefixes with keyPrefix", () => {
    const $ = createQueryUtils({ client: makeClient(), keyPrefix: ["taser"] });

    expect($.users.key()).toEqual(["taser", "users"]);
    expect($.key()).toEqual(["taser"]);
  });

  it("is a prefix of every full key beneath the branch", () => {
    const $ = createQueryUtils({ client: makeClient() });

    const prefix = $.users.key();
    const full = $.users.$get.queryKey({ query: { page: "1" } });

    // TanStack matches by prefix, so every element must line up.
    expect(full.slice(0, prefix.length)).toEqual(prefix);
  });

  it("works on the leaf too, matching its query key", () => {
    const $ = createQueryUtils({ client: makeClient() });

    const leafPrefix = $.users.$get.key();
    const full = $.users.$get.queryKey();

    expect(full.slice(0, leafPrefix.length)).toEqual(leafPrefix);
  });

  it("keeps a dynamic segment's position so the branch key prefixes its query key", () => {
    const $ = createQueryUtils({ client: makeClient() });

    const prefix = $.users._id.$get.key();
    const full = $.users._id.$get.queryKey({ param: { id: "u1" } });

    expect(prefix).toEqual(["users", ["id"]]);
    expect(partialMatch(full, prefix)).toBe(true);
    // The segment stays in place rather than being dropped and appended.
    expect(full).toEqual(["users", ["id", "u1"], "$get"]);
  });

  it("leaves static branch prefixes unchanged", () => {
    const $ = createQueryUtils({ client: makeClient(), keyPrefix: ["taser"] });

    expect($.users.key()).toEqual(["taser", "users"]);
    expect($.key()).toEqual(["taser"]);
  });

  it("keeps a stable function reference on branches", () => {
    const $ = createQueryUtils({ client: makeClient() });

    expect($.users.key).toBe($.users.key);
  });

  it("preserves traversal into routes with a `key` segment while keeping key() callable", async () => {
    const captured: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      captured.push(typeof input === "string" ? input : input.toString());
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    });
    const manifest = {
      routes: {
        "/key": { GET: {} },
        "/users/key": { GET: {} },
      },
    } as const;
    const $ = createQueryUtils<typeof manifest>({
      baseUrl: "http://api.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    expect($.key()).toEqual([]);
    expect($.key.key()).toEqual(["key"]);
    expect($.key.$get.queryKey()).toEqual(["key", "$get"]);

    expect($.users.key()).toEqual(["users"]);
    expect($.users.key.key()).toEqual(["users", "key"]);
    expect($.users.key.$get.queryKey()).toEqual(["users", "key", "$get"]);

    await expect($.users.key.$get.queryOptions().queryFn({})).resolves.toEqual({ ok: true });
    expect(captured).toEqual(["http://api.test/users/key"]);
  });
});

describe("mutationKey()", () => {
  it("returns the default key mutationOptions uses", () => {
    const $ = createQueryUtils({ client: makeClient() });

    expect($.users.$post.mutationKey()).toEqual(["users", "$post"]);
    expect($.users.$post.mutationOptions().mutationKey).toEqual($.users.$post.mutationKey());
  });

  it("honours an explicit override", () => {
    const $ = createQueryUtils({ client: makeClient() });

    expect($.users.$post.mutationKey({ mutationKey: ["custom"] })).toEqual(["custom"]);
  });

  it("is undefined on query verbs", () => {
    const $ = createQueryUtils({ client: makeClient() });

    expect(($.users.$get as unknown as Record<string, unknown>).mutationKey).toBeUndefined();
  });

  it("is a prefix of the branch's full keys when prefixed", () => {
    const $ = createQueryUtils({ client: makeClient(), keyPrefix: ["taser"] });

    const prefix = $.users.key();
    const full = $.users.$get.queryKey();

    expect(prefix).toEqual(["taser", "users"]);
    expect(full.slice(0, prefix.length)).toEqual(prefix);
  });

  it("normalizes dynamic segments so branch key() prefixes dynamic mutationKey()", () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          headers: { "content-type": "application/json" },
        }),
    );
    const dynamicManifest = {
      routes: { "/users/:id": { DELETE: {} } },
    } as const;
    const $ = createQueryUtils<typeof dynamicManifest>({
      baseUrl: "http://api.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    const prefix = $.users._id.key();
    const key = $.users._id.$delete.mutationKey();

    expect(key).toEqual(["users", ["id"], "$delete"]);
    expect(partialMatch(key, prefix)).toBe(true);
    expect($.users[":id"].$delete.mutationKey()).toEqual(key);
  });
});
