import { RESPONSE_FORMAT_HEADER } from "@taserjs/utils";
import { cors as honoCors } from "hono/cors";

import { hono } from "../hono.js";
import type { MiddlewareDefinition } from "../types.js";

export type CORSOptions = Parameters<typeof honoCors>[0];

function exposeFormatHeader(options?: CORSOptions): CORSOptions {
  const existing = options?.exposeHeaders ?? [];
  const covered = existing.some(
    (h) => h.toLowerCase() === RESPONSE_FORMAT_HEADER || (!options?.credentials && h === "*"),
  );
  return covered ? options : { ...options, exposeHeaders: [...existing, RESPONSE_FORMAT_HEADER] };
}

export function cors(options?: CORSOptions): MiddlewareDefinition {
  return hono(honoCors(exposeFormatHeader(options)));
}
