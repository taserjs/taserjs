import type { QueryKey, MutationOptions, QueryOptions } from "@tanstack/query-core";
import { createClient } from "@taserjs/client";
import { describe, expectTypeOf, it } from "vitest";

import { createTanStackQueryUtils } from "../src/index.js";
import type { AppManifest } from "./fixture/routes.gen.js";

/**
 * Parity guard: the adapter must produce objects TanStack accepts *without a
 * cast*. These assertions use the real `@tanstack/query-core` types, so they
 * fail if the structural shapes ever drift from what the library requires.
 */
const api = createClient<AppManifest>({ baseUrl: "http://api.test" });
const $ = createTanStackQueryUtils(api);

describe("@tanstack/query-core compatibility", () => {
  it("queryOptions satisfies QueryOptions", () => {
    const options = $.users.$get.queryOptions({ query: { page: "1" } });

    // Assignability, not exact equality: TanStack adds optional fields we omit.
    const typed: QueryOptions<{ users: { id: number; name: string }[] }> = options;
    void typed;

    expectTypeOf<typeof options.queryKey>().toMatchTypeOf<QueryKey>();
  });

  it("queryOptions satisfies QueryOptions for dynamic segments", () => {
    const options = $.users._id.$get.queryOptions({ param: { id: "u1" } });

    const typed: QueryOptions<{ id: string; email: string }> = options;
    void typed;
  });

  it("mutationOptions satisfies MutationOptions", () => {
    const options = $.users.$post.mutationOptions();

    const typed: MutationOptions<
      { created: boolean; name: string },
      Error,
      { body: { name: string } }
    > = options;
    void typed;

    expectTypeOf<typeof options.mutationKey>().toMatchTypeOf<QueryKey>();
  });

  it("works as a queryClient.fetchQuery options bag", () => {
    const options = $.users.$get.queryOptions();
    type Context = Parameters<typeof options.queryFn>[0];

    // TanStack passes a QueryFunctionContext; `signal` is the field we consume.
    expectTypeOf<Context>().toHaveProperty("signal");
  });
});
