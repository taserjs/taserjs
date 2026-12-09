import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { OpenAPIV3_1 } from "openapi-types";

import { OPENAPI_META_KEY } from "./constants.js";

export { OPENAPI_META_KEY };

export interface OpenApiResponseMeta {
  readonly description?: string | undefined;
  readonly schema?: StandardSchemaV1 | undefined;
  readonly headers?: OpenAPIV3_1.ResponseObject["headers"] | undefined;
  readonly links?: OpenAPIV3_1.ResponseObject["links"] | undefined;
}

export interface OpenApiMeta {
  readonly summary?: string | undefined;
  readonly description?: string | undefined;
  readonly tags?: readonly string[] | undefined;
  readonly operationId?: string | undefined;
  readonly deprecated?: boolean | undefined;
  readonly externalDocs?: OpenAPIV3_1.ExternalDocumentationObject | undefined;
  readonly security?: readonly OpenAPIV3_1.SecurityRequirementObject[] | undefined;
  readonly responses?:
    | Readonly<Record<number | string, OpenAPIV3_1.ResponseObject | OpenApiResponseMeta>>
    | undefined;
  readonly servers?: readonly OpenAPIV3_1.ServerObject[] | undefined;
  readonly hide?: boolean | undefined;
  readonly extensions?: Readonly<Record<`x-${string}`, unknown>> | undefined;
}

export type OpenApiMetaRecord = Record<typeof OPENAPI_META_KEY, OpenApiMeta[]>;

export interface OpenApiMetaHelper {
  /** Creates a typed OpenAPI metadata entry for `.meta(openapi({ ... }))` on middlewares, layouts, and routes. */
  (meta: OpenApiMeta): OpenApiMetaRecord;
  /** Omits this route (or every route in a layout) from the generated OpenAPI document. */
  hide(): OpenApiMetaRecord;
}

function createMeta(meta: OpenApiMeta): OpenApiMetaRecord {
  return { [OPENAPI_META_KEY]: [meta] };
}

export const openapi: OpenApiMetaHelper = Object.assign(createMeta, {
  hide: (): OpenApiMetaRecord => createMeta({ hide: true }),
});

function canonicalStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys
      .map(
        (k) => `${JSON.stringify(k)}:${canonicalStringify((value as Record<string, unknown>)[k])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function dedupeStrings(items: readonly string[]): string[] {
  return [...new Set(items)];
}

export function dedupeObjects<T>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = canonicalStringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function mergeResponseMeta(
  prev: OpenAPIV3_1.ResponseObject | OpenApiResponseMeta,
  next: OpenAPIV3_1.ResponseObject | OpenApiResponseMeta,
): OpenAPIV3_1.ResponseObject | OpenApiResponseMeta {
  const prevObj = prev as OpenAPIV3_1.ResponseObject & OpenApiResponseMeta;
  const nextObj = next as OpenAPIV3_1.ResponseObject & OpenApiResponseMeta;
  const merged: Record<string, unknown> = { ...prevObj, ...nextObj };
  if (nextObj.schema !== undefined && nextObj.content === undefined) {
    delete merged.content;
  } else if (nextObj.content !== undefined && nextObj.schema === undefined) {
    delete merged.schema;
  }
  if (prevObj.headers && nextObj.headers) {
    merged.headers = { ...prevObj.headers, ...nextObj.headers };
  }
  if (prevObj.links && nextObj.links) {
    merged.links = { ...prevObj.links, ...nextObj.links };
  }
  return merged as OpenAPIV3_1.ResponseObject | OpenApiResponseMeta;
}

/**
 * Field-aware merge of OpenAPI metadata entries from outer layout middlewares -> outer layout ->
 * inner layout middlewares -> inner layout -> route middlewares -> route.
 */
export function mergeOpenApiMeta(entries: readonly OpenApiMeta[]): OpenApiMeta {
  const merged: Mutable<OpenApiMeta> = {};

  for (const entry of entries) {
    if (!entry) continue;
    if (entry.summary !== undefined) merged.summary = entry.summary;
    if (entry.description !== undefined) merged.description = entry.description;
    if (entry.operationId !== undefined) merged.operationId = entry.operationId;
    if (entry.deprecated !== undefined) merged.deprecated = entry.deprecated;
    if (entry.externalDocs !== undefined) merged.externalDocs = entry.externalDocs;
    if (entry.hide !== undefined) merged.hide = entry.hide;

    if (entry.tags) {
      merged.tags = dedupeStrings([...(merged.tags ?? []), ...entry.tags]);
    }
    if (entry.security) {
      merged.security = dedupeObjects([...(merged.security ?? []), ...entry.security]);
    }
    if (entry.servers) {
      merged.servers = dedupeObjects([...(merged.servers ?? []), ...entry.servers]);
    }
    if (entry.responses) {
      const nextResponses: Record<
        number | string,
        OpenAPIV3_1.ResponseObject | OpenApiResponseMeta
      > = { ...merged.responses };
      for (const [status, res] of Object.entries(entry.responses)) {
        const prev = nextResponses[status];
        nextResponses[status] = prev ? mergeResponseMeta(prev, res) : res;
      }
      merged.responses = nextResponses;
    }
    if (entry.extensions) {
      merged.extensions = { ...merged.extensions, ...entry.extensions };
    }
  }

  return merged;
}

/** Extracts and merges all `openapi(...)` metadata entries across a chain of holders. */
export function collectChainMeta(
  holders: readonly { readonly metadata?: Record<string, unknown> | undefined }[],
): OpenApiMeta {
  const entries: OpenApiMeta[] = [];
  for (const holder of holders) {
    const raw = holder.metadata?.[OPENAPI_META_KEY];
    if (!Array.isArray(raw)) continue;
    for (const item of raw) {
      if (item && typeof item === "object") {
        entries.push(item as OpenApiMeta);
      }
    }
  }
  return mergeOpenApiMeta(entries);
}
