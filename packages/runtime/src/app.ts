import {
  ResponseValidationError,
  UnsupportedMediaTypeError,
  ValidationError,
} from "@taserjs/utils";
import { Hono } from "hono";
import type { Context } from "hono";

import { createBootManager } from "./context.js";
import { resolveMiddlewares } from "./layout.js";
import { createPipeline } from "./pipeline.js";
import {
  compileMountPath,
  createMiddlewareRequest,
  createTaserRequest,
  isStaticRoutePath,
} from "./request.js";
import type {
  MiddlewareHandler,
  RouteManifest,
  TaserApp,
  TaserDefinition,
  TaserRequest,
} from "./types.js";
import { validationErrorResponse } from "./validation.js";

function catchResponse(err: unknown): Response {
  if (err instanceof Response) {
    return err;
  }
  throw err;
}

function normalizeBasePath(basePath?: string): string {
  if (!basePath || basePath === "/") return "";
  let base = basePath.trim();
  if (!base.startsWith("/")) base = `/${base}`;
  if (base.endsWith("/")) base = base.slice(0, -1);
  return base;
}

function prefixRoutePath(basePath: string, routePath: string): string {
  if (!basePath) return routePath;
  const normalizedRoute = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (normalizedRoute === "/") return basePath;
  return `${basePath}${normalizedRoute}`;
}

function withMiddlewareRequest(handler: MiddlewareHandler, mountPath: string): MiddlewareHandler {
  const compiledMount = compileMountPath(mountPath);
  return (args, next) => {
    const req = createMiddlewareRequest(args.req, compiledMount);
    (args as Record<string, unknown>).req = req;
    (args as Record<string, unknown>).params = req.params;
    return handler(args, next);
  };
}

export function createTaserApp(manifest: RouteManifest, taser?: TaserDefinition<any>): TaserApp {
  const options = taser?.options;
  const basePath = normalizeBasePath(options?.basePath);
  const app = new Hono();
  const contextDef = options?.context;
  const customNotFound = options?.notFound;
  const customOnError = options?.onError;
  const bootManager = createBootManager(contextDef);

  const hasContext = Boolean(contextDef);
  const hasRequestHook = Boolean(contextDef?.request);

  function resolveContextSync(c: Context): Record<string, unknown> | null {
    if (!hasContext) {
      return { context: c };
    }
    if (!hasRequestHook) {
      const boot = bootManager.getBootSync();
      if (boot) {
        return { ...boot, context: c };
      }
    }
    return null;
  }

  async function resolveContext(c: Context, req: TaserRequest): Promise<Record<string, unknown>> {
    const syncResult = resolveContextSync(c);
    if (syncResult) return syncResult;

    const bootData = bootManager.getBootSync() ?? (await bootManager.getBoot());
    const reqData = contextDef?.request ? await contextDef.request(req) : {};
    return {
      ...bootData,
      ...reqData,
      context: c,
    };
  }

  app.onError(async (err: unknown, c: Context) => {
    if (err instanceof ValidationError) {
      return validationErrorResponse(c, err.issues);
    }

    if (err instanceof ResponseValidationError) {
      return c.json(
        {
          message: "Response Validation Failed",
          status: err.status,
          issues: err.issues,
          data: err.data,
        },
        500,
      );
    }

    if (err instanceof UnsupportedMediaTypeError) {
      return err.response;
    }

    if (err instanceof Response) {
      return err;
    }

    if (customOnError) {
      const req = createTaserRequest(c);
      return await customOnError(err, req);
    }

    return c.text((err as Error)?.message || "Internal Server Error", 500);
  });

  for (const [routePath, methods] of Object.entries(manifest.routes)) {
    for (const [methodKey, entry] of Object.entries(methods)) {
      const routeDefinition = entry.route;
      const method = (routeDefinition.method || methodKey).toUpperCase();
      const rawTargetPath = routeDefinition.path || routePath;
      const targetPath = prefixRoutePath(basePath, rawTargetPath);
      const isStatic = isStaticRoutePath(targetPath);

      const middlewares = resolveMiddlewares(entry, manifest).map(({ handler, mountPath }) =>
        withMiddlewareRequest(
          handler,
          mountPath === undefined ? targetPath : prefixRoutePath(basePath, mountPath),
        ),
      );
      const pipeline = createPipeline(
        middlewares,
        routeDefinition.handler,
        routeDefinition.schemas,
        options?.response,
        catchResponse,
      );

      const routeHandler = (c: Context) => {
        try {
          const req = createTaserRequest(c, targetPath, isStatic);
          const syncCtx = resolveContextSync(c);
          if (syncCtx) {
            return pipeline(req, syncCtx);
          }

          return resolveContext(c, req)
            .then((asyncCtx) => pipeline(req, asyncCtx))
            .catch(catchResponse);
        } catch (err) {
          return catchResponse(err);
        }
      };

      if (method === "ALL") {
        app.all(targetPath, routeHandler);
      } else if (method === "ANY") {
        const methodsToMount =
          routeDefinition.methods && routeDefinition.methods.length > 0
            ? routeDefinition.methods.map((m) => m.toUpperCase())
            : ["GET", "POST", "PUT", "DELETE", "PATCH"];
        app.on(methodsToMount, targetPath, routeHandler);
      } else {
        app.on(method, targetPath, routeHandler);
      }
    }
  }

  if (customNotFound) {
    const notFoundHandler = async (c: Context) => {
      const req = createTaserRequest(c);
      const ctx = resolveContextSync(c) ?? (await resolveContext(c, req));
      return await customNotFound({ req, ctx });
    };

    if (basePath) {
      app.all(`${basePath}/*`, notFoundHandler);
      app.all(basePath, notFoundHandler);
    } else {
      app.notFound(notFoundHandler);
    }
  }

  return app;
}
