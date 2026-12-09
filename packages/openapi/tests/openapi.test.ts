import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";

import { createManifestRunner, resolveConfig } from "@taserjs/cli";
import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";
import { createJiti } from "jiti";
import { join, resolve } from "pathe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { openapi as openapiMeta } from "../src/index.js";
import { generateOpenApi, openapi } from "../src/plugin-entry.js";

const tempDirs: string[] = [];

function makeTempApp(basePath = "/api"): string {
  const dir = mkdtempSync(join(tmpdir(), "taser-openapi-e2e-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "src/routes"), { recursive: true });

  const routerDir = resolve("../router/src");
  const runtimeDir = resolve("../runtime/src");
  const utilsDir = resolve("../utils/src");
  const openapiRoot = resolve("src/index.ts");
  const openapiRuntime = resolve("src/runtime.ts");

  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
          paths: {
            "@taserjs/router": [`${routerDir}/index.ts`],
            "@taserjs/router/*": [`${routerDir}/*.ts`],
            "@taserjs/runtime": [`${runtimeDir}/index.ts`],
            "@taserjs/runtime/*": [`${runtimeDir}/*.ts`],
            "@taserjs/utils": [`${utilsDir}/index.ts`],
            "@taserjs/utils/*": [`${utilsDir}/*.ts`],
            "@taserjs/openapi": [openapiRoot],
            "@taserjs/openapi/runtime": [openapiRuntime],
          },
        },
        include: ["src/**/*", "src/.taserjs/**/*"],
      },
      null,
      2,
    ),
  );

  writeFileSync(
    join(dir, "src/taser.ts"),
    `import { t } from "@taserjs/router";
export default t.app({
  basePath: ${JSON.stringify(basePath)},
  onError: () => new Response("err", { status: 500 }),
});
`,
  );

  writeFileSync(
    join(dir, "src/routes/$.ts"),
    `import { t } from "@taserjs/router";
import { openapi } from ${JSON.stringify(openapiRoot)};
import { z } from "zod";

export default t
  .layout("/*")
  .meta(openapi({ tags: ["Public"], responses: { 401: { description: "Auth required" } } }))
  .query(z.object({ locale: z.string() }));
`,
  );

  writeFileSync(
    join(dir, "src/routes/users.$id.get.ts"),
    `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";
import { openapi } from ${JSON.stringify(openapiRoot)};
import { z } from "zod";

const UserSchema = z.object({ id: z.string().uuid(), email: z.string().email() }).meta({ ref: "User" });

export default t
  .get("/users/:id")
  .meta(
    openapi({
      summary: "Get user by ID",
      tags: ["Users"],
      responses: { 200: { description: "The requested user" } },
    }),
  )
  .params(z.object({ id: z.string().uuid() }))
  .query(z.object({ locale: z.string().optional() }))
  .returns({ 200: UserSchema })
  .handler(({ req }) => ok({ id: req.params.id, email: "a@b.com" }));
`,
  );

  writeFileSync(
    join(dir, "src/routes/health.get.ts"),
    `import { t } from "@taserjs/router";
import { badRequest, notFound, ok, unauthorized } from "@taserjs/router/reply";

export default t.get("/health").handler(({ req }) => {
  if (!req.headers.get("authorization")) return unauthorized({ error: "missing token" });
  if (req.headers.get("x-missing")) return badRequest({ code: "MISSING" as const });
  if (req.headers.get("x-invalid")) return badRequest({ code: "INVALID" as const, field: "x" });
  if (req.headers.get("x-fail")) return notFound({ error: "down" });
  return ok({ status: "ok" as const });
});
`,
  );

  writeFileSync(
    join(dir, "src/routes/formats.get.ts"),
    `import { t } from "@taserjs/router";
import { html, noContent, redirect, text } from "@taserjs/router/reply";

export default t.get("/formats").handler(({ req }) => {
  const mode = req.headers.get("x-mode");
  if (mode === "html") return html("<h1>hi</h1>", { status: 201 });
  if (mode === "redirect") return redirect("/other");
  if (mode === "empty") return noContent();
  return text("plain");
});
`,
  );

  writeFileSync(
    join(dir, "src/routes/posts.{-$category}.get.ts"),
    `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

export default t.get("/posts/:category?").handler(({ req }) => {
  return ok({ category: req.params.category ?? "all" });
});
`,
  );

  writeFileSync(
    join(dir, "src/routes/internal.get.ts"),
    `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";
import { openapi } from ${JSON.stringify(openapiRoot)};

export default t
  .get("/internal")
  .meta(openapi.hide())
  .handler(() => ok({ secret: true }));
`,
  );

  writeFileSync(
    join(dir, "src/routes/exotic.get.ts"),
    `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

export default t.get("/exotic").handler(() => ok({ sym: Symbol("x") }));
`,
  );

  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("@taserjs/openapi end-to-end", () => {
  it("generates OpenAPI 3.1.0 spec with hybrid inference, response enrichment, anyOf unions, and Scalar runtime", async () => {
    const cwd = makeTempApp();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const config = resolveConfig({
      plugins: [
        openapi({
          enabled: true,
          title: "Test API",
          version: "2.0.0",
          description: "End-to-end test",
          servers: [{ url: "https://api.example.com" }],
          specPath: "/docs.json",
          docsPath: "/docs",
        }),
      ],
    });

    const runner = createManifestRunner();
    const result = await runner.run({ cwd, config, watch: false });
    expect(result).not.toBeNull();
    runner.dispose();
    warnSpy.mockRestore();

    const jsonPath = join(cwd, "src/.taserjs/openapi.json");
    expect(existsSync(jsonPath)).toBe(true);
    const rawJson1 = readFileSync(jsonPath, "utf-8");
    const doc = JSON.parse(rawJson1);

    expect(doc.openapi).toBe("3.1.0");
    expect(doc.info).toEqual({
      title: "Test API",
      version: "2.0.0",
      description: "End-to-end test",
    });
    expect(doc.servers).toEqual([{ url: "https://api.example.com" }]);

    // Hidden route omitted via openapi.hide()
    expect(doc.paths["/api/internal"]).toBeUndefined();

    // Paths are deterministically sorted
    const pathKeys = Object.keys(doc.paths);
    expect(pathKeys).toEqual([...pathKeys].sort());

    // /api/users/{id}: layout + route tags, UUID param, inner query optional override,
    // .returns() 200 $ref enriched with .meta() description, layout 401 description preserved on TS 401, onError 500
    const getUser = doc.paths["/api/users/{id}"]?.get;
    expect(getUser).toBeDefined();
    expect(getUser.summary).toBe("Get user by ID");
    expect(getUser.tags).toEqual(["Public", "Users"]);
    expect(getUser.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "id",
          in: "path",
          required: true,
          schema: expect.objectContaining({ type: "string", format: "uuid" }),
        }),
        expect.objectContaining({ name: "locale", in: "query", required: false }),
      ]),
    );
    expect(getUser.responses["200"].description).toBe("The requested user");
    expect(getUser.responses["200"].content["application/json"].schema).toEqual({
      $ref: "#/components/schemas/User",
    });
    expect(getUser.responses["401"]).toEqual({ description: "Auth required" });
    expect(doc.components.schemas.User).toBeDefined();
    expect(getUser.responses["500"]).toEqual({ description: "Internal Server Error" });

    // /api/health: multi-branch same-status union (400) merged with anyOf,
    // layout 401 description enriched onto TS-inferred 401 schema, plus 200 & 404
    const getHealth = doc.paths["/api/health"]?.get;
    expect(getHealth.responses["200"].content["application/json"].schema.properties.status).toEqual(
      { type: "string", const: "ok" },
    );
    expect(getHealth.responses["400"].content["application/json"].schema.anyOf).toHaveLength(2);
    expect(getHealth.responses["401"].description).toBe("Auth required");
    expect(getHealth.responses["401"].content["application/json"].schema.properties.error).toEqual({
      type: "string",
    });
    expect(getHealth.responses["404"].content["application/json"].schema.properties.error).toEqual({
      type: "string",
    });

    // /api/formats: text, html, redirect (no content), 204 noContent (no content!)
    const getFormats = doc.paths["/api/formats"]?.get;
    expect(getFormats.responses["200"].content["text/plain"]).toBeDefined();
    expect(getFormats.responses["201"].content["text/html"]).toBeDefined();
    expect(getFormats.responses["302"].content).toBeUndefined();
    expect(getFormats.responses["204"]).toEqual({ description: "No Content" });

    // /api/posts/:category? expands to OpenAPI 3.1 compliant /api/posts and /api/posts/{category} (required: true)
    expect(doc.paths["/api/posts"]?.get?.parameters?.some((p: any) => p.in === "path")).toBe(false);
    expect(doc.paths["/api/posts/{category}"]?.get?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "category",
          in: "path",
          required: true,
          schema: { type: "string" },
        }),
      ]),
    );

    // /api/exotic: unrepresentable TS type (symbol) degrades gracefully without crashing
    expect(doc.paths["/api/exotic"]?.get?.responses["200"]).toBeDefined();

    // Runtime app serves custom specPath & docsPath under basePath (/api)
    const jiti = createJiti(cwd, {
      moduleCache: false,
      alias: {
        "@taserjs/openapi/runtime": resolve("src/runtime.ts"),
      },
    });
    const mod = (await jiti.import(result!.generateResult.manifestPath)) as { app: any };

    const jsonRes = await mod.app.request("/api/docs.json");
    expect(jsonRes.status).toBe(200);
    expect((await jsonRes.json()).info.title).toBe("Test API");

    const uiRes = await mod.app.request("/api/docs");
    expect(uiRes.status).toBe(200);
    expect(await uiRes.text()).toContain("@scalar/api-reference");
  }, 30_000);

  it("skips generation and cleans stale artifacts when enabled flips to false", async () => {
    const cwd = makeTempApp();
    let enabled = true;

    const config = resolveConfig({
      plugins: [openapi({ enabled: () => enabled, title: "Toggle API", version: "1.0.0" })],
    });

    const runner = createManifestRunner();
    await runner.run({ cwd, config, watch: false });

    const jsonPath = join(cwd, "src/.taserjs/openapi.json");
    const genPath = join(cwd, "src/.taserjs/openapi.gen.ts");
    expect(existsSync(jsonPath)).toBe(true);
    expect(existsSync(genPath)).toBe(true);

    enabled = false;
    const afterDisable = await runner.run({ cwd, config, watch: false });
    expect(existsSync(jsonPath)).toBe(false);
    expect(existsSync(genPath)).toBe(false);
    expect(afterDisable!.generateResult.content).not.toContain("openApiRuntimePlugin");
    runner.dispose();
  }, 30_000);

  it("defaults enabled to true regardless of NODE_ENV", async () => {
    const cwd = makeTempApp();
    vi.stubEnv("NODE_ENV", "production");
    try {
      const config = resolveConfig({
        plugins: [openapi({ title: "Default Enabled API", version: "1.0.0" })],
      });
      const runner = createManifestRunner();
      const result = await runner.run({ cwd, config, watch: false });
      expect(existsSync(join(cwd, "src/.taserjs/openapi.json"))).toBe(true);
      expect(existsSync(join(cwd, "src/.taserjs/openapi.gen.ts"))).toBe(true);
      expect(result!.generateResult.content).toContain("openApiRuntimePlugin");
      runner.dispose();
    } finally {
      vi.unstubAllEnvs();
    }
  }, 30_000);

  it("avoids double-prefixing paths when servers already include basePath", async () => {
    const out = await generateOpenApi({
      taser: t.app({ basePath: "/api" }),
      servers: [{ url: "https://example.com/api" }],
      manifest: {
        layouts: {},
        routes: {
          "/users": {
            GET: {
              layouts: [],
              route: t.get("/users").handler(() => ok({ users: [] })),
            },
          },
        },
      },
    });

    expect(out.document.paths?.["/users"]?.get).toBeDefined();
    expect(out.document.paths?.["/api/users"]).toBeUndefined();
  });

  it("handles body modes, splat required:true, multi-method operationId disambiguation, and .all.ts opt-in", async () => {
    const formSchema = z.object({ name: z.string() });
    const textSchema = z.string();
    const rawSchema = z.string();
    const urlencodedSchema = z.object({ key: z.string() });

    const out1 = await generateOpenApi({
      manifest: {
        layouts: {},
        routes: {
          "/files/*": {
            GET: {
              layouts: [],
              route: t.get("/files/*").handler(() => ok({ ok: true })),
            },
          },
          "/upload-form": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-form")
                .body(formSchema, "form")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-text": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-text")
                .body(textSchema, "text")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-raw": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-raw")
                .body(rawSchema, "raw")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-url": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-url")
                .body(urlencodedSchema, "urlencoded")
                .handler(() => ok({ ok: true })),
            },
          },
          "/webhook": {
            ANY: {
              layouts: [],
              route: t
                .any("/webhook", ["GET", "POST"])
                .meta(openapiMeta({ operationId: "handleWebhook" }))
                .handler(() => ok({ ok: true })),
            },
          },
          "/catch-all-hidden": {
            ALL: {
              layouts: [],
              route: t.all("/catch-all-hidden").handler(() => ok({ ok: true })),
            },
          },
          "/catch-all-shown": {
            ALL: {
              layouts: [],
              route: t
                .all("/catch-all-shown")
                .meta(openapiMeta({ summary: "Catch all", operationId: "catchAll" }))
                .handler(() => ok({ ok: true })),
            },
          },
        },
      },
    });

    const out2 = await generateOpenApi({
      manifest: {
        layouts: {},
        routes: {
          "/catch-all-shown": {
            ALL: {
              layouts: [],
              route: t
                .all("/catch-all-shown")
                .meta(openapiMeta({ summary: "Catch all", operationId: "catchAll" }))
                .handler(() => ok({ ok: true })),
            },
          },
          "/webhook": {
            ANY: {
              layouts: [],
              route: t
                .any("/webhook", ["GET", "POST"])
                .meta(openapiMeta({ operationId: "handleWebhook" }))
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-url": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-url")
                .body(urlencodedSchema, "urlencoded")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-raw": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-raw")
                .body(rawSchema, "raw")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-text": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-text")
                .body(textSchema, "text")
                .handler(() => ok({ ok: true })),
            },
          },
          "/upload-form": {
            POST: {
              layouts: [],
              route: t
                .post("/upload-form")
                .body(formSchema, "form")
                .handler(() => ok({ ok: true })),
            },
          },
          "/files/*": {
            GET: {
              layouts: [],
              route: t.get("/files/*").handler(() => ok({ ok: true })),
            },
          },
        },
      },
    });

    // Deterministic output regardless of route insertion order
    expect(JSON.stringify(out1.document)).toBe(JSON.stringify(out2.document));

    // Splat param is required: true per OpenAPI 3.1
    expect(out1.document.paths?.["/files/{wildcard}"]?.get?.parameters).toEqual([
      { name: "wildcard", in: "path", required: true, schema: { type: "string" } },
    ]);

    // Body modes map to exact media types
    const mediaTypes = (pathKey: string) =>
      Object.keys((out1.document.paths?.[pathKey]?.post?.requestBody as any)?.content ?? {}).sort();

    expect(mediaTypes("/upload-form")).toEqual([
      "application/x-www-form-urlencoded",
      "multipart/form-data",
    ]);
    expect(mediaTypes("/upload-text")).toEqual(["text/plain"]);
    expect(mediaTypes("/upload-raw")).toEqual(["application/octet-stream"]);
    expect(mediaTypes("/upload-url")).toEqual(["application/x-www-form-urlencoded"]);

    // .any.ts disambiguates operationId per HTTP method
    expect(out1.document.paths?.["/webhook"]?.get?.operationId).toBe("handleWebhook_get");
    expect(out1.document.paths?.["/webhook"]?.post?.operationId).toBe("handleWebhook_post");

    // .all.ts omitted by default, included when annotated
    expect(out1.document.paths?.["/catch-all-hidden"]).toBeUndefined();
    expect(out1.document.paths?.["/catch-all-shown"]?.get?.operationId).toBe("catchAll_get");
    expect(out1.document.paths?.["/catch-all-shown"]?.delete?.operationId).toBe("catchAll_delete");

    // Fallback default 200 response when no TS analyzer / returns / meta responses
    expect(out1.document.paths?.["/files/{wildcard}"]?.get?.responses).toEqual({
      "200": { description: "OK" },
    });
  });

  it("merges postfix middleware .meta() across layout middlewares, layouts, use-site overrides, and route middlewares", async () => {
    const authErrorSchema = z.object({ message: z.string() });
    const requireAuth = t
      .middleware(async (_args, next) => next({ user: "alice" }))
      .meta(
        openapiMeta({
          security: [{ bearerAuth: [] }],
          responses: {
            401: { description: "Missing or invalid bearer token", schema: authErrorSchema },
            403: { description: "Account suspended" },
          },
        }),
      );
    const requirePaidPlan = t
      .middleware(async (_args, next) => next({ paid: true }))
      .meta(
        openapiMeta({
          responses: {
            403: { description: "Paid plan required" },
          },
        }),
      );

    const adminLayout = t
      .layout("/admin/*")
      .meta(
        openapiMeta({
          tags: ["Admin"],
          // Layout refines middleware's 401 description without losing middleware's schema
          responses: { 401: { description: "Admin token required" } },
        }),
      )
      .use(requireAuth);

    const billingLayout = t.layout("/billing/*").use(
      // Use-site annotation without mutating requireAuth
      requireAuth.meta(
        openapiMeta({
          tags: ["Billing"],
          responses: { 402: { description: "Payment required" } },
        }),
      ),
    );

    const out = await generateOpenApi({
      manifest: {
        layouts: {
          "/admin/*": adminLayout,
          "/billing/*": billingLayout,
        },
        routes: {
          "/admin/reports": {
            POST: {
              layouts: ["/admin/*"],
              route: t
                .post("/admin/reports")
                .use(requirePaidPlan)
                .handler(() => ok({ created: true })),
            },
          },
          "/billing/invoices": {
            GET: {
              layouts: ["/billing/*"],
              route: t.get("/billing/invoices").handler(() => ok({ invoices: [] })),
            },
          },
        },
      },
    });

    const reportsOp = out.document.paths?.["/admin/reports"]?.post as any;
    expect(reportsOp.tags).toEqual(["Admin"]);
    expect(reportsOp.security).toEqual([{ bearerAuth: [] }]);
    expect(reportsOp.responses["401"].description).toBe("Admin token required");
    expect(
      reportsOp.responses["401"].content["application/json"].schema.properties.message,
    ).toEqual({
      type: "string",
    });
    // Route middleware overrides layout middleware 403
    expect(reportsOp.responses["403"]).toEqual({ description: "Paid plan required" });
    // Use-site annotation on billingLayout did not mutate requireAuth for adminLayout
    expect(reportsOp.responses["402"]).toBeUndefined();

    const billingOp = out.document.paths?.["/billing/invoices"]?.get as any;
    expect(billingOp.tags).toEqual(["Billing"]);
    expect(billingOp.security).toEqual([{ bearerAuth: [] }]);
    expect(billingOp.responses["401"].description).toBe("Missing or invalid bearer token");
    expect(billingOp.responses["402"]).toEqual({ description: "Payment required" });
    expect(billingOp.responses["403"]).toEqual({ description: "Account suspended" });
  });

  it("infers middleware early-return responses without .meta() and emits 422 only when input schemas exist", async () => {
    const dir = mkdtempSync(join(tmpdir(), "taser-openapi-mw-infer-"));
    tempDirs.push(dir);
    mkdirSync(join(dir, "src/routes/admin"), { recursive: true });
    mkdirSync(join(dir, "src/middleware"), { recursive: true });

    const routerDir = resolve("../router/src");
    const runtimeDir = resolve("../runtime/src");
    const utilsDir = resolve("../utils/src");
    const openapiRoot = resolve("src/index.ts");
    const openapiRuntime = resolve("src/runtime.ts");

    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "ESNext",
            moduleResolution: "bundler",
            strict: true,
            skipLibCheck: true,
            noEmit: true,
            paths: {
              "@taserjs/router": [`${routerDir}/index.ts`],
              "@taserjs/router/*": [`${routerDir}/*.ts`],
              "@taserjs/runtime": [`${runtimeDir}/index.ts`],
              "@taserjs/runtime/*": [`${runtimeDir}/*.ts`],
              "@taserjs/utils": [`${utilsDir}/index.ts`],
              "@taserjs/utils/*": [`${utilsDir}/*.ts`],
              "@taserjs/openapi": [openapiRoot],
              "@taserjs/openapi/runtime": [openapiRuntime],
            },
          },
          include: ["src/**/*", "src/.taserjs/**/*"],
        },
        null,
        2,
      ),
    );

    writeFileSync(
      join(dir, "src/taser.ts"),
      `import { t } from "@taserjs/router";
export default t.app({});
`,
    );

    writeFileSync(
      join(dir, "src/middleware/auth.ts"),
      `import { middleware } from "@taserjs/router";
import { forbidden, unauthorized } from "@taserjs/router/reply";

export const requireAuth = middleware(async ({ req }, next) => {
  if (!req.headers.get("authorization")) {
    return unauthorized({ message: "Missing token" });
  }
  if (req.headers.get("x-banned")) {
    return forbidden();
  }
  return next({ userId: "usr_1" });
});

export const requirePaidPlan = middleware(async ({ req }, next) => {
  if (!req.headers.get("x-paid")) {
    return forbidden({ reason: "plan_required" });
  }
  return next({ paid: true as const });
});
`,
    );

    writeFileSync(
      join(dir, "src/routes/admin.ts"),
      `import { t } from "@taserjs/router";
import { tooManyRequests } from "@taserjs/router/reply";
import { requireAuth } from "../middleware/auth.js";

export default t
  .layout("/admin/*")
  .use(requireAuth)
  .use(async ({ req }, next) => {
    if (req.headers.get("x-rl")) return tooManyRequests({ retryAfter: 30 });
    return next();
  });
`,
    );

    writeFileSync(
      join(dir, "src/routes/admin/settings.get.ts"),
      `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

export default t.get("/admin/settings").handler(() => ok({ theme: "dark" }));
`,
    );

    writeFileSync(
      join(dir, "src/routes/admin/reports.post.ts"),
      `import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";
import { requirePaidPlan } from "../../middleware/auth.js";

export default t
  .post("/admin/reports")
  .use(requirePaidPlan)
  .body(z.object({ title: z.string() }))
  .handler(({ req }) => created({ title: req.body.title }));
`,
    );

    writeFileSync(
      join(dir, "src/routes/public.$id.get.ts"),
      `import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";

export default t.get("/public/:id").handler(({ req }) => ok({ id: req.params.id }));
`,
    );

    const config = resolveConfig({
      plugins: [openapi({ enabled: true, title: "MW Infer API", version: "1.0.0" })],
    });
    const runner = createManifestRunner();
    await runner.run({ cwd: dir, config, watch: false });
    runner.dispose();

    const spec = JSON.parse(readFileSync(join(dir, "src/.taserjs/openapi.json"), "utf-8"));

    // /admin/settings has NO input schemas -> no 422, but inherits 401, empty-body 403, and inline 429 from layout middlewares
    const settingsOp = spec.paths["/admin/settings"].get;
    expect(settingsOp.responses["200"]).toBeDefined();
    expect(settingsOp.responses["401"]).toEqual({
      description: "Unauthorized",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: { message: { type: "string" } },
            required: ["message"],
            additionalProperties: false,
          },
        },
      },
    });
    // forbidden() with no arguments emits 403 without a bogus empty JSON content schema
    expect(settingsOp.responses["403"]).toEqual({ description: "Forbidden" });
    expect(settingsOp.responses["429"].content["application/json"].schema.properties).toEqual({
      retryAfter: { type: "number" },
    });
    expect(settingsOp.responses["422"]).toBeUndefined();

    // /admin/reports has .body() + route middleware requirePaidPlan returning forbidden({ reason })
    const reportsOp = spec.paths["/admin/reports"].post;
    expect(reportsOp.responses["201"]).toBeDefined();
    expect(reportsOp.responses["401"].description).toBe("Unauthorized");
    expect(reportsOp.responses["403"]).toEqual({
      description: "Forbidden",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: { reason: { type: "string" } },
            required: ["reason"],
            additionalProperties: false,
          },
        },
      },
    });
    expect(reportsOp.responses["422"]).toEqual({
      description: "Unprocessable Entity",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ValidationError" },
        },
      },
    });
    expect(spec.components.schemas.ValidationError).toBeDefined();

    // /public/{id} has an unconstrained path param and no input schemas -> no 422
    expect(spec.paths["/public/{id}"].get.responses["422"]).toBeUndefined();
  });

  it("handles 422 automatic emission, middleware-level schemas, description enrichment, and explicit overrides", async () => {
    const custom422 = z.object({ code: z.string() });
    const queryMw = t.middleware().query(z.object({ page: z.string().optional() }));

    const out = await generateOpenApi({
      manifest: {
        layouts: {
          "/validated/*": t.layout("/validated/*").use(queryMw),
        },
        routes: {
          "/unvalidated/:id": {
            GET: {
              layouts: [],
              route: t.get("/unvalidated/:id").handler(() => ok({ ok: true })),
            },
          },
          "/validated/items": {
            GET: {
              layouts: ["/validated/*"],
              route: t
                .get("/validated/items")
                .meta(openapiMeta({ responses: { 422: { description: "Invalid query" } } }))
                .handler(() => ok({ items: [] })),
            },
          },
          "/custom-422": {
            POST: {
              layouts: [],
              route: t
                .post("/custom-422")
                .body(z.object({ name: z.string() }))
                .meta(
                  openapiMeta({
                    responses: { 422: { description: "Custom validation", schema: custom422 } },
                  }),
                )
                .handler(() => ok({ ok: true })),
            },
          },
        },
      },
    });

    const unvalidatedOp = out.document.paths?.["/unvalidated/{id}"]?.get as any;
    expect(unvalidatedOp.responses["422"]).toBeUndefined();

    // Inherited from middleware schema + enriched description while keeping ValidationError $ref
    const validatedOp = out.document.paths?.["/validated/items"]?.get as any;
    expect(validatedOp.responses["422"]).toEqual({
      description: "Invalid query",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ValidationError" },
        },
      },
    });

    // Explicit schema in .meta() overrides default ValidationError
    const custom422Op = out.document.paths?.["/custom-422"]?.post as any;
    expect(custom422Op.responses["422"]).toEqual({
      description: "Custom validation",
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: { code: { type: "string" } },
            required: ["code"],
            additionalProperties: false,
          },
        },
      },
    });

    // When NO route needs default ValidationError, components.schemas.ValidationError is omitted
    const noSchemasOut = await generateOpenApi({
      manifest: {
        routes: {
          "/ping": {
            GET: {
              layouts: [],
              route: t.get("/ping").handler(() => ok({ pong: true })),
            },
          },
        },
      },
    });
    expect(noSchemasOut.document.components).toBeUndefined();
  });

  it("shallow-merges plain-object .body() schemas across middleware and route (inner wins per property)", async () => {
    const tenantBodyMw = t
      .middleware()
      .body(z.object({ tenantId: z.string(), title: z.number() }))
      .handler(async (_args, next) => next());

    const out = await generateOpenApi({
      manifest: {
        routes: {
          "/reports": {
            POST: {
              layouts: [],
              route: t
                .post("/reports")
                .use(tenantBodyMw)
                .body(z.object({ title: z.string(), urgent: z.boolean().optional() }))
                .handler(() => ok({ created: true })),
            },
          },
        },
      },
    });

    const postOp = out.document.paths?.["/reports"]?.post as any;
    expect(postOp.requestBody).toEqual({
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            properties: {
              tenantId: { type: "string" },
              title: { type: "string" },
              urgent: { type: "boolean" },
            },
            required: ["tenantId", "title"],
          },
        },
      },
    });
  });
});
