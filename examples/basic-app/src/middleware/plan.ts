import { middleware } from "@taserjs/router";
import { forbidden } from "@taserjs/router/reply";

/**
 * Route-level middleware — mounted by the handler, outside the layout.
 *
 * Same branch binding the docs teach (`/admin/*`, a generated LayoutTree key), but attached
 * per-route rather than once per subtree. Use this shape for concerns only some endpoints need:
 * plan gates, idempotency keys, per-route feature flags.
 *
 * It reads `state.user` cascaded by the layout's auth middleware, which is why this route also
 * compiles: removing auth from src/routes/admin.ts breaks this file, not at runtime, but in tsc.
 */
export const requirePaidPlan = middleware("/admin/*", async ({ state }, next) => {
  if (state.user.tier === "free") {
    return forbidden({ message: "This endpoint requires a paid plan" });
  }

  return next({ planChecked: true as const });
});
