import type { Context } from "hono";

import { parseQueryString, type ParsedQuery } from "./query.js";
import type { TaserHeaders, TaserRequest } from "./types.js";

const EMPTY_PARAMS: Record<string, string> = Object.freeze({});
const EMPTY_QUERY: ParsedQuery = Object.freeze({});
const RAW_FACETS: unique symbol = Symbol("taser.rawFacets");

/** Internal unexposed raw facets used as the input to every `validateSchemas` step. */
export interface RawRequestFacets {
  readonly params: Record<string, string>;
  readonly query: ParsedQuery;
  body: unknown;
}

class RawFacetsView implements RawRequestFacets {
  readonly _req: TaserRequestImpl;

  constructor(req: TaserRequestImpl) {
    this._req = req;
  }

  get params(): Record<string, string> {
    return this._req._rawParams;
  }

  get query(): ParsedQuery {
    return (this._req._rawQuery ??= parseQueryString(this._req._c.req.url));
  }

  get body(): unknown {
    return this._req._rawBody;
  }

  set body(val: unknown) {
    this._req._rawBody = val;
  }
}

class TaserRequestImpl implements TaserRequest {
  readonly _c: Context;
  readonly _rawParams: Record<string, string>;
  _rawQuery: ParsedQuery | undefined = undefined;
  _rawBody: unknown = undefined;
  _rawFacets: RawRequestFacets | undefined = undefined;
  _params: Record<string, string>;
  _query: ParsedQuery = EMPTY_QUERY;
  _body: unknown = undefined;
  _headers: TaserHeaders | undefined = undefined;
  readonly _splat: string | undefined;
  _paramsViewSource: Record<string, string> | undefined = undefined;
  _paramsView: Record<string, string> | undefined = undefined;

  constructor(c: Context, rawParams: Record<string, string>, splat: string | undefined) {
    this._c = c;
    this._rawParams = rawParams;
    this._params = rawParams;
    this._splat = splat;
  }

  get [RAW_FACETS](): RawRequestFacets {
    return (this._rawFacets ??= new RawFacetsView(this));
  }

  get raw(): Request {
    return this._c.req.raw;
  }

  get method(): string {
    return this._c.req.method;
  }

  get url(): string {
    return this._c.req.url;
  }

  get path(): string {
    return this._c.req.path;
  }

  get headers(): TaserHeaders {
    return (this._headers ??= this._c.req.raw.headers as unknown as TaserHeaders);
  }

  get query(): ParsedQuery {
    return this._query;
  }

  set query(val: ParsedQuery) {
    this._query = val;
  }

  get body(): unknown {
    return this._body;
  }

  set body(val: unknown) {
    this._body = val;
  }

  get params(): Record<string, string> {
    if (this._splat === undefined) return this._params;
    if (this._paramsViewSource !== this._params) {
      this._paramsViewSource = this._params;
      this._paramsView = { ...this._params, _splat: this._splat };
    }
    return this._paramsView!;
  }

  set params(value: Record<string, string>) {
    // `_splat` is a per-view overlay, so it must never persist in the shared facet.
    this._params = stripSplat(value);
  }
}

class MiddlewareRequestView implements TaserRequest {
  readonly _base: TaserRequest;
  readonly _splat: string;
  _paramsViewSource: Record<string, string> | undefined = undefined;
  _paramsView: Record<string, string> | undefined = undefined;

  constructor(base: TaserRequest, splat: string) {
    this._base = base;
    this._splat = splat;
  }

  get [RAW_FACETS](): RawRequestFacets | undefined {
    return (this._base as { [RAW_FACETS]?: RawRequestFacets })[RAW_FACETS];
  }

  get raw(): Request {
    return this._base.raw;
  }

  get method(): string {
    return this._base.method;
  }

  get url(): string {
    return this._base.url;
  }

  get path(): string {
    return this._base.path;
  }

  get headers(): TaserHeaders {
    return this._base.headers;
  }

  get query(): ParsedQuery {
    return this._base.query;
  }

  set query(val: ParsedQuery) {
    this._base.query = val;
  }

  get body(): unknown {
    return this._base.body;
  }

  set body(val: unknown) {
    this._base.body = val;
  }

  get params(): Record<string, string> {
    const base = this._base.params;
    if (this._paramsViewSource !== base) {
      this._paramsViewSource = base;
      this._paramsView = { ...base, _splat: this._splat };
    }
    return this._paramsView!;
  }

  set params(value: Record<string, string>) {
    this._base.params = value;
  }
}

export function getRawRequestFacets(req: TaserRequest): RawRequestFacets {
  const facets = (req as { [RAW_FACETS]?: RawRequestFacets })[RAW_FACETS];
  if (facets) return facets;
  // Fallback for hand-rolled mock requests in unit tests.
  return {
    get params() {
      return req.params;
    },
    get query() {
      return req.query;
    },
    get body() {
      return req.body;
    },
    set body(val: unknown) {
      req.body = val;
    },
  };
}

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

function stripSplat(params: Record<string, string>): Record<string, string> {
  const next = { ...params };
  delete next._splat;
  return next;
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
    // Hono owns the wire-level params. `_splat` is always a Taser view overlay.
    return stripSplat(c.req.param());
  } catch {
    return {};
  }
}

export function createTaserRequest(
  c: Context,
  targetPath?: string,
  isStatic?: boolean,
): TaserRequest {
  const rawParams = resolveInitialParams(c, targetPath, isStatic);
  const routePath = isStatic ? undefined : resolveRoutePath(c, targetPath);
  const splat = routePath ? resolveSplat(c.req.path, routePath, rawParams) : undefined;
  return new TaserRequestImpl(c, rawParams, splat);
}

/**
 * Creates a request view for a single middleware layer. It shares params, query and body with the
 * route request so validation coercion still propagates, but exposes `_splat` relative to the
 * middleware's own mount path. Non-wildcard mounts expose `""`, matching the middleware type
 * contract, without leaking `_splat` into the terminal route handler.
 */
export function createMiddlewareRequest(req: TaserRequest, mountPath: string): TaserRequest {
  const splat = resolveSplat(req.path, mountPath, req.params) ?? "";
  return new MiddlewareRequestView(req, splat);
}
