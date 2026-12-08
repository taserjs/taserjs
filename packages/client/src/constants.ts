import type { ClientResponseFormat } from "./types.js";

export const METHOD_MAP = {
  GET: "$get",
  POST: "$post",
  PUT: "$put",
  PATCH: "$patch",
  DELETE: "$delete",
  OPTIONS: "$options",
  QUERY: "$query",
} as const;

export type HttpMethodName = keyof typeof METHOD_MAP;
export type ClientMethodKey = (typeof METHOD_MAP)[HttpMethodName];

export const CLIENT_METHODS = new Set<string>(Object.values(METHOD_MAP));

export const CLIENT_TO_HTTP: Record<ClientMethodKey, string> = Object.fromEntries(
  Object.entries(METHOD_MAP).map(([http, client]) => [client, http]),
) as Record<ClientMethodKey, string>;

/**
 * Header the reply helpers stamp so their `_format` survives serialization. Mirrors
 * `RESPONSE_FORMAT_HEADER` in `@taserjs/utils`; the two packages version independently.
 */
export const RESPONSE_FORMAT_HEADER = "x-taser-format";

const RESPONSE_FORMATS: ReadonlySet<string> = new Set([
  "json",
  "text",
  "html",
  "binary",
  "stream",
  "redirect",
]);

export function isResponseFormat(value: unknown): value is ClientResponseFormat {
  return typeof value === "string" && RESPONSE_FORMATS.has(value);
}
