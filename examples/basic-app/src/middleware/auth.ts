import { openapi } from "@taserjs/openapi";
import { middleware } from "@taserjs/router";
import { forbidden, unauthorized } from "@taserjs/router/reply";

/** Mirrors the map in the Build a Protected API tutorial. */
const USERS = new Map([
  ["token-alice", { id: "usr_1", email: "alice@acme.dev", isActive: true, tier: "pro" as const }],
  ["token-bob", { id: "usr_2", email: "bob@acme.dev", isActive: false, tier: "free" as const }],
]);

/**
 * Auth — mounted by the /admin/* layout, alongside the storage middleware.
 *
 * Deliberately UNscoped (no branch argument). A layout cannot mount a middleware that is itself
 * bound to that layout's own branch: `middleware("/admin/*")` inside `t.layout("/admin/*")` makes
 * the layout's type depend on itself and tsc reports TS2502 / TS7022. State is threaded explicitly
 * through `next({ ... })` instead, and consumers declare what they expect with `.requires<>()`.
 */
export const requireAuth = middleware(async ({ req }, next) => {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const user = USERS.get(token);

  if (!user) {
    return unauthorized({ message: "Missing or invalid bearer token" });
  }
  if (!user.isActive) {
    return forbidden({ message: "Account suspended" });
  }

  // Cascades into `state` for every route under the layout.
  return next({ user, userTier: user.tier });
}).meta(openapi({ security: [{ bearerAuth: [] }] }));
