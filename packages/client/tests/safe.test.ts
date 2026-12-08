import type { StandardSchemaV1 } from "@standard-schema/spec";
import { t } from "@taserjs/router";
import { json, noContent, ok, text } from "@taserjs/router/reply";
import { blob, buffer, pipe } from "@taserjs/router/stream";
import { describe, expect, it, vi } from "vitest";

import { createClient } from "../src/index.js";
import { safe } from "../src/safe.js";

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

const userRoute = t
  .get("/users/:id")
  .params(schema<{ id: string }>())
  .returns({ 200: schema<{ id: string; email: string }>(), 404: schema<{ message: string }>() })
  .handler(async () => json({ id: "u1", email: "a@b.c" }));

const plainRoute = t.get("/plain").handler(async () => json({ ok: true }));
const textRoute = t.get("/text").handler(async () => text("hello"));
const fileRoute = t.get("/file").handler(async () => blob(new Blob(["x"])));
const bufferRoute = t.get("/buffer").handler(async () => buffer(new Uint8Array([1])));
const noContentRoute = t.get("/empty").handler(async () => noContent());
const streamRoute = t.get("/stream").handler(async () => pipe(new ReadableStream()));

const manifest = {
  layouts: {},
  routes: {
    "/users/:id": { GET: { layouts: [], route: userRoute } },
    "/plain": { GET: { layouts: [], route: plainRoute } },
    "/text": { GET: { layouts: [], route: textRoute } },
    "/file": { GET: { layouts: [], route: fileRoute } },
    "/buffer": { GET: { layouts: [], route: bufferRoute } },
    "/empty": { GET: { layouts: [], route: noContentRoute } },
    "/stream": { GET: { layouts: [], route: streamRoute } },
  },
} as const;

function makeClient(responder: () => Response) {
  const fetchImpl = vi.fn(async () => responder());
  const api = createClient<typeof manifest>({
    baseUrl: "http://api.test",
    fetch: fetchImpl as unknown as typeof fetch,
  });
  return api;
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/**
 * Rebuilds a reply helper's response as a plain `Response`, which drops the `_format` expando a
 * helper attaches. Only the `x-taser-format` header survives, so these fixtures exercise the
 * header-based decoding path rather than the in-process expando a real network call never has.
 */
const overTheWire = (res: Response): Response =>
  new Response(res.body, { status: res.status, headers: res.headers });

describe("safe() runtime", () => {
  it("returns data on success", async () => {
    const api = makeClient(() => jsonResponse({ id: "u1", email: "a@b.c" }));
    const result = await safe(api.users._id.$get({ param: { id: "u1" } }));

    expect(result.isSuccess).toBe(true);
    expect(result.data).toEqual({ id: "u1", email: "a@b.c" });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(200);
  });

  it("returns the parsed error body on failure instead of throwing", async () => {
    const api = makeClient(() => jsonResponse({ message: "nope" }, 404));
    const result = await safe(api.users._id.$get({ param: { id: "x" } }));

    expect(result.isSuccess).toBe(false);
    expect(result.status).toBe(404);
    expect(result.error).toEqual({ message: "nope" });
    expect(result.data).toBeUndefined();
  });

  it("reads a text payload as text", async () => {
    const api = makeClient(
      () => new Response("hello", { headers: { "content-type": "text/plain; charset=utf-8" } }),
    );
    const result = await safe(api.text.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBe("hello");
  });

  it("reads a binary payload as a Blob rather than failing on json()", async () => {
    const api = makeClient(
      () =>
        new Response(new Blob(["bytes"]), {
          headers: { "content-type": "application/octet-stream" },
        }),
    );
    const result = await safe(api.file.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBeInstanceOf(Blob);
  });

  it("leaves error undefined when the failure body is not JSON", async () => {
    const api = makeClient(
      () => new Response("boom", { status: 500, headers: { "content-type": "text/plain" } }),
    );
    const result = await safe(api.plain.$get());

    expect(result.isSuccess).toBe(false);
    expect(result.status).toBe(500);
    expect(result.error).toBeUndefined();
  });

  it("still rejects on a transport failure", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    });
    const api = createClient<typeof manifest>({
      baseUrl: "http://api.test",
      fetch: fetchImpl as unknown as typeof fetch,
    });

    await expect(safe(api.plain.$get())).rejects.toThrow("offline");
  });

  it("exposes the raw response for escape hatches", async () => {
    const api = makeClient(() => jsonResponse({ ok: true }));
    const result = await safe(api.plain.$get());

    expect(result.response).toBeInstanceOf(Response);
    expect(result.response.headers.get("content-type")).toContain("application/json");
  });

  it("treats 204 as a successful empty payload", async () => {
    const api = makeClient(() => new Response(null, { status: 204 }));
    const result = await safe(api.plain.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBeUndefined();
  });

  it("tolerates an empty JSON body instead of throwing", async () => {
    const api = makeClient(
      () => new Response("", { headers: { "content-type": "application/json" } }),
    );
    const result = await safe(api.plain.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBeUndefined();
  });

  it("returns undefined only when JSON parsing fails, letting body-read errors reject", async () => {
    const api = makeClient(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error("stream broke"));
            },
          }),
          { headers: { "content-type": "application/json" } },
        ),
    );

    await expect(safe(api.plain.$get())).rejects.toThrow("stream broke");
  });

  it("tolerates malformed JSON on error responses while letting body-read errors reject", async () => {
    const malformedApi = makeClient(
      () => new Response("{bad", { status: 500, headers: { "content-type": "application/json" } }),
    );
    const malformed = await safe(malformedApi.plain.$get());
    expect(malformed.isSuccess).toBe(false);
    expect(malformed.status).toBe(500);
    expect(malformed.error).toBeUndefined();

    const brokenStreamApi = makeClient(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error("error stream broke"));
            },
          }),
          { status: 500, headers: { "content-type": "application/json" } },
        ),
    );
    await expect(safe(brokenStreamApi.plain.$get())).rejects.toThrow("error stream broke");
  });

  it("honours the transported format over the content type", async () => {
    // A JSON-typed Blob would be decoded as JSON without the format header.
    const api = makeClient(() =>
      overTheWire(blob(new Blob(['{"a":1}'], { type: "application/json" }))),
    );
    const result = await safe(api.file.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBeInstanceOf(Blob);
    expect("_format" in result.response).toBe(false);
  });

  it("resolves a stream route without waiting for the body to finish", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("chunk"));
        // Left open on purpose: reading it as JSON would never resolve.
      },
    });
    const api = makeClient(() => overTheWire(pipe(stream)));

    const result = await safe(api.stream.$get());

    expect(result.isSuccess).toBe(true);
    expect(result.data).toBe(stream);
    expect("_format" in result.response).toBe(false);
  });

  it("decodes empty ok() and binary ok() responses according to their stamped format", async () => {
    const emptyApi = makeClient(() => overTheWire(ok()));
    const emptyResult = await safe(emptyApi.plain.$get());
    expect(emptyResult.isSuccess).toBe(true);
    expect(emptyResult.data).toBeUndefined();

    const binaryApi = makeClient(() => overTheWire(ok(new Uint8Array([1, 2, 3]))));
    const binaryResult = await safe(binaryApi.file.$get());
    expect(binaryResult.isSuccess).toBe(true);
    expect(binaryResult.data).toBeInstanceOf(Blob);
  });
});

