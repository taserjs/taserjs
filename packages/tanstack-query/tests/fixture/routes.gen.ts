/**
 * Hand-written stand-in for `src/.taserjs/routes.gen.ts`.
 *
 * Mirrors the generator's output shape, including the `declare module`
 * augmentation. That augmentation is what makes the router's builders carry
 * types — without it every `t.<verb>()` is untyped and client inference
 * degrades to `any`, which would make type assertions below vacuous.
 */
import routeUserList from "./routes/users.get.js";
import routeUserCreate from "./routes/users.post.js";
import routeUserById from "./routes/users/$id.get.js";
import routeText from "./routes/text.get.js";

export type LayoutTree = {};

export const layoutManifest = {} as const;

export const routeManifest = {
  layouts: layoutManifest,
  routes: {
    "/users": {
      GET: { layouts: [], route: routeUserList },
      POST: { layouts: [], route: routeUserCreate },
    },
    "/users/:id": {
      GET: { layouts: [], route: routeUserById },
    },
    "/text": {
      GET: { layouts: [], route: routeText },
    },
  },
} as const;

export type RouteManifest = typeof routeManifest;
export type AppManifest = RouteManifest;

export type RoutePath = "/users" | "/users/:id" | "/text";

export type LayoutHierarchy = {};

export type RouteByPathMethod = {
  "/users": { GET: { layouts: readonly [] }; POST: { layouts: readonly [] } };
  "/users/:id": { GET: { layouts: readonly [] } };
  "/text": { GET: { layouts: readonly [] } };
};

declare module "@taserjs/router" {
  interface RouterRegister {
    RoutePath: RoutePath;
    LayoutTree: LayoutTree;
    LayoutHierarchy: LayoutHierarchy;
    RouteByPathMethod: RouteByPathMethod;
  }
}
