import { createClient } from "@taserjs/client";
import { describe, expect, it, vi } from "vitest";

import { createTanStackQueryUtils } from "../src/index.js";
import type { AppManifest } from "./fixture/routes.gen.js";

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
    const $ = createTanStackQueryUtils(makeClient());

    expect($.users.key()).toEqual(["users"]);
    expect($.key()).toEqual([]);
  });

  it("prefixes with keyPrefix", () => {
    const $ = createTanStackQueryUtils(makeClient(), { keyPrefix: ["taser"] });

    expect($.users.key()).toEqual(["taser", "users"]);
    expect($.key()).toEqual(["taser"]);
  });

  it("is a prefix of every full key beneath the branch", () => {
    const $ = createTanStackQueryUtils(makeClient());

    const prefix = $.users.key();
    const full = $.users.$get.queryKey({ query: { page: "1" } });

    // TanStack matches by prefix, so every element must line up.
    expect(full.slice(0, prefix.length)).toEqual(prefix);
  });

  it("works on the leaf too, matching its query key", () => {
    const $ = createTanStackQueryUtils(makeClient());

    const leafPrefix = $.users.$get.key();
    const full = $.users.$get.queryKey();

    expect(full.slice(0, leafPrefix.length)).toEqual(leafPrefix);
  });

  it("ignores the options bag (oRPC accepts one for symmetry)", () => {
    const $ = createTanStackQueryUtils(makeClient());

    expect($.users.key({ type: "query" })).toEqual(["users"]);
  });
});

describe("mutationKey()", () => {
  it("returns the default key mutationOptions uses", () => {
    const $ = createTanStackQueryUtils(makeClient());

    expect($.users.$post.mutationKey()).toEqual(["users", "$post"]);
    expect($.users.$post.mutationOptions().mutationKey).toEqual($.users.$post.mutationKey());
  });

  it("honours an explicit override", () => {
    const $ = createTanStackQueryUtils(makeClient());

    expect($.users.$post.mutationKey({ mutationKey: ["custom"] })).toEqual(["custom"]);
  });

  it("is undefined on query verbs", () => {
    const $ = createTanStackQueryUtils(makeClient());

    expect(($.users.$get as unknown as Record<string, unknown>).mutationKey).toBeUndefined();
  });

  it("is a prefix of the branch's full keys when prefixed", () => {
    const $ = createTanStackQueryUtils(makeClient(), { keyPrefix: ["taser"] });

    const prefix = $.users.key();
    const full = $.users.$get.queryKey();

    expect(prefix).toEqual(["taser", "users"]);
    expect(full.slice(0, prefix.length)).toEqual(prefix);
  });
});
