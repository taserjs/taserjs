import { t } from "@taserjs/router";
import { ok } from "@taserjs/router/reply";
import { describe, expect, it } from "vitest";

import { openapi } from "../src/index.js";
import { collectChainMeta } from "../src/meta.js";

describe("openapi() metadata & chain merging", () => {
  it("merges layout, middleware, and route metadata with field-aware rules", () => {
    const layout = t.layout("/admin").meta(
      openapi({
        tags: ["Admin"],
        security: [{ bearerAuth: [], apiKey: [] }],
        responses: { 401: { description: "Unauthorized" } },
      }),
    );

    const mw = t
      .middleware()
      .meta(
        openapi({
          tags: ["Admin", "Audit"],
          security: [{ apiKey: [], bearerAuth: [] }],
          responses: { 403: { description: "Forbidden" } },
        }),
      )
      .handler(async (_args, next) => next());

    const route = t
      .get("/admin/users")
      .use(mw)
      .meta(
        openapi({
          summary: "List admin users",
          tags: ["Users"],
          extensions: { "x-internal": true },
        }),
      )
      .handler(() => ok({ users: [] }));

    const merged = collectChainMeta([layout, mw, route]);
    expect(merged.summary).toBe("List admin users");
    expect(merged.tags).toEqual(["Admin", "Audit", "Users"]);
    // Key-order independent security deduplication
    expect(merged.security).toEqual([{ bearerAuth: [], apiKey: [] }]);
    expect(Object.keys(merged.responses ?? {})).toEqual(["401", "403"]);
    expect(merged.extensions).toEqual({ "x-internal": true });
  });

  it("supports openapi.hide() shorthand", () => {
    const route = t
      .get("/internal")
      .meta(openapi.hide())
      .handler(() => ok({ secret: true }));

    const merged = collectChainMeta([route]);
    expect(merged.hide).toBe(true);
  });

  it("merges per-status response fields without losing middleware schema when inner overrides description", () => {
    const errorSchema = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (v: unknown) => ({ value: v }),
      },
    };
    const mw = t
      .middleware(async (_args, next) => next())
      .meta(
        openapi({
          responses: {
            401: {
              description: "Missing token",
              schema: errorSchema,
              headers: { "WWW-Authenticate": { description: "Bearer realm" } },
            },
          },
        }),
      );
    const layout = t.layout("/admin").meta(
      openapi({
        responses: {
          401: {
            description: "Admin token required",
            headers: { "X-Reason": { description: "Reason code" } },
          },
        },
      }),
    );

    const merged = collectChainMeta([mw, layout]);
    expect(merged.responses?.[401]).toEqual({
      description: "Admin token required",
      schema: errorSchema,
      headers: {
        "WWW-Authenticate": { description: "Bearer realm" },
        "X-Reason": { description: "Reason code" },
      },
    });
  });
});
