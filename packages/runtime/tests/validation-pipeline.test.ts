import type { StandardSchemaV1 } from "@taserjs/router";
import { t } from "@taserjs/router";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { createTaserApp } from "../src/index.js";

// Helper to create a Standard Schema
function createNumberCoerceSchema(key: string): StandardSchemaV1<unknown, Record<string, any>> {
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate(value: unknown) {
        if (typeof value !== "object" || value === null) {
          return { issues: [{ message: "Expected object", path: [key] }] };
        }
        const record = value as Record<string, unknown>;
        const raw = record[key];
        const num = Number(raw);
        if (isNaN(num)) {
          return {
            issues: [
              {
                message: `Expected valid number for ${key}`,
                path: [key],
              },
            ],
          };
        }
        return {
          value: { ...record, [key]: num },
        };
      },
    },
  };
}

function createStringSchema(key: string): StandardSchemaV1<unknown, Record<string, any>> {
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate(value: unknown) {
        if (typeof value !== "object" || value === null) {
          return { issues: [{ message: "Expected object", path: [key] }] };
        }
        const record = value as Record<string, unknown>;
        // Purposely return an object with ONLY this key to simulate schemas stripping unknown keys
        return {
          value: { [key]: String(record[key] ?? "") },
        };
      },
    },
  };
}

