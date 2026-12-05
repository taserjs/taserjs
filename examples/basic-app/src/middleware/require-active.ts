import { middleware } from "@taserjs/router";
import { forbidden } from "@taserjs/router/reply";

/**
 * Branch-scoped middleware bound to the /admin/* layout.
 *
 * The layout ID must be a `LayoutTree` key, including the `/*` suffix. This file is the regression
 * guard for documentation that previously said `middleware("/admin", ...)`, which does not compile.
 * It also proves compile-time branch enforcement: mounting this on a route outside /admin/* fails tsc.
 */
export const requireActiveUser = middleware("/admin/*", async ({ state }, next) => {
  if (!state.user.isActive) {
    return forbidden({ message: "Account suspended" });
  }

  return next({ userTier: state.user.tier });
});
