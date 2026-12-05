import { middleware } from "@taserjs/router";

/**
 * Storage — mounted by the /admin/* layout, beside auth.
 *
 * `.requires<>()` declares the upstream state it needs (`state.user`) rather than assuming it.
 * tsc checks the declaration against whatever the layout actually cascades, so this still fails to
 * compile if auth is removed or if this middleware is mounted before it.
 *
 * The client is delivered with `next.provide`, so it arrives as a top-level handler argument
 * (`storage`) instead of on `state`, because it is a live object with methods, not data.
 */
export const withStorage = middleware()
  .requires<{ state: { user: { id: string } } }>()
  .handler(({ state }, next) => {
    const bucket = `tenant-${state.user.id}`;

    return next.provide({
      storage: {
        bucket,
        put: async (key: string, _body: unknown) => `${bucket}/${key}`,
      },
    });
  });