describe("Standard Schema Bidirectional Validation Pipeline", () => {
  it("coerces params and mutates req.params in-place", async () => {
    let capturedParams: unknown;

    const route = t
      .get("/users/:id")
      .params(createNumberCoerceSchema("id"))
      .handler(({ req }) => {
        capturedParams = req.params;
        return Response.json({ id: req.params.id });
      });

    const app = createTaserApp({
      routes: {
        "/users/:id": {
          GET: { route },
        },
      },
    });

    const res = await app.request("http://localhost/users/123");
    expect(res.status).toBe(200);
    expect(capturedParams).toEqual({ id: 123 });
    const data = await res.json();
    expect(data).toEqual({ id: 123 });
  });

  it("coerces query and mutates req.query in-place", async () => {
    let capturedQuery: unknown;

    const route = t
      .get("/items")
      .query(createNumberCoerceSchema("page"))
      .handler(({ req }) => {
        capturedQuery = req.query;
        return Response.json({ page: req.query.page });
      });

    const app = createTaserApp({
      routes: {
        "/items": {
          GET: { route },
        },
      },
    });

    const res = await app.request("http://localhost/items?page=5");
    expect(res.status).toBe(200);
    expect(capturedQuery).toEqual({ page: 5 });
    const data = await res.json();
    expect(data).toEqual({ page: 5 });
  });

  it("extracts and validates json body, mutating req.body in-place", async () => {
    let capturedBody: unknown;

    const route = t
      .post("/items")
      .body(createNumberCoerceSchema("count"), "json")
      .handler(({ req }) => {
        capturedBody = req.body;
        return Response.json({ count: (req.body as any).count });
      });

    const app = createTaserApp({
      routes: {
        "/items": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ count: "42" }),
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toEqual({ count: 42 });
  });

  it("formats unhandled ValidationError into HTTP 422 { errors: issues }", async () => {
    const route = t
      .get("/users/:id")
      .params(createNumberCoerceSchema("id"))
      .handler(() => Response.json({ ok: true }));

    const app = createTaserApp({
      routes: {
        "/users/:id": {
          GET: { route },
        },
      },
    });

    const res = await app.request("http://localhost/users/not-a-number");
    expect(res.status).toBe(422);

    const body = await res.json();
    expect(body).toHaveProperty("errors");
    expect(Array.isArray(body.errors)).toBe(true);
    expect(body.errors[0].message).toBe("Expected valid number for id");
    expect(body.errors[0].path).toEqual(["id"]);
  });

  it("enforces 415 unsupportedMediaType rejection when Content-Type mismatches declared bodyMode", async () => {
    const route = t
      .post("/upload")
      .body(createNumberCoerceSchema("count"), "json")
      .handler(() => Response.json({ ok: true }));

    const app = createTaserApp({
      routes: {
        "/upload": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/upload", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "not json",
    });

    expect(res.status).toBe(415);
    const body = await res.json();
    expect(body).toHaveProperty("message");
    expect(body.message).toContain("Unsupported Media Type");
  });

  it("extracts and validates urlencoded body via createTaserApp", async () => {
    let capturedBody: unknown;

    const urlencodedSchema = createNumberCoerceSchema("amount");

    const route = t
      .post("/payment")
      .body(urlencodedSchema, "urlencoded")
      .handler(({ req }) => {
        capturedBody = req.body;
        return Response.json(req.body);
      });

    const app = createTaserApp({
      routes: {
        "/payment": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/payment", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "amount=99",
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toEqual({ amount: 99 });
  });

  it("validates schemas declared on t.middleware() before its logic runs", async () => {
    let mwExecuted = false;

    const stepperMw = t
      .middleware()
      .query(createNumberCoerceSchema("step"))
      .handler(async ({ req }, next) => {
        expect(req.query.step).toBe(3);
        mwExecuted = true;
        return await next();
      });

    const route = t
      .get("/stepper")
      .use(stepperMw)
      .handler(({ req }) => Response.json({ step: req.query.step }));

    const app = createTaserApp({
      routes: {
        "/stepper": {
          GET: { route },
        },
      },
    });

    const res = await app.request("http://localhost/stepper?step=3");
    expect(res.status).toBe(200);
    expect(mwExecuted).toBe(true);
    const data = await res.json();
    expect(data.step).toBe(3);

    const failRes = await app.request("http://localhost/stepper?step=invalid");
    expect(failRes.status).toBe(422);
  });

  it("executes layout middlewares with schemas before downstream route handler", async () => {
    let layoutValidated = false;

    const queryMw = t
      .middleware()
      .query(createNumberCoerceSchema("limit"))
      .handler(async ({ req }, next) => {
        expect(req.query.limit).toBe(10);
        layoutValidated = true;
        return await next();
      });

    const layout = t.layout("/*").use(queryMw);

    const route = t.get("/test").handler(({ req }) => {
      return Response.json({ limit: (req.query as any).limit });
    });

    const app = createTaserApp({
      layouts: {
        "/*": layout,
      },
      routes: {
        "/test": {
          GET: {
            layouts: ["/*"],
            route,
          },
        },
      },
    });

    const res = await app.request("http://localhost/test?limit=10");
    expect(res.status).toBe(200);
    expect(layoutValidated).toBe(true);
    const data = await res.json();
    expect(data.limit).toBe(10);

    const failRes = await app.request("http://localhost/test?limit=invalid");
    expect(failRes.status).toBe(422);
  });

  it("preserves non-validated keys across layout and handler schema validation", async () => {
    // Layout validates query 'token'
    const tokenSchema = createStringSchema("token");
    const layoutMw = t
      .middleware()
      .query(tokenSchema)
      .handler(async (_args, next) => {
        return await next();
      });
    const layout = t.layout("/*").use(layoutMw);

    // Route validates query 'page'
    const pageSchema = createNumberCoerceSchema("page");
    const route = t
      .get("/multi-query")
      .query(pageSchema)
      .handler(({ req }) => {
        return Response.json({
          token: req.query.token,
          page: req.query.page,
          extra: req.query.extra,
        });
      });

    const app = createTaserApp({
      layouts: {
        "/*": layout,
      },
      routes: {
        "/multi-query": {
          GET: {
            layouts: ["/*"],
            route,
          },
        },
      },
    });

    const res = await app.request(
      "http://localhost/multi-query?token=secret123&page=5&extra=unvalidated",
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.token).toBe("secret123");
    expect(data.page).toBe(5);
    expect(data.extra).toBe("unvalidated");
  });

  it("stores .returns(Record<StatusCode, Schema>) on route definitions", () => {
    const schema200 = createNumberCoerceSchema("id");
    const schema400 = createNumberCoerceSchema("error");

    const route = t
      .get("/check")
      .returns({ 200: schema200, 400: schema400 })
      .handler(() => Response.json({ ok: true }));

    expect(route.returns).toBeDefined();
    expect(route.returns?.[200]).toBe(schema200);
    expect(route.returns?.[400]).toBe(schema400);
  });

  it("allows middleware to catch ValidationError before app.onError", async () => {
    const mw = async (_args: any, next: any) => {
      try {
        return await next();
      } catch (err: any) {
        if (err.name === "ValidationError") {
          return Response.json({ customHandled: true }, { status: 400 });
        }
        throw err;
      }
    };

    const route = t
      .get("/protected/:id")
      .use(mw)
      .params(createNumberCoerceSchema("id"))
      .handler(() => Response.json({ ok: true }));

    const app = createTaserApp({
      routes: {
        "/protected/:id": {
          GET: { route },
        },
      },
    });

    const res = await app.request("http://localhost/protected/invalid");
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data).toEqual({ customHandled: true });
  });

  it("extracts and validates form body (multipart)", async () => {
    let capturedBody: unknown;

    const formSchema: StandardSchemaV1<Record<string, unknown>, Record<string, unknown>> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate(value: unknown) {
          const rec = value as Record<string, unknown>;
          return { value: { ...rec, title: String(rec.title).toUpperCase() } };
        },
      },
    };

    const route = t
      .post("/upload")
      .body(formSchema, "form")
      .handler(({ req }) => {
        capturedBody = req.body;
        return Response.json(req.body);
      });

    const app = createTaserApp({
      routes: {
        "/upload": {
          POST: { route },
        },
      },
    });

    const formData = new FormData();
    formData.append("title", "my document");

    const res = await app.request("http://localhost/upload", {
      method: "POST",
      body: formData,
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toEqual({ title: "MY DOCUMENT" });
  });

  it("extracts and validates text body", async () => {
    let capturedBody: unknown;

    const textSchema: StandardSchemaV1<string, string> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate(value: unknown) {
          return { value: (value as string).trim() };
        },
      },
    };

    const route = t
      .post("/raw-text")
      .body(textSchema, "text")
      .handler(({ req }) => {
        capturedBody = req.body;
        return Response.json({ text: req.body });
      });

    const app = createTaserApp({
      routes: {
        "/raw-text": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/raw-text", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "   trimmed text   ",
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toBe("trimmed text");
  });

  it("extracts and passes raw request for raw mode", async () => {
    let capturedBody: unknown;

    const rawSchema: StandardSchemaV1<Request, Request> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate(value: unknown) {
          return { value: value as Request };
        },
      },
    };

    const route = t
      .post("/stream")
      .body(rawSchema, "raw")
      .handler(({ req }) => {
        capturedBody = req.body;
        return Response.json({ isRequest: req.body instanceof Request });
      });

    const app = createTaserApp({
      routes: {
        "/stream": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/stream", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: "binary-payload",
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toBeInstanceOf(Request);
  });

  it("skips body parsing when route has no body schema", async () => {
    let capturedBody: unknown;

    const route = t.post("/no-schema").handler(({ req }) => {
      capturedBody = req.body;
      return Response.json({ bodyParsed: req.body !== undefined });
    });

    const app = createTaserApp({
      routes: {
        "/no-schema": {
          POST: { route },
        },
      },
    });

    const res = await app.request("http://localhost/no-schema", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ hello: "world" }),
    });

    expect(res.status).toBe(200);
    expect(capturedBody).toBeUndefined();
  });

  describe("Standalone Validator Middleware (t.middleware() without .handler())", () => {
    it("validates query via standalone validator middleware and coerces req.query", async () => {
      let capturedQuery: unknown;
      const validateQuery = t.middleware().query(createNumberCoerceSchema("page"));

      const route = t
        .get("/items")
        .use(validateQuery)
        .handler(({ req }) => {
          capturedQuery = req.query;
          return Response.json({ page: req.query.page });
        });

      const app = createTaserApp({
        routes: {
          "/items": {
            GET: { route },
          },
        },
      });

      // Valid query
      const validRes = await app.request("http://localhost/items?page=5");
      expect(validRes.status).toBe(200);
      expect(capturedQuery).toEqual({ page: 5 });
      const validData = await validRes.json();
      expect(validData).toEqual({ page: 5 });

      // Invalid query
      const invalidRes = await app.request("http://localhost/items?page=invalid");
      expect(invalidRes.status).toBe(422);
      const invalidData = await invalidRes.json();
      expect(invalidData.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            message: "Expected valid number for page",
            path: ["page"],
          }),
        ]),
      );
    });

    it("validates params via standalone validator middleware in a route", async () => {
      let capturedParams: unknown;
      const validateParams = t.middleware().params(createNumberCoerceSchema("id"));

      const route = t
        .get("/users/:id")
        .use(validateParams)
        .handler(({ req }) => {
          capturedParams = req.params;
          return Response.json({ id: req.params.id });
        });

      const app = createTaserApp({
        routes: {
          "/users/:id": {
            GET: { route },
          },
        },
      });

      // Valid params
      const validRes = await app.request("http://localhost/users/42");
      expect(validRes.status).toBe(200);
      expect(capturedParams).toEqual({ id: 42 });

      // Invalid params
      const invalidRes = await app.request("http://localhost/users/not-a-number");
      expect(invalidRes.status).toBe(422);
    });

    it("validates body via standalone validator middleware in a route", async () => {
      let capturedBody: unknown;
      const validateBody = t.middleware().body(createNumberCoerceSchema("age"), "json");

      const route = t
        .post("/profile")
        .use(validateBody)
        .handler(({ req }) => {
          capturedBody = req.body;
          return Response.json({ age: req.body!.age });
        });

      const app = createTaserApp({
        routes: {
          "/profile": {
            POST: { route },
          },
        },
      });

      // Valid body
      const validRes = await app.request("http://localhost/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ age: "25" }),
      });
      expect(validRes.status).toBe(200);
      expect(capturedBody).toEqual({ age: 25 });

      // Invalid body
      const invalidRes = await app.request("http://localhost/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ age: "abc" }),
      });
      expect(invalidRes.status).toBe(422);
    });

    it("validates params via standalone validator middleware attached to layout", async () => {
      let capturedParams: unknown;
      const validateParams = t.middleware().params(createNumberCoerceSchema("orgId"));

      const layout = t.layout("/orgs/:orgId/*").use(validateParams);
      const route = t.get("/orgs/:orgId/members").handler(({ req }) => {
        capturedParams = req.params;
        return Response.json({ orgId: req.params.orgId });
      });

      const app = createTaserApp({
        layouts: {
          "org-layout": layout,
        },
        routes: {
          "/orgs/:orgId/members": {
            GET: { route, layouts: ["org-layout"] },
          },
        },
      });

      // Valid request through layout
      const validRes = await app.request("http://localhost/orgs/99/members");
      expect(validRes.status).toBe(200);
      expect(capturedParams).toEqual({ orgId: 99 });

      // Invalid request blocked by layout validator middleware
      const invalidRes = await app.request("http://localhost/orgs/nan/members");
      expect(invalidRes.status).toBe(422);
    });

    it("preserves custom handler behavior when .handler() is explicitly chained", async () => {
      let customHandlerRan = false;
      const customMw = t
        .middleware()
        .query(createNumberCoerceSchema("limit"))
        .handler(async ({ req }, next) => {
          customHandlerRan = true;
          const res = await next();
          res.headers.set("x-custom-mw", String(req.query.limit));
          return res;
        });

      const route = t
        .get("/products")
        .use(customMw)
        .handler(({ req }) => {
          return Response.json({ limit: req.query.limit });
        });

      const app = createTaserApp({
        routes: {
          "/products": {
            GET: { route },
          },
        },
      });

      const res = await app.request("http://localhost/products?limit=10");
      expect(res.status).toBe(200);
      expect(customHandlerRan).toBe(true);
      expect(res.headers.get("x-custom-mw")).toBe("10");
      const data = await res.json();
      expect(data).toEqual({ limit: 10 });
    });
  });
});

