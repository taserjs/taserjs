import { RESPONSE_FORMAT_HEADER } from "@taserjs/utils";
import { cors as honoCors } from "hono/cors";

import { hono } from "../hono.js";
import type { MiddlewareDefinition } from "../types.js";

export type CORSOptions = Parameters<typeof honoCors>[0];

/**
 * Exposes `x-taser-format` across origins so `@taserjs/client` (`safe()`) and
 * `@taserjs/tanstack-query` can read the route's response format under CORS.
 */
function withFormatHeaderExposed(options?: CORSOptions): CORSOptions {
  const existing = options?.exposeHeaders ?? [];
  const alreadyExposed = existing.some(
    (header) =>
      header.toLowerCase() === RESPONSE_FORMAT_HEADER || (!options?.credentials && header === "*"),
  );
  if (alreadyExposed) return options;
  return {
    ...options,
    exposeHeaders: [...existing, RESPONSE_FORMAT_HEADER],
  };
}

export function cors(options?: CORSOptions): MiddlewareDefinition {
  return hono(honoCors(withFormatHeaderExposed(options)));
}
