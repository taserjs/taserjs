import type { StandardSchemaV1 } from "@standard-schema/spec";
import { t } from "@taserjs/router";
import { json, notFound, text } from "@taserjs/router/reply";
import { blob } from "@taserjs/router/stream";
import { describe, expectTypeOf, it } from "vitest";

import {
  createClient,
  type InferRequestType,
  type InferResponseFormat,
  type InferResponseType,
  type SafeData,
} from "../src/index.js";

function schema<TInput, TOutput = TInput>(): StandardSchemaV1<TInput, TOutput> {
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: () => ({ value: undefined as unknown as TOutput }),
      types: {
        input: undefined as unknown as TInput,
        output: undefined as unknown as TOutput,
      },
    },
  };
}

const textRoute = t
  .get("/text")
  .query(schema<{ page?: string }>())
  .handler(async () => text("hello"));
const jsonRoute = t.get("/json").handler(async () => json({ ok: true }));
const binaryOrNotFoundRoute = t.get("/file").handler(async () => {
  if (Math.random() > 0.5) return notFound({ error: "missing" });
  return blob(new Blob(["bytes"]));
});

const manifest = {
  layouts: {},
  routes: {
    "/text": { GET: { layouts: [], route: textRoute } },
    "/json": { GET: { layouts: [], route: jsonRoute } },
    "/file": { GET: { layouts: [], route: binaryOrNotFoundRoute } },
  },
} as const;

const api = createClient<typeof manifest>({ baseUrl: "http://api.test" });

/**
 * `ClientResponse` defaults its format to `"json"`, so these helpers regressed to `never` / `unknown`
 * for any non-JSON route before the format slot was widened.
 */
describe("non-JSON route inference", () => {
  it("infers the request type for a text route", () => {
    type Args = InferRequestType<typeof api.text.$get>;

    expectTypeOf<Args>().not.toBeNever();
    expectTypeOf<NonNullable<Args>>().toHaveProperty("query");
  });

  it("infers the response type for a text route", () => {
    expectTypeOf<InferResponseType<typeof api.text.$get>>().toEqualTypeOf<string>();
  });

  it("still infers JSON routes", () => {
    expectTypeOf<InferResponseType<typeof api.json.$get>>().toEqualTypeOf<{ ok: boolean }>();
  });
});

describe("json accessor narrowing", () => {
  it("is never on a text route and callable on a JSON route", () => {
    // Never invoked: the body only has to compile (or not).
    const check = async () => {
      const text = await api.text.$get();
      // @ts-expect-error - a text route has no `json()` accessor
      await text.json();

      const json = await api.json.$get();
      const value: { ok: boolean } = await json.json();
      await text.text();
      await json.text();
      return value;
    };
    void check;

    type TextJson = Awaited<ReturnType<typeof api.text.$get>>["json"];
    type JsonJson = Awaited<ReturnType<typeof api.json.$get>>["json"];

    expectTypeOf<TextJson>().toEqualTypeOf<never>();
    expectTypeOf<JsonJson>().toEqualTypeOf<() => Promise<{ ok: boolean }>>();
  });

  it("ignores non-2xx error formats when inferring the 2xx response format", () => {
    expectTypeOf<InferResponseFormat<typeof api.file.$get>>().toEqualTypeOf<"binary">();
    expectTypeOf<SafeData<ReturnType<typeof api.file.$get>>>().toEqualTypeOf<Blob>();

    type FileJson = Awaited<ReturnType<typeof api.file.$get>>["json"];
    expectTypeOf<FileJson>().toEqualTypeOf<never>();
  });
});
