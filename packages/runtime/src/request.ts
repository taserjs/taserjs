import type { Context } from "hono";

import { parseQueryString, type ParsedQuery } from "./query.js";
import type { TaserHeaders, TaserRequest } from "./types.js";

const EMPTY_PARAMS: Record<string, string> = Object.freeze({});

export function isStaticRoutePath(path: string | undefined): boolean {
  return Boolean(path && !path.includes(":") && !path.includes("*") && !path.includes("?"));
}

function resolveRoutePath(c: Context, targetPath: string | undefined): string | undefined {
  if (targetPath !== undefined) return targetPath;
  try {
    return c.req.routePath;
  } catch {
    return undefined;
  }
}

/** Extracts the splat remainder of `currentPath` relative to a mount path, resolving `:params`. */
function resolveSplat(
  currentPath: string,
  mountPath: string,
  params: Record<string, string>,
): string | undefined {
  const starIdx = mountPath.indexOf("*");
  if (starIdx === -1) return undefined;
  let prefix = mountPath.slice(0, starIdx);
  for (const [key, val] of Object.entries(params)) {
    prefix = prefix.replace(`:${key}`, val);
  }
  return currentPath.startsWith(prefix) ? currentPath.slice(prefix.length) : "";
}

function resolveInitialParams(
  c: Context,
  targetPath: string | undefined,
  isStatic: boolean | undefined,
): Record<string, string> {
  if (isStatic || isStaticRoutePath(targetPath)) {
    return EMPTY_PARAMS;
  }
  try {
    const params = { ...c.req.param() };
    // Hono owns the wire-level params. `_splat` is always a Taser view overlay.
    delete params._splat;
    return params;
  } catch {
    return {};
  }
}

function createSplatParamsGetter(
  getBase: () => Record<string, string>,
  splat: string,
): () => Record<string, string> {
  let lastBase: Record<string, string> | undefined;
  let lastView: Record<string, string> | undefined;
  return () => {
    const base = getBase();
    if (lastBase !== base) {
      lastBase = base;
      lastView = { ...base, _splat: splat };
    }
    return lastView!;
  };
}

export function createTaserRequest(
  c: Context,
  targetPath?: string,
  isStatic?: boolean,
): TaserRequest {
  let params = resolveInitialParams(c, targetPath, isStatic);
  let query: ParsedQuery | undefined;
  let headers: TaserHeaders | undefined;
  let body: unknown;

  const routePath = isStatic ? undefined : resolveRoutePath(c, targetPath);
  const splat = routePath ? resolveSplat(c.req.path, routePath, params) : undefined;
  const getParams =
    splat === undefined ? () => params : createSplatParamsGetter(() => params, splat);

  return {
    get raw(): Request {
      return c.req.raw;
    },
    get method(): string {
      return c.req.method;
    },
    get url(): string {
      return c.req.url;
    },
    get path(): string {
      return c.req.path;
    },
    get headers(): TaserHeaders {
      return (headers ??= c.req.raw.headers as unknown as TaserHeaders);
    },
    get query(): ParsedQuery {
      return (query ??= parseQueryString(c.req.url));
    },
    set query(val: ParsedQuery) {
      query = val;
    },
    get body(): unknown {
      return body;
    },
    set body(val: unknown) {
      body = val;
    },
    get params(): Record<string, string> {
      return getParams();
    },
    set params(value: Record<string, string>) {
      // `_splat` is a per-view overlay, so it must never persist in the shared facet.
      const next = { ...value };
      delete next._splat;
      params = next;
    },
  };
}

/**
 * Creates a request view for a single middleware layer. It shares params, query and body with the
 * route request so validation coercion still propagates, but exposes `_splat` relative to the
 * middleware's own mount path. Non-wildcard mounts expose `""`, matching the middleware type
 * contract, without leaking `_splat` into the terminal route handler.
 */
export function createMiddlewareRequest(req: TaserRequest, mountPath: string): TaserRequest {
  const splat = resolveSplat(req.path, mountPath, req.params) ?? "";
  const getParams = createSplatParamsGetter(() => req.params, splat);

  return Object.create(req, {
    params: {
      enumerable: true,
      configurable: true,
      get: getParams,
      set(value: Record<string, string>) {
        req.params = value;
      },
    },
  });
}
