import { defineTaser, t } from "@taserjs/router";
import { created, json } from "@taserjs/utils";
import { Hono } from "hono";
// oxlint-disable no-await-in-loop
import { describe, it, expect } from "vitest";

import { createTaserApp } from "../src/index.js";

declare module "@taserjs/router" {
  interface RouterRegister {
    LayoutTree: {
      "/*": any;
      "/_auth/*": any;
      "/admin/*": any;
    };
  }
}

describe("createTaserApp and Hono runtime dispatch", () => {
  it("returns a native Hono app instance", () => {
    const app = createTaserApp({
      routes: {},
    });
    expect(app).toBeInstanceOf(Hono);
  });

  it("dispatches GET request to registered route handler and returns JSON response", async () => {
    const helloRoute = t
      .get("/hello")
      .handler(({ req }) => json({ message: "hello world", method: req.method }));

    const app = createTaserApp({
      routes: {
        "/hello": {
          GET: {
            route: helloRoute,
          },
        },
      },
    });

    const res = await app.request("/hello");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    const data = await res.json();
    expect(data).toEqual({ message: "hello world", method: "GET" });
  });

  it("extracts req.params from canonical route path and keeps unvalidated req.query empty", async () => {
    const userRoute = t.get("/users/:id").handler(({ req }) => {
      return json({
        userId: req.params.id,
        filter: (req.query as any).filter,
      });
    });

    const app = createTaserApp({
      routes: {
        "/users/:id": {
          GET: {
            route: userRoute,
          },
        },
      },
    });

    const res = await app.request("/users/42?filter=active");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ userId: "42" });
  });

  it("handles optional path parameters with :category? syntax derived from {-$category} route file", async () => {
    const postsRoute = t.get("/posts/:category?").handler(({ req }) => {
      return json({
        category: (req.params as any).category ?? null,
      });
    });

    const app = createTaserApp({
      routes: {
        "/posts/:category?": {
          GET: {
            route: postsRoute,
          },
        },
      },
    });

    // Case 1: Param is present
    const resWithCategory = await app.request("/posts/tech");
    expect(resWithCategory.status).toBe(200);
    expect(await resWithCategory.json()).toEqual({ category: "tech" });

    // Case 2: Param is omitted
    const resWithoutCategory = await app.request("/posts");
    expect(resWithoutCategory.status).toBe(200);
    expect(await resWithoutCategory.json()).toEqual({ category: null });
  });

  it("extracts req.params._splat for wildcard routes", async () => {
    const fileRoute = t.get("/files/*").handler(({ req }) => {
      return json({
        splat: req.params._splat,
      });
    });

    const app = createTaserApp({
      routes: {
        "/files/*": {
          GET: {
            route: fileRoute,
          },
        },
      },
    });

    const res = await app.request("/files/docs/2026/spec.pdf");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ splat: "docs/2026/spec.pdf" });
  });

  it("does not leak req.params._splat to non-wildcard routes when mounting scoped middleware", async () => {
    const useRole = t.middleware("/admin/*", async (_, next) => {
      return next({ role: "admin" });
    });

    const adminMeRoute = t
      .get("/admin/me")
      .use(useRole)
      .handler(({ req, state }) => {
        return json({
          role: state.role,
          splat: (req.params as Record<string, string>)._splat,
        });
      });

    const app = createTaserApp({
      routes: {
        "/admin/me": {
          GET: {
            route: adminMeRoute,
          },
        },
      },
    });

    const res = await app.request("/admin/me");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ role: "admin", splat: undefined });
  });

  it("gives each layout middleware its own relative _splat without leaking it to the route handler", async () => {
    const seen: Array<{ layer: string; params: Record<string, string> }> = [];

    const rootLayout = t.layout("/*").use(async ({ req }, next) => {
      seen.push({ layer: "root", params: req.params });
      return next();
    });
    const authLayout = t.layout("/_auth/*").use(async ({ req }, next) => {
      seen.push({ layer: "auth", params: req.params });
      return next();
    });

    const route = t.get("/_auth/me").handler(({ req }) => json({ params: req.params }));

    const app = createTaserApp({
      layouts: {
        "/*": rootLayout,
        "/_auth/*": authLayout,
      },
      routes: {
        "/_auth/me": {
          GET: {
            layouts: ["/*", "/_auth/*"],
            route,
          },
        },
      },
    });

    const res = await app.request("/_auth/me");
    expect(await res.json()).toEqual({ params: {} });
    expect(seen).toEqual([
      { layer: "root", params: { _splat: "_auth/me" } },
      { layer: "auth", params: { _splat: "me" } },
    ]);
  });

  it("gives scoped route middleware its declared _splat when no layout entry exists", async () => {
    let seen: Record<string, string> | undefined;

    const useRole = t.middleware("/_auth/*", async ({ req }, next) => {
      seen = req.params;
      return next();
    });

    const route = t
      .get("/_auth/me")
      .use(useRole)
      .handler(({ req }) => json({ params: req.params }));

    const app = createTaserApp({
      routes: {
        "/_auth/me": {
          GET: { route },
        },
      },
    });

    const res = await app.request("/_auth/me");
    expect(seen).toEqual({ _splat: "me" });
    expect(await res.json()).toEqual({ params: {} });
  });

  it("applies basePath to middleware mount paths", async () => {
    let seen: Record<string, string> | undefined;

    const useRole = t.middleware("/_auth/*", async ({ req }, next) => {
      seen = req.params;
      return next();
    });

    const route = t
      .get("/_auth/me")
      .use(useRole)
      .handler(({ req }) => json({ params: req.params }));

    const app = createTaserApp(
      {
        routes: {
          "/_auth/me": {
            GET: { route },
          },
        },
      },
      defineTaser().basePath("/api"),
    );

    const res = await app.request("/api/_auth/me");
    expect(seen).toEqual({ _splat: "me" });
    expect(await res.json()).toEqual({ params: {} });
  });

  it("exposes an empty _splat to unscoped middleware on a non-wildcard route", async () => {
    let seen: Record<string, string> | undefined;

    const route = t
      .get("/plain")
      .use(async ({ req }, next) => {
        seen = req.params;
        return next();
      })
      .handler(({ req }) => json({ params: req.params }));

    const app = createTaserApp({
      routes: {
        "/plain": {
          GET: { route },
        },
      },
    });

    const res = await app.request("/plain");
    expect(seen).toEqual({ _splat: "" });
    expect(await res.json()).toEqual({ params: {} });
  });

  it("computes middleware splats from their mount path and handler splat from the route path", async () => {
    let middlewareSplat: string | undefined;

    const adminLayout = t.layout("/admin/*").use(async ({ req }, next) => {
      middlewareSplat = req.params._splat;
      return next();
    });

    const route = t.get("/admin/assets/*").handler(({ req }) => json({ splat: req.params._splat }));

    const app = createTaserApp({
      layouts: {
        "/admin/*": adminLayout,
      },
      routes: {
        "/admin/assets/*": {
          GET: {
            layouts: ["/admin/*"],
            route,
          },
        },
      },
    });

    const res = await app.request("/admin/assets/a.txt");
    expect(middlewareSplat).toBe("assets/a.txt");
    expect(await res.json()).toEqual({ splat: "a.txt" });
  });

  it("supports multiple HTTP methods on different paths", async () => {
    const postRoute = t.post("/items").handler(({ req }) => {
      return created({ created: true, path: req.url });
    });

    const app = createTaserApp({
      routes: {
        "/items": {
          POST: {
            route: postRoute,
          },
        },
      },
    });

    const res = await app.request("/items", { method: "POST" });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.created).toBe(true);
  });

  it("exposes Hono context on ctx.context escape hatch", async () => {
    let capturedHonoContext: unknown = null;

    const route = t.get("/escape-hatch").handler(({ ctx }) => {
      capturedHonoContext = (ctx as any).context;
      return json({ ok: true });
    });

    const app = createTaserApp({
      routes: {
        "/escape-hatch": {
          GET: {
            route,
          },
        },
      },
    });

    const res = await app.request("/escape-hatch");
    expect(res.status).toBe(200);
    expect(capturedHonoContext).toBeDefined();
    expect(typeof (capturedHonoContext as { req?: unknown }).req).toBe("object");
  });

  describe("Multi-method and catch-all route execution (app.all and app.on)", () => {
    it("dispatches requests of any HTTP method to t.all() handler via app.all", async () => {
      const allRoute = t.all("/proxy/*").handler(({ req }) => {
        return json({ method: req.method, path: req.path });
      });

      const app = createTaserApp({
        routes: {
          "/proxy/*": {
            ALL: {
              route: allRoute,
            },
          },
        },
      });

      const methods = ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"];
      for (const method of methods) {
        const res = await app.request("/proxy/service", { method });
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.method).toBe(method);
      }
    });

    it("dispatches only specified methods for t.any() and returns 404 for other methods", async () => {
      const webhookRoute = t.any("/webhook", ["GET", "POST"]).handler(({ req }) => {
        return json({ webhookReceived: true, method: req.method });
      });

      const app = createTaserApp({
        routes: {
          "/webhook": {
            ANY: {
              route: webhookRoute,
            },
          },
        },
      });

      // Allowed methods
      const getRes = await app.request("/webhook", { method: "GET" });
      expect(getRes.status).toBe(200);
      expect((await getRes.json()).method).toBe("GET");

      const postRes = await app.request("/webhook", { method: "POST" });
      expect(postRes.status).toBe(200);
      expect((await postRes.json()).method).toBe("POST");

      // Disallowed method
      const deleteRes = await app.request("/webhook", { method: "DELETE" });
      expect(deleteRes.status).toBe(404);
    });

    it("dispatches HTTP QUERY and OPTIONS requests", async () => {
      const queryRoute = t.query("/search").handler(({ req }) => {
        return json({ queryExecuted: true, method: req.method });
      });

      const optionsRoute = t.options("/cors").handler(() => {
        return new Response(null, {
          status: 204,
          headers: { allow: "GET, POST, OPTIONS" },
        });
      });

      const app = createTaserApp({
        routes: {
          "/search": {
            QUERY: {
              route: queryRoute,
            },
          },
          "/cors": {
            OPTIONS: {
              route: optionsRoute,
            },
          },
        },
      });

      const qRes = await app.request("/search", { method: "QUERY" });
      expect(qRes.status).toBe(200);
      expect((await qRes.json()).method).toBe("QUERY");

      const optRes = await app.request("/cors", { method: "OPTIONS" });
      expect(optRes.status).toBe(204);
      expect(optRes.headers.get("allow")).toBe("GET, POST, OPTIONS");
    });

    it("executes layout-scoped middleware and injects state and services into ctx.state and ctx.services", async () => {
      const adminLayout = t.layout("/admin/*").use(async (_args, next) => {
        return await next.provide(
          { authService: { getRole: () => "superadmin" } },
          { user: "admin-1" },
        );
      });

      const adminMw = t.middleware("/admin/*").handler(async ({ ctx }, next) => {
        // ctx.state and ctx.services are accessible
        expect((ctx as any).state).toBeDefined();
        expect((ctx as any).state.user).toBe("admin-1");
        expect((ctx as any).services).toBeDefined();
        expect((ctx as any).services.authService).toBeDefined();

        const authService = (ctx as any).services.authService;
        return await next({ role: authService.getRole() });
      });

      const adminRoute = t
        .get("/admin/users")
        .use(adminMw)
        .handler(({ ctx, state }) => {
          expect((ctx as any).state.role).toBe("superadmin");
          expect((ctx as any).services.authService).toBeDefined();
          return json({
            user: (ctx as any).state.user,
            role: state.role,
            fromService: (ctx as any).services.authService.getRole(),
          });
        });

      const app = createTaserApp({
        layouts: {
          "/admin/*": adminLayout,
        },
        routes: {
          "/admin/users": {
            GET: {
              layouts: ["/admin/*"],
              route: adminRoute,
            },
          },
        },
      });

      const res = await app.request("/admin/users");
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toEqual({
        user: "admin-1",
        role: "superadmin",
        fromService: "superadmin",
      });
    });
    it("automatically answers HEAD requests via GET routes stripping response body", async () => {
      const getRoute = t.get("/api/items").handler(() => {
        return json({ type: "get-items" }, { headers: { "x-route": "get" } });
      });

      const app = createTaserApp({
        layouts: {},
        routes: {
          "/api/items": {
            GET: { layouts: [], route: getRoute },
          },
        },
      });

      const headRes = await app.request("/api/items", { method: "HEAD" });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("x-route")).toBe("get");
      expect(await headRes.text()).toBe("");

      const getRes = await app.request("/api/items", { method: "GET" });
      expect(getRes.status).toBe(200);
      expect(getRes.headers.get("x-route")).toBe("get");
      expect(await getRes.json()).toEqual({ type: "get-items" });
    });
  });
});
