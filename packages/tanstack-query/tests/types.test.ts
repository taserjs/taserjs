import { createClient, type ClientResponse, type InferRequestType } from "@taserjs/client";
import { describe, expectTypeOf, it } from "vitest";

import {
  createQueryUtils,
  type AdapterOutput,
  type AdapterQueryOutput,
  type TaserQueryOptions,
} from "../src/index.js";
import type { AppManifest } from "./fixture/routes.gen.js";

const api = createClient<AppManifest>({ baseUrl: "http://api.test" });
const $ = createQueryUtils<AppManifest>({ baseUrl: "http://api.test" });

/**
 * Direct assignability, not `expectTypeOf(...).returns`: the decorated leaf is an
 * intersection, and `ReturnType` over one collapses to `any`, making it vacuous.
 */
type IsAny<T> = 0 extends 1 & T ? true : false;

describe("inference is concrete, never any", () => {
  it("does not degrade the client payload to any", () => {
    const options = $.users.$get.queryOptions();
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;
    expectTypeOf<IsAny<Payload>>().toEqualTypeOf<false>();
  });

  it("does not degrade a dynamic-segment payload to any", () => {
    const options = $.users._id.$get.queryOptions({ param: { id: "u1" } });
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;
    expectTypeOf<IsAny<Payload>>().toEqualTypeOf<false>();
  });

  it("does not degrade a mutation result to any", () => {
    const options = $.users.$post.mutationOptions();
    type Payload = Awaited<ReturnType<typeof options.mutationFn>>;
    expectTypeOf<IsAny<Payload>>().toEqualTypeOf<false>();
  });
});

describe("queryOptions payloads", () => {
  it("carries the handler's response payload", () => {
    const options = $.users.$get.queryOptions();
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<{ users: { id: number; name: string }[] }>();
    expectTypeOf(options).toMatchTypeOf<TaserQueryOptions<Payload>>();
  });

  it("stays available on a non-JSON route", () => {
    // The client method resolves `ClientResponse<string, "text">`, which must still satisfy the
    // adapter's method constraint.
    const options = $.text.$get.queryOptions({ query: { page: "1" } });
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<string>();
    expectTypeOf($.text.$get.queryKey).toBeCallableWith({ query: { page: "1" } });
  });

  it("derives decoded payload types for binary and empty routes", () => {
    type BufferMethod = () => Promise<ClientResponse<ArrayBuffer | Uint8Array, "binary">>;
    type EmptyMethod = () => Promise<ClientResponse<null, "json">>;
    type RedirectMethod = () => Promise<ClientResponse<null, "redirect">>;

    expectTypeOf<AdapterOutput<BufferMethod>>().toEqualTypeOf<Blob>();
    expectTypeOf<AdapterOutput<EmptyMethod>>().toEqualTypeOf<null | undefined>();
    expectTypeOf<AdapterOutput<RedirectMethod>>().toEqualTypeOf<undefined>();
  });

  it("widens only empty query payloads to null", () => {
    type PlainMethod = () => Promise<ClientResponse<{ ok: boolean }, "json">>;
    type EmptyMethod = () => Promise<ClientResponse<null, "json">>;

    // TanStack rejects `undefined` query data, so an empty success resolves `null`…
    expectTypeOf<AdapterQueryOutput<EmptyMethod>>().toEqualTypeOf<null>();
    // …while an ordinary payload keeps its exact type.
    expectTypeOf<AdapterQueryOutput<PlainMethod>>().toEqualTypeOf<{ ok: boolean }>();
    // Mutations are untouched: they still surface the raw decoded value.
    expectTypeOf<AdapterOutput<EmptyMethod>>().toEqualTypeOf<null | undefined>();
  });

  it("carries payloads through dynamic segments", () => {
    const options = $.users._id.$get.queryOptions({ param: { id: "u1" } });
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<{ id: string; email: string }>();
    // Negative control: the payload is the route's shape, not something else.
    // @ts-expect-error - `email` is the only address field on this payload
    const wrong: Payload = { phone: "123" };
    void wrong;
  });
});

describe("input enforcement", () => {
  it("requires input when the route has required path params", () => {
    // @ts-expect-error - `param.id` is required for /users/:id
    $.users._id.$get.queryKey();
  });

  it("accepts input that satisfies the route schemas", () => {
    expectTypeOf($.users._id.$get.queryKey).toBeCallableWith({ param: { id: "u1" } });
    expectTypeOf($.users.$get.queryKey).toBeCallableWith({ query: { page: "2" } });
  });
});

describe("mutationOptions", () => {
  it("uses the route's input as the variables type", () => {
    const options = $.users.$post.mutationOptions();
    type Variables = Parameters<typeof options.mutationFn>[0];

    expectTypeOf<Variables>().toEqualTypeOf<InferRequestType<typeof api.users.$post>>();
  });

  it("carries the response type into the mutation result", () => {
    const options = $.users.$post.mutationOptions();
    type Payload = Awaited<ReturnType<typeof options.mutationFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<{ created: boolean; name: string }>();
  });

  it("infers caller variables from mapInput", () => {
    const options = $.users.$post.mutationOptions({
      mapInput: (variables: { name: string }) => ({ body: variables }),
    });

    expectTypeOf(options.mutationFn).toBeCallableWith({ name: "Ann" }, {});
  });
});

describe("leaf shape", () => {
  it("stays callable with the original client signature", () => {
    expectTypeOf($.users.$get).toBeCallableWith({ query: { page: "1" } });
  });

  it("has no query helpers on mutation verbs", () => {
    // @ts-expect-error - $post is a mutation; queryOptions is not exposed
    void $.users.$post.queryOptions;
  });
});

describe("key() typing", () => {
  it("exists on branches and leaves", () => {
    expectTypeOf($.users.key).toBeFunction();
    expectTypeOf($.users.$get.key).toBeFunction();
    expectTypeOf($.key).toBeFunction();
  });

  it("returns a readonly key", () => {
    expectTypeOf($.users.key()).toEqualTypeOf<readonly unknown[]>();
  });
});

describe("client factory form", () => {
  it("infers the manifest from the type argument", () => {
    const options = $.users._id.$get.queryOptions({ param: { id: "u1" } });
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<{ id: string; email: string }>();
  });

  it("accepts a pre-built client and keeps its exact type", () => {
    const decorated = createQueryUtils({ client: api });
    const options = decorated.users._id.$get.queryOptions({ param: { id: "u1" } });
    type Payload = Awaited<ReturnType<typeof options.queryFn>>;

    expectTypeOf<Payload>().toEqualTypeOf<{ id: string; email: string }>();
  });

  it("rejects mixing the two forms", () => {
    // @ts-expect-error - `baseUrl` belongs to the factory branch, not the client branch
    createQueryUtils({ client: api, baseUrl: "http://api.test" });
  });
});

describe("mutationKey() typing", () => {
  it("exists on mutation verbs only", () => {
    expectTypeOf($.users.$post.mutationKey).toBeFunction();
    // @ts-expect-error - $get is a query; mutationKey is not exposed
    void $.users.$get.mutationKey;
  });

  it("returns a readonly key", () => {
    expectTypeOf($.users.$post.mutationKey()).toEqualTypeOf<readonly unknown[]>();
  });
});
