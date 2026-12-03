import type { Context } from "hono";

import type {
  MiddlewareDefinition,
  MiddlewareHandler,
  RouteManifest,
  RouteManifestEntry,
} from "./types.js";
import { hasSchemas, validateSchemas } from "./validation.js";

export interface ResolvedMiddleware {
  readonly handler: MiddlewareHandler;
  /** Canonical mount path for this middleware's `_splat`; undefined for unscoped middleware. */
  readonly mountPath?: string | undefined;
}

export function resolveMiddleware(mw: MiddlewareDefinition): MiddlewareHandler {
  if (hasSchemas(mw.schemas)) {
    const schemas = mw.schemas!;
    const handler = mw.handler;
    return (args, next) => {
      const honoContext = (args.ctx as Record<string, unknown>).context as Context | undefined;
      const invoke = () =>
        handler({ ...args, params: args.req.params, query: args.req.query } as any, next);
      const validation = validateSchemas(schemas, args.req, honoContext);
      return validation instanceof Promise ? validation.then(invoke) : invoke();
    };
  }

  return mw.handler;
}

function resolveMountPath(layoutId: string, manifest: RouteManifest): string {
  return manifest.layouts?.[layoutId]?.path ?? layoutId;
}

export function resolveMiddlewares(
  entry: RouteManifestEntry,
  manifest: RouteManifest,
): ResolvedMiddleware[] {
  const middlewares: ResolvedMiddleware[] = [];

  if (entry.layouts) {
    for (const layoutId of entry.layouts) {
      const layout = manifest.layouts?.[layoutId];
      if (!layout?.middlewares) continue;

      const mountPath = resolveMountPath(layoutId, manifest);
      for (const mw of layout.middlewares) {
        middlewares.push({ handler: resolveMiddleware(mw), mountPath });
      }
    }
  }

  if (entry.route.middlewares) {
    for (const mw of entry.route.middlewares) {
      middlewares.push({
        handler: resolveMiddleware(mw),
        mountPath: mw.layoutId ? resolveMountPath(mw.layoutId, manifest) : undefined,
      });
    }
  }

  return middlewares;
}