describe("422 rejection without middleware", () => {
  function asAsync(
    schema: StandardSchemaV1<unknown, Record<string, any>>,
  ): StandardSchemaV1<unknown, Record<string, any>> {
    return {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: async (value: unknown) => schema["~standard"].validate(value),
      },
    };
  }

  function headerEntries(res: Response): [string, string][] {
    const entries: [string, string][] = [];
    res.headers.forEach((value, key) => entries.push([key, value]));
    return entries.sort();
  }

  const passThrough = async (_args: unknown, next: () => Promise<Response>) => next();

  function jsonPost(path: string, body: unknown): [string, RequestInit] {
    return [
      `http://localhost${path}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    ];
  }

  it.each([
    ["params", "sync", (s: any) => s],
    ["params", "async", asAsync],
    ["query", "sync", (s: any) => s],
    ["query", "async", asAsync],
    ["body", "sync", (s: any) => s],
    ["body", "async", asAsync],
  ] as const)("rejects an invalid %s facet with a %s schema", async (facet, _mode, wrap) => {
    const handler = vi.fn(() => Response.json({ ok: true }));
    const schema = wrap(createNumberCoerceSchema("n"));
    const base: any = facet === "body" ? t.post(`/f/:n`) : t.get(`/f/:n`);
    const route =
      facet === "params"
        ? base.params(schema).handler(handler)
        : facet === "query"
          ? base.query(schema).handler(handler)
          : base.body(schema, "json").handler(handler);

    const app = createTaserApp({
      routes: { "/f/:n": { [facet === "body" ? "POST" : "GET"]: { route } } },
    });
    const res =
      facet === "body"
        ? await app.request(...jsonPost("/f/1", { n: "x" }))
        : await app.request(
            facet === "params" ? "http://localhost/f/x" : "http://localhost/f/1?n=x",
          );

    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      errors: [{ message: "Expected valid number for n", path: ["n"] }],
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("reports the first failing facet and does not validate later ones", async () => {
    const querySchema = createNumberCoerceSchema("page");
    const validateQuery = vi.spyOn(querySchema["~standard"], "validate");
    const route = t
      .get("/order/:id")
      .params(createNumberCoerceSchema("id"))
      .query(querySchema)
      .handler(() => Response.json({ ok: true }));
    const app = createTaserApp({ routes: { "/order/:id": { GET: { route } } } });

    const res = await app.request("http://localhost/order/x?page=y");

    expect(res.status).toBe(422);
    expect((await res.json()).errors[0].path).toEqual(["id"]);
    expect(validateQuery).not.toHaveBeenCalled();
  });

  it("answers exactly like the thrown path used behind middleware", async () => {
    const schema = createNumberCoerceSchema("id");
    const direct = t
      .get("/p/:id")
      .params(schema)
      .handler(() => Response.json({ ok: true }));
    const viaMiddleware = t
      .get("/m/:id")
      .use(passThrough as any)
      .params(schema)
      .handler(() => Response.json({ ok: true }));
    const app = createTaserApp({
      routes: { "/p/:id": { GET: { route: direct } }, "/m/:id": { GET: { route: viaMiddleware } } },
    });

    const fast = await app.request("http://localhost/p/x");
    const thrown = await app.request("http://localhost/m/x");

    expect(fast.status).toBe(thrown.status);
    expect(await fast.json()).toEqual(await thrown.json());
    expect(headerEntries(fast)).toEqual(headerEntries(thrown));
  });

  it("keeps headers prepared by an outer Hono middleware", async () => {
    const route = t
      .get("/h/:id")
      .params(createNumberCoerceSchema("id"))
      .handler(() => Response.json({ ok: true }));
    const taser = createTaserApp({ routes: { "/h/:id": { GET: { route } } } });
    const outer = new Hono();
    outer.use("*", async (c, next) => {
      c.header("x-outer", "kept");
      await next();
    });
    outer.route("/", taser);

    const res = await outer.request("http://localhost/h/x");

    expect(res.status).toBe(422);
    expect(res.headers.get("x-outer")).toBe("kept");
  });
});

describe("handler args behind middleware", () => {
  it.each([1, 2])(
    "hands the handler validated params and query with %i middleware",
    async (count) => {
      const passThrough = async (_args: unknown, next: () => Promise<Response>) => next();
      let seen: { params: unknown; query: unknown } | undefined;
      const route = Array.from({ length: count }).reduce<any>(
        (builder) => builder.use(passThrough as any),
        t.get("/v/:id"),
      );
      const handled = route
        .params(createNumberCoerceSchema("id"))
        .query(createNumberCoerceSchema("page"))
        .handler((args: { params: unknown; query: unknown }) => {
          seen = { params: args.params, query: args.query };
          return Response.json({ ok: true });
        });
      const app = createTaserApp({ routes: { "/v/:id": { GET: { route: handled } } } });

      const res = await app.request("http://localhost/v/7?page=3");

      expect(res.status).toBe(200);
      expect(seen).toEqual({ params: { id: 7 }, query: { page: 3 } });
    },
  );
});

describe("layered validation keeps input no earlier stage validated", () => {
  // Stage one strips everything except `a`, like a schema that drops unknown keys. Stage two
  // needs `b`, which stage one did not declare, so it only passes if `b` survived stage one.
  const prunesToA = createStringSchema("a");
  const requiresB = createNumberCoerceSchema("b");

  type Facet = "params" | "query" | "body";
  type Variant = "sync" | "async";

  function asAsync(
    schema: StandardSchemaV1<unknown, Record<string, any>>,
  ): StandardSchemaV1<unknown, Record<string, any>> {
    return {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: async (value: unknown) => schema["~standard"].validate(value),
      },
    };
  }

  function withFacet(builder: any, facet: Facet, schema: unknown): any {
    return facet === "body" ? builder.body(schema, "json") : builder[facet](schema);
  }

  function request(app: ReturnType<typeof createTaserApp>, facet: Facet): Promise<Response> {
    if (facet === "params") return Promise.resolve(app.request("http://localhost/lv/x/7/z"));
    if (facet === "query") return Promise.resolve(app.request("http://localhost/lv?a=x&b=7&c=z"));
    return Promise.resolve(
      app.request("http://localhost/lv", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ a: "x", b: "7", c: "z" }),
      }),
    );
  }

  const routePath = (facet: Facet) => (facet === "params" ? "/lv/:a/:b/:c" : "/lv");
  const startRoute = (facet: Facet): any =>
    facet === "body" ? t.post(routePath(facet)) : t.get(routePath(facet));
  const method = (facet: Facet) => (facet === "body" ? "POST" : "GET");

  const expected = { a: "x", b: 7, c: "z" };

  type Structure = (facet: Facet, wrap: (s: any) => any, handler: any) => any;

  const structures: [string, Structure][] = [
    [
      "layout validator then route schema",
      (facet, wrap, handler) => {
        const layout = t.layout("/*").use(withFacet(t.middleware(), facet, wrap(prunesToA)));
        const route = withFacet(startRoute(facet), facet, wrap(requiresB)).handler(handler);
        return createTaserApp({
          layouts: { "/*": layout },
          routes: { [routePath(facet)]: { [method(facet)]: { route, layouts: ["/*"] } } },
        } as any);
      },
    ],
    [
      "validator middleware then route schema",
      (facet, wrap, handler) => {
        const mw = withFacet(t.middleware(), facet, wrap(prunesToA));
        const route = withFacet(startRoute(facet).use(mw), facet, wrap(requiresB)).handler(handler);
        return createTaserApp({
          routes: { [routePath(facet)]: { [method(facet)]: { route } } },
        } as any);
      },
    ],
    [
      "two validator middlewares and a plain handler",
      (facet, wrap, handler) => {
        const first = withFacet(t.middleware(), facet, wrap(prunesToA));
        const second = withFacet(t.middleware(), facet, wrap(requiresB));
        const route = startRoute(facet).use(first).use(second).handler(handler);
        return createTaserApp({
          routes: { [routePath(facet)]: { [method(facet)]: { route } } },
        } as any);
      },
    ],
    [
      "one validator middleware and a plain handler",
      (facet, wrap, handler) => {
        const only = withFacet(t.middleware(), facet, wrap(prunesToA));
        const route = startRoute(facet).use(only).handler(handler);
        return createTaserApp({
          routes: { [routePath(facet)]: { [method(facet)]: { route } } },
        } as any);
      },
    ],
    [
      "a single route schema and no middleware",
      (facet, wrap, handler) => {
        const route = withFacet(startRoute(facet), facet, wrap(prunesToA)).handler(handler);
        return createTaserApp({
          routes: { [routePath(facet)]: { [method(facet)]: { route } } },
        } as any);
      },
    ],
  ];

  const facets: Facet[] = ["params", "query", "body"];
  const variants: [Variant, (s: any) => any][] = [
    ["sync", (s) => s],
    ["async", asAsync],
  ];

  describe.each(structures)("%s", (name, build) => {
    const validatesB = !name.includes("one validator") && !name.includes("single route");

    describe.each(facets)("%s", (facet) => {
      it.each(variants)(
        "hands the handler the merged input (%s schemas)",
        async (_variant, wrap) => {
          let seen: { fromReq: unknown; fromArgs: unknown } | undefined;
          const handler = (args: any) => {
            seen = {
              fromReq: args.req[facet],
              fromArgs: facet === "body" ? args.req.body : args[facet],
            };
            return Response.json({ ok: true });
          };
          const app = build(facet, wrap, handler);

          const res = await request(app, facet);

          expect(res.status).toBe(200);
          const merged = validatesB
            ? expected
            : facet === "params"
              ? { a: "x", b: "7", c: "z" }
              : { a: "x" };
          expect(seen).toEqual({ fromReq: merged, fromArgs: merged });
        },
      );
    });
  });

  it("lets a later stage override a key an earlier stage validated", async () => {
    const shout = createStringSchema("a");
    const upper: StandardSchemaV1<unknown, Record<string, any>> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => ({
          value: { a: String((value as Record<string, unknown>).a).toUpperCase() },
        }),
      },
    };
    let seen: unknown;
    const route = t
      .get("/lv")
      .use(t.middleware().query(shout))
      .query(upper)
      .handler(({ req }) => {
        seen = req.query;
        return Response.json({ ok: true });
      });
    const app = createTaserApp({ routes: { "/lv": { GET: { route } } } });

    await app.request("http://localhost/lv?a=x&keep=1");

    expect(seen).toEqual({ a: "X" });
  });

  it("still rejects when the later stage cannot find its input", async () => {
    const route = t
      .get("/lv")
      .use(t.middleware().query(prunesToA))
      .query(requiresB)
      .handler(() => Response.json({ ok: true }));
    const app = createTaserApp({ routes: { "/lv": { GET: { route } } } });

    const res = await app.request("http://localhost/lv?a=x");

    expect(res.status).toBe(422);
  });

  it("passes post-validation params and query to middleware args and validates downstream against raw", async () => {
    let mwSeen: { params: unknown; query: unknown } | undefined;
    let routeSeen: { params: unknown; query: unknown } | undefined;

    const stripAndCoercePage: StandardSchemaV1<unknown, { page: number }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => ({
          value: { page: Number((value as Record<string, unknown>).page) },
        }),
      },
    };

    const rawStringPage: StandardSchemaV1<unknown, { page: string }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value: unknown) => {
          const page = (value as Record<string, unknown>).page;
          if (typeof page !== "string") {
            return { issues: [{ message: "expected raw string page", path: ["page"] }] };
          }
          return { value: { page } };
        },
      },
    };

    const mw = t
      .middleware("/*")
      .params(createNumberCoerceSchema("id"))
      .query(stripAndCoercePage)
      .handler(async (args, next) => {
        mwSeen = { params: (args as any).params, query: (args as any).query };
        return next();
      });

    const route = t
      .get("/items/:id")
      .use(mw)
      .query(rawStringPage)
      .handler(({ req }) => {
        routeSeen = { params: req.params, query: req.query };
        return Response.json({ ok: true });
      });

    const app = createTaserApp({ routes: { "/items/:id": { GET: { route } } } });
    const res = await app.request("http://localhost/items/42?page=2&extra=ignored");

    expect(res.status).toBe(200);
    expect(mwSeen).toEqual({ params: { id: 42, _splat: "items/42" }, query: { page: 2 } });
    expect(routeSeen).toEqual({ params: { id: 42 }, query: { page: "2" } });
  });
});
