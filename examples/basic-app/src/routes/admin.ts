import { t } from "@taserjs/router";
import { unauthorized } from "@taserjs/router/reply";

/**
 * Cascading auth layout for /admin/*.
 *
 * Verifies a bearer token at boot-context level and pushes the user onto `state`, which is what
 * makes `state.user` typed in every child route. Also the branch that branch-scoped middleware is
 * bound to in src/middleware/require-active.ts.
 */
export default t.layout("/admin/*").use(async ({ req }, next) => {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const user = USERS.get(token);

  if (!user) {
    return unauthorized({ message: "Missing or invalid bearer token" });
  }

  return next({ user });
});

/** Mirrors the map in the Build a Protected API tutorial. */
const USERS = new Map([
  ["token-alice", { id: "usr_1", email: "alice@acme.dev", isActive: true, tier: "pro" as const }],
  ["token-bob", { id: "usr_2", email: "bob@acme.dev", isActive: false, tier: "free" as const }],
]);
