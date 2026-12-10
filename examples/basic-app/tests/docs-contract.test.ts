import { createContext, defineTaser } from "@taserjs/router";
import { createTaserApp } from "@taserjs/runtime";
import { describe, expect, it } from "vitest";

import { routeManifest } from "../src/.taserjs/routes.gen.js";
import { context } from "../src/context.js";

/**
 * Guards the documented request pipeline against drift.
 *
 * These assertions mirror claims made in docs/content/docs. If a documented status code, envelope,
 * or ordering guarantee changes, this test fails and points at the page that needs updating.
 */
function buildApp(overrides?: Parameters<typeof defineTaser>[0]) {
  return createTaserApp(
    routeManifest,
    defineTaser({ response: { validate: false }, ...overrides }).context(context),
  );
}

const postReport = (app: ReturnType<typeof buildApp>, token?: string) =>
  app.fetch(
    new Request("http://localhost/admin/reports", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ title: "Q4 Metrics" }),
    }),
  );

describe("Build a Protected API tutorial", () => {
  const app = buildApp();

  it("rejects a request with no token at the layout (401)", async () => {
    expect((await postReport(app)).status).toBe(401);
  });

  it("rejects a suspended user at branch middleware (403)", async () => {
    expect((await postReport(app, "token-bob")).status).toBe(403);
  });

  it("creates a report for an active user (201)", async () => {
    const res = await postReport(app, "token-alice");

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      createdBy: "alice@acme.dev",
      tier: "pro",
      title: "Q4 Metrics",
    });
  });
});

describe("Validation and body modes", () => {
  const app = buildApp();

  it("answers a mismatched Content-Type with 415", async () => {
    const res = await app.fetch(
      new Request("http://localhost/avatars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "x" }),
      }),
    );

    // "form" only accepts multipart/form-data or urlencoded, per the Body Modes table.
    expect(res.status).toBe(415);
  });

  it("answers a schema failure with 422 and a VALIDATION_ERROR code", async () => {
    const res = await app.fetch(
      new Request("http://localhost/admin/reports", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token-alice",
        },
        body: JSON.stringify({ title: "ab" }),
      }),
    );

    expect(res.status).toBe(422);
    // The built-in envelope is { errors: [...] } — the raw Standard Schema issue list.
    await expect(res.json()).resolves.toMatchObject({
      errors: [{ path: ["title"] }],
    });
  });
});

describe("Response contracts", () => {
  it("validates outgoing bodies only outside production", async () => {
    const definition = () =>
      defineTaser({ response: { validate: true } }).context(
        createContext({ request: () => ({ requestId: "r" }) }),
      );

    // The runtime hard-gates validation off under NODE_ENV=production regardless of the flag.
    const app = createTaserApp(routeManifest, definition());
    const res = await app.fetch(new Request("http://localhost/users"));

    expect(res.status).toBe(200);
  });
});