describe("safe() types", () => {
  it("narrows data to the handler payload on the success branch", () => {
    const api = makeClient(() => jsonResponse({ ok: true }));

    const check = safe(api.plain.$get()).then((result) => {
      if (!result.isSuccess) return;
      // Concrete payload, not `any` and not `unknown`.
      // @ts-expect-error - `data` is { ok: boolean }
      const wrong: { nope: number } = result.data;
      const ok: { ok: boolean } = result.data;
      return wrong ?? ok;
    });
    void check;
  });

  it("carries a string payload for text routes", () => {
    const api = makeClient(() => new Response("x"));

    const check = safe(api.text.$get()).then((result) => {
      if (!result.isSuccess) return;
      const value: string = result.data;
      return value;
    });
    void check;
  });

  it("carries a Blob payload for binary routes", () => {
    const api = makeClient(() => new Response("x"));

    const check = safe(api.file.$get()).then((result) => {
      if (!result.isSuccess) return;
      const value: Blob = result.data;
      return value;
    });
    void check;
  });

  it("derives a Blob for buffer() routes rather than their ArrayBuffer payload", () => {
    const api = makeClient(() => new Response("x"));

    const check = safe(api.buffer.$get()).then((result) => {
      if (!result.isSuccess) return;
      // The decoder reads these as a Blob, so the type must not claim ArrayBuffer.
      // @ts-expect-error - `data` is a Blob
      const bytes: ArrayBuffer = result.data;
      const value: Blob = result.data;
      return bytes ?? value;
    });
    void check;
  });

  it("admits undefined for a 204 success", () => {
    const api = makeClient(() => new Response(null, { status: 204 }));

    const check = safe(api.empty.$get()).then((result) => {
      if (!result.isSuccess) return;
      const value: null | undefined = result.data;
      return value;
    });
    void check;
  });

  it("types the failure branch as a status number", () => {
    const api = makeClient(() => jsonResponse({ ok: true }));

    const check = safe(api.plain.$get()).then((result) => {
      if (result.isSuccess) return;
      const status: number = result.status;
      return status;
    });
    void check;
  });
});
