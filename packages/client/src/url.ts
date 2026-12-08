import { CLIENT_METHODS, CLIENT_TO_HTTP, type ClientMethodKey } from "./constants.js";

export function isClientMethod(key: string): boolean {
  return CLIENT_METHODS.has(key);
}

export function clientMethodToHttp(method: string): string {
  return CLIENT_TO_HTTP[method as ClientMethodKey] ?? method.replace(/^\$/, "").toUpperCase();
}

export function isDynamicSegment(segment: string): boolean {
  return segment === "*" || segment.startsWith(":") || segment.startsWith("_");
}

export function decodeClientSegment(segment: string): string {
  if (isDynamicSegment(segment)) return segment;
  if (segment.startsWith("$")) return `.${segment.slice(1).replaceAll("_", "-")}`;
  return segment.replaceAll("_", "-");
}

export function joinUrl(baseUrl: string, segments: string[]): string {
  const base = baseUrl.replace(/\/+$/, "");
  const path = segments
    .flatMap((s) => s.split("/"))
    .filter(Boolean)
    .join("/");
  return `${base}${path ? `/${path}` : ""}` || "/";
}

export function applyPathParams(
  segments: string[],
  param: Record<string, unknown> | undefined,
): string[] {
  return segments
    .flatMap((s) => s.split("/"))
    .filter(Boolean)
    .map((segment) => {
      if (!isDynamicSegment(segment)) return decodeClientSegment(segment);

      const isSplat = segment === "_splat" || segment === "*";
      const name = isSplat ? "_splat" : segment.slice(1);
      const val = isSplat ? (param?._splat ?? param?.["*"]) : param?.[name];
      if (val === undefined || val === null) throw new Error(`Missing path param "${name}"`);
      return encodeURIComponent(String(val));
    });
}

const serializeQueryValue = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

export function buildQueryEntries(
  query: Record<string, unknown> | undefined,
): [string, string | string[]][] {
  if (!query) return [];

  const entries: [string, string | string[]][] = [];
  for (const [key, val] of Object.entries(query)) {
    if (val === undefined || val === null) continue;

    if (Array.isArray(val)) {
      const items = val.filter((v) => v !== undefined && v !== null).map(serializeQueryValue);
      if (items.length > 0) entries.push([key, items]);
      continue;
    }

    entries.push([key, serializeQueryValue(val)]);
  }
  return entries;
}

export function buildSearchParams(query: Record<string, unknown> | undefined): string {
  const params = new URLSearchParams();
  for (const [key, value] of buildQueryEntries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    } else {
      params.set(key, value);
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

export type HeaderValue =
  | Record<string, string>
  | (() => Record<string, string> | Promise<Record<string, string>>);

export function resolveHeaders(
  ...sources: Array<HeaderValue | undefined>
): Promise<Record<string, string>> | Record<string, string> {
  const merge = (list: Array<Record<string, string> | undefined>) =>
    Object.assign({}, ...list.filter((s): s is Record<string, string> => Boolean(s)));

  if (!sources.some((s) => typeof s === "function")) {
    return merge(sources as Array<Record<string, string> | undefined>);
  }

  return Promise.all(sources.map(async (s) => (typeof s === "function" ? s() : s))).then(merge);
}
