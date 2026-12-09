import { describe, expect, expectTypeOf, it } from "vitest";

import { t, type TaserMetaEntry } from "../src/index.js";
import { forbidden, ok, unauthorized, type TypedResponse } from "../src/reply.js";

const pluginA = (opts: Record<string, unknown>): TaserMetaEntry => ({ "@taserjs/openapi": [opts] });
const pluginB = (opts: Record<string, unknown>): TaserMetaEntry => ({ "@taserjs/mcp": opts });

describe(".meta()", () => {
  it("attaches and merges variadic metadata on MiddlewareBuilder", () => {
    const base = t.middleware().meta(pluginA({ tags: ["Auth"] }));
    const mw = base
      .meta(pluginA({ summary: "Verify token" }), pluginB({ tool: "verify" }))
      .handler(async (_args, next) => next());

    expect(base.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Auth"] }],
    });
    expect(mw.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Auth"] }, { summary: "Verify token" }],
      "@taserjs/mcp": { tool: "verify" },
    });
  });

  it("preserves metadata on a schema-only MiddlewareBuilder without .handler()", () => {
    const mw = t.middleware().meta(pluginA({ tags: ["SchemaOnly"] }));
    expect(mw.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["SchemaOnly"] }],
    });
  });

  it("preserves and merges metadata across LayoutBuilder chains without mutating base", () => {
    const base = t.layout("/admin").meta(pluginA({ tags: ["Admin"] }));
    const layout = base
      .use(async (_args, next) => next())
      .meta(pluginA({ description: "Admin section" }), pluginB({ scope: "admin" }));

    expect(base.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Admin"] }],
    });
    expect(layout.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Admin"] }, { description: "Admin section" }],
      "@taserjs/mcp": { scope: "admin" },
    });
  });

  it("supports .meta() before .use(), after .use(), and after .params() on RouteBuilder", () => {
    const base = t.get("/users/:id").meta(pluginA({ tags: ["Users"] }));

    const routeA = base
      .use(async (_args, next) => next())
      .meta(pluginA({ summary: "Get user" }), pluginB({ enabled: true }))
      .handler(({ req }) => ok({ id: req.params.id }));

    const routeB = base
      .meta(pluginA({ deprecated: true }))
      .handler(({ req }) => ok({ id: req.params.id }));

    expect(routeA.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Users"] }, { summary: "Get user" }],
      "@taserjs/mcp": { enabled: true },
    });
    expect(routeB.metadata).toEqual({
      "@taserjs/openapi": [{ tags: ["Users"] }, { deprecated: true }],
    });
  });

  it("does not corrupt non-plain objects (Date, RegExp, Map) when merging keys", () => {
    const firstDate = new Date("2025-01-01T00:00:00Z");
    const secondDate = new Date("2026-01-01T00:00:00Z");
    const pattern = /^users\/\d+$/;
    const lookup = new Map([["a", 1]]);

    const route = t
      .get("/items")
      .meta({ since: firstDate, match: /old/, lookup: new Map([["x", 0]]) })
      .meta({ since: secondDate, match: pattern, lookup })
      .handler(() => ok({ ok: true }));

    expect(route.metadata?.since).toBe(secondDate);
    expect(route.metadata?.match).toBe(pattern);
    expect(route.metadata?.lookup).toBe(lookup);
  });

  it("supports immutable postfix .meta() on middleware(fn), middleware().handler(fn), and t.hono()", () => {
    const baseMw = t.middleware(async (_args, next) => next({ user: "alice" }));
    const authedMw = baseMw.meta(
      pluginA({
        security: [{ bearerAuth: [] }],
        responses: { 401: { description: "Unauthorized" } },
      }),
    );
    const useSiteMw = authedMw.meta(
      pluginA({ responses: { 403: { description: "Forbidden" } } }),
      pluginB({ role: "admin" }),
    );

    expect(baseMw.metadata).toBeUndefined();
    expect(authedMw.metadata).toEqual({
      "@taserjs/openapi": [
        { security: [{ bearerAuth: [] }], responses: { 401: { description: "Unauthorized" } } },
      ],
    });
    expect(useSiteMw.metadata).toEqual({
      "@taserjs/openapi": [
        { security: [{ bearerAuth: [] }], responses: { 401: { description: "Unauthorized" } } },
        { responses: { 403: { description: "Forbidden" } } },
      ],
      "@taserjs/mcp": { role: "admin" },
    });
    // Preserves handler & state types when mounted
    expect(useSiteMw.handler).toBe(baseMw.handler);
    const route = t
      .get("/profile")
      .use(useSiteMw)
      .handler(({ state }) => {
        const _user: string = state.user;
        return ok({ user: _user });
      });
    expect(route.middlewares?.[0]).toBe(useSiteMw);

    // Composes with pre-handler MiddlewareBuilder.meta()
    const chained = t
      .middleware()
      .meta(pluginA({ tags: ["Auth"] }))
      .handler(async (_args, next) => next())
      .meta(pluginA({ responses: { 401: { description: "Missing token" } } }));
    expect(chained.metadata).toEqual({
      "@taserjs/openapi": [
        { tags: ["Auth"] },
        { responses: { 401: { description: "Missing token" } } },
      ],
    });

    // Works on t.hono() without mutating original
    const honoBase = t.hono(
      async (_c, next) => {
        await next();
      },
      (_c, next) => next({ fromHono: true }),
    );
    const honoWithMeta = honoBase.meta(pluginA({ security: [{ jwt: [] }] }));
    expect(honoBase.metadata).toBeUndefined();
    expect(honoWithMeta.metadata).toEqual({
      "@taserjs/openapi": [{ security: [{ jwt: [] }] }],
    });
    const honoRoute = t
      .get("/hono")
      .use(honoWithMeta)
      .handler(({ state }) => {
        const _flag: boolean = state.fromHono;
        return ok({ flag: _flag });
      });
    expect(honoRoute.middlewares?.[0]).toBe(honoWithMeta);
  });

  it("propagates middleware TypedResponse early returns through .meta(), layouts, and routes", () => {
    const requireAuth = t
      .middleware(async ({ req }, next) => {
        if (!req.headers.get("authorization")) {
          return unauthorized({ message: "Missing token" });
        }
        if (req.headers.get("x-suspended")) {
          return forbidden();
        }
        return next({ userId: "usr_1" });
      })
      .meta(pluginA({ security: [{ bearerAuth: [] }] }));

    const requirePlan = t.middleware(async ({ req }, next) => {
      if (!req.headers.get("x-paid")) {
        return forbidden({ reason: "upgrade" as const });
      }
      return next({ paid: true });
    });

    const passthroughHono = t.hono(async (_c, next) => {
      await next();
    });

    const layout = t.layout("/admin/*").use(requireAuth).use(passthroughHono);

    const route = t
      .get("/admin/reports")
      .use(requirePlan)
      .handler(() => ok({ ok: true }));

    type AuthResponses = NonNullable<typeof requireAuth._responses>;
    expectTypeOf<AuthResponses>().toEqualTypeOf<
      TypedResponse<{ message: string }, 401, "json"> | TypedResponse<unknown, 403, "json">
    >();

    type LayoutResponses = NonNullable<typeof layout._responses>;
    expectTypeOf<LayoutResponses>().toEqualTypeOf<
      TypedResponse<{ message: string }, 401, "json"> | TypedResponse<unknown, 403, "json">
    >();

    type RouteMwReturn = NonNullable<typeof route.$Infer>["MiddlewareReturn"];
    expectTypeOf<RouteMwReturn>().toEqualTypeOf<
      TypedResponse<{ reason: "upgrade" }, 403, "json">
    >();
  });
});
