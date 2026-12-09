import { STATUS_CODES } from "node:http";

import { toOpenAPISchema } from "@standard-community/standard-openapi";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { RouteManifest, RouteManifestEntry, TaserDefinition } from "@taserjs/runtime";
import { DEFAULT_HTTP_METHODS, joinRoutePath, normalizeBasePath } from "@taserjs/utils";
import type { OpenAPIV3_1 } from "openapi-types";
import type ts from "typescript";

import {
  DEFAULT_API_TITLE,
  DEFAULT_API_VERSION,
  NO_CONTENT_STATUSES,
  OPENAPI_META_KEY,
  VALIDATION_ERROR_SCHEMA,
  VALIDATION_ERROR_SCHEMA_NAME,
} from "./constants.js";
import {
  collectChainMeta,
  dedupeObjects,
  type OpenApiMeta,
  type OpenApiResponseMeta,
} from "./meta.js";
import {
  createTsAnalyzer,
  getHandlerReturnType,
  getMiddlewareReturnTypes,
  unwrapTypedResponseMembers,
  type TsAnalyzerContext,
  type UnwrappedTypedResponse,
} from "./ts-analyzer.js";

export interface GenerateOpenApiOptions {
  readonly manifest: RouteManifest;
  readonly taser?: TaserDefinition<any> | undefined;
  readonly routesGenPath?: string | undefined;
  readonly cwd?: string | undefined;
  readonly tsconfigPath?: string | undefined;
  readonly previousProgram?: ts.Program | undefined;
  readonly info?: OpenAPIV3_1.InfoObject | undefined;
  readonly servers?: readonly OpenAPIV3_1.ServerObject[] | undefined;
  readonly securitySchemes?: Readonly<Record<string, OpenAPIV3_1.SecuritySchemeObject>> | undefined;
  readonly security?: readonly OpenAPIV3_1.SecurityRequirementObject[] | undefined;
}

export interface GenerateOpenApiResult {
  readonly document: OpenAPIV3_1.Document;
  readonly tsProgram?: ts.Program | undefined;
}

interface ChainHolder {
  readonly schemas?: {
    readonly params?: StandardSchemaV1 | undefined;
    readonly query?: StandardSchemaV1 | undefined;
    readonly body?:
      | StandardSchemaV1
      | { readonly schema?: StandardSchemaV1; readonly mode?: string | undefined }
      | undefined;
  };
  readonly metadata?: Record<string, unknown> | undefined;
}

interface PathParamRef {
  readonly name: string;
  readonly sourceName: string;
}

interface ExpandedPath {
  readonly openApiPath: string;
  readonly params: readonly PathParamRef[];
}

const STANDARD_SCHEMA_OPTS = { unrepresentable: "any" } as const;
const METHOD_ORDER = ["get", "post", "put", "patch", "delete", "options", "head", "trace", "query"];

function resolveEffectiveBasePath(
  rawBasePath: string | undefined,
  servers: readonly OpenAPIV3_1.ServerObject[] | undefined,
): string {
  const basePath = normalizeBasePath(rawBasePath);
  if (!basePath || !servers || servers.length === 0) return basePath;

  const allServersIncludeBase = servers.every((server) => {
    try {
      const pathname = normalizeBasePath(new URL(server.url, "http://localhost").pathname);
      return pathname === basePath || pathname.endsWith(basePath);
    } catch {
      return false;
    }
  });

  return allServersIncludeBase ? "" : basePath;
}

/**
 * Expands a Taser canonical path into one or more OpenAPI 3.1 compliant paths.
 * Optional segments (`:param?`) expand into both omitted and present variants so every
 * emitted `in: "path"` parameter satisfies OpenAPI 3.1's mandatory `required: true` rule.
 */
function expandOpenApiPaths(basePath: string, canonicalPath: string): ExpandedPath[] {
  const segments = canonicalPath.split("/").filter(Boolean);
  let variants: Array<{ parts: string[]; params: PathParamRef[] }> = [{ parts: [], params: [] }];

  for (const seg of segments) {
    if (seg === "*") {
      variants = variants.map((v) => ({
        parts: [...v.parts, "{wildcard}"],
        params: [...v.params, { name: "wildcard", sourceName: "*" }],
      }));
    } else if (seg.startsWith(":") && seg.endsWith("?")) {
      const name = seg.slice(1, -1);
      variants = variants.flatMap((v) => [
        v,
        {
          parts: [...v.parts, `{${name}}`],
          params: [...v.params, { name, sourceName: name }],
        },
      ]);
    } else if (seg.startsWith(":")) {
      const name = seg.slice(1);
      variants = variants.map((v) => ({
        parts: [...v.parts, `{${name}}`],
        params: [...v.params, { name, sourceName: name }],
      }));
    } else {
      variants = variants.map((v) => ({ ...v, parts: [...v.parts, seg] }));
    }
  }

  return variants.map((v) => {
    const routePath = v.parts.length === 0 ? "/" : `/${v.parts.join("/")}`;
    return {
      openApiPath: joinRoutePath(basePath, routePath),
      params: v.params,
    };
  });
}

function formatToMediaType(format: string): string | undefined {
  switch (format) {
    case "json":
      return "application/json";
    case "text":
      return "text/plain";
    case "html":
      return "text/html";
    case "binary":
    case "stream":
      return "application/octet-stream";
    case "redirect":
    case "unknown":
      return undefined;
    default:
      return "application/json";
  }
}

function bodyModeContent(
  mode: string | undefined,
  schema: OpenAPIV3_1.SchemaObject,
): Record<string, OpenAPIV3_1.MediaTypeObject> {
  switch (mode) {
    case "form":
      return {
        "multipart/form-data": { schema },
        "application/x-www-form-urlencoded": { schema },
      };
    case "urlencoded":
      return { "application/x-www-form-urlencoded": { schema } };
    case "text":
      return { "text/plain": { schema } };
    case "raw":
      return { "application/octet-stream": { schema } };
    default:
      return { "application/json": { schema } };
  }
}

function collectRouteChain(manifest: RouteManifest, entry: RouteManifestEntry): ChainHolder[] {
  const chain: ChainHolder[] = [];
  for (const layoutId of entry.layouts ?? []) {
    const layout = manifest.layouts?.[layoutId];
    if (!layout) continue;
    for (const mw of layout.middlewares ?? []) {
      chain.push(mw as ChainHolder);
    }
    chain.push(layout as ChainHolder);
  }
  for (const mw of entry.route.middlewares ?? []) {
    chain.push(mw as ChainHolder);
  }
  chain.push(entry.route as ChainHolder);
  return chain;
}

async function convertSchema(
  schema: StandardSchemaV1,
  io: "input" | "output",
  components: OpenAPIV3_1.ComponentsObject,
): Promise<OpenAPIV3_1.SchemaObject> {
  const result = await toOpenAPISchema(schema, {
    io,
    components,
    options: STANDARD_SCHEMA_OPTS,
  });
  return result.schema as OpenAPIV3_1.SchemaObject;
}

type BodyEntry = { schema: OpenAPIV3_1.SchemaObject; mode?: string | undefined };

function isInlineObjectSchema(schema: OpenAPIV3_1.SchemaObject): boolean {
  return Boolean(
    schema.properties &&
    !("$ref" in schema && schema.$ref) &&
    !schema.allOf &&
    !schema.oneOf &&
    !schema.anyOf &&
    (schema.type === undefined || schema.type === "object"),
  );
}

function mergeBodyEntries(prev: BodyEntry, next: BodyEntry): BodyEntry {
  const prevMode = prev.mode ?? "json";
  const nextMode = next.mode ?? "json";
  if (
    (next.mode !== undefined && nextMode !== prevMode) ||
    !isInlineObjectSchema(prev.schema) ||
    !isInlineObjectSchema(next.schema)
  ) {
    return next;
  }

  const required = new Set(Array.isArray(prev.schema.required) ? prev.schema.required : []);
  const nextRequired = new Set(Array.isArray(next.schema.required) ? next.schema.required : []);
  for (const key of Object.keys(next.schema.properties ?? {})) {
    if (nextRequired.has(key)) required.add(key);
    else required.delete(key);
  }

  const { required: _prevReq, ...prevRest } = prev.schema;
  const { required: _nextReq, ...nextRest } = next.schema;
  return {
    mode: next.mode ?? prev.mode,
    schema: {
      ...prevRest,
      ...nextRest,
      type: "object",
      properties: { ...prev.schema.properties, ...next.schema.properties },
      ...(required.size > 0 ? { required: [...required] } : {}),
    },
  };
}

async function resolveInputSchemas(
  chain: readonly ChainHolder[],
  components: OpenAPIV3_1.ComponentsObject,
): Promise<{
  paramProps: Record<string, OpenAPIV3_1.SchemaObject>;
  queryProps: Record<string, OpenAPIV3_1.SchemaObject>;
  queryRequired: Set<string>;
  bodyEntry?: { schema: OpenAPIV3_1.SchemaObject; mode?: string | undefined } | undefined;
}> {
  const resolved = await Promise.all(
    chain.map(async (holder) => {
      const schemas = holder.schemas;
      if (!schemas) return {};

      const bodyCfg = schemas.body as
        | { readonly schema?: StandardSchemaV1; readonly mode?: string | undefined }
        | undefined;
      const bodySchema = bodyCfg?.schema ?? (schemas.body as StandardSchemaV1 | undefined);

      const [params, query, body] = await Promise.all([
        schemas.params ? convertSchema(schemas.params, "input", components) : undefined,
        schemas.query ? convertSchema(schemas.query, "input", components) : undefined,
        bodySchema ? convertSchema(bodySchema, "input", components) : undefined,
      ]);

      return {
        params,
        query,
        body: body ? { schema: body, mode: bodyCfg?.mode } : undefined,
      };
    }),
  );

  const paramProps: Record<string, OpenAPIV3_1.SchemaObject> = {};
  const queryProps: Record<string, OpenAPIV3_1.SchemaObject> = {};
  const queryRequired = new Set<string>();
  let bodyEntry: { schema: OpenAPIV3_1.SchemaObject; mode?: string | undefined } | undefined;

  for (const item of resolved) {
    if (item.params?.properties) {
      Object.assign(paramProps, item.params.properties);
    }
    if (item.query?.properties) {
      const itemRequired = new Set(Array.isArray(item.query.required) ? item.query.required : []);
      for (const [key, propSchema] of Object.entries(item.query.properties)) {
        queryProps[key] = propSchema as OpenAPIV3_1.SchemaObject;
        if (itemRequired.has(key)) queryRequired.add(key);
        else queryRequired.delete(key);
      }
    }
    if (item.body) {
      bodyEntry = bodyEntry ? mergeBodyEntries(bodyEntry, item.body) : item.body;
    }
  }

  return { paramProps, queryProps, queryRequired, bodyEntry };
}

function buildParameters(
  pathParams: readonly PathParamRef[],
  paramProps: Record<string, OpenAPIV3_1.SchemaObject>,
  queryProps: Record<string, OpenAPIV3_1.SchemaObject>,
  queryRequired: ReadonlySet<string>,
): OpenAPIV3_1.ParameterObject[] {
  const parameters: OpenAPIV3_1.ParameterObject[] = [];

  for (const param of pathParams) {
    const schema = paramProps[param.sourceName] ?? paramProps[param.name] ?? { type: "string" };
    parameters.push({
      name: param.name,
      in: "path",
      required: true,
      schema: schema as NonNullable<OpenAPIV3_1.ParameterObject["schema"]>,
    });
  }

  for (const [name, schema] of Object.entries(queryProps)) {
    parameters.push({
      name,
      in: "query",
      required: queryRequired.has(name),
      schema: schema as NonNullable<OpenAPIV3_1.ParameterObject["schema"]>,
    });
  }

  return parameters;
}

function defaultStatusDescription(status: string): string {
  return STATUS_CODES[status] ?? `Response ${status}`;
}

function hasInputSchemas(chain: readonly ChainHolder[]): boolean {
  return chain.some((holder) =>
    Boolean(
      holder.schemas && (holder.schemas.params || holder.schemas.query || holder.schemas.body),
    ),
  );
}

function ensureValidationErrorRef(
  components: OpenAPIV3_1.ComponentsObject,
): OpenAPIV3_1.ReferenceObject {
  const schemas = (components.schemas ??= {});
  const existing = schemas[VALIDATION_ERROR_SCHEMA_NAME];
  const name =
    existing && existing !== VALIDATION_ERROR_SCHEMA
      ? `Taser${VALIDATION_ERROR_SCHEMA_NAME}`
      : VALIDATION_ERROR_SCHEMA_NAME;
  schemas[name] = VALIDATION_ERROR_SCHEMA;
  return { $ref: `#/components/schemas/${name}` };
}

function mergeSchemaUnion(schemas: readonly OpenAPIV3_1.SchemaObject[]): OpenAPIV3_1.SchemaObject {
  const unique = dedupeObjects(schemas);
  return unique.length === 1 ? unique[0]! : { anyOf: unique };
}

function applyTsInferredResponses(
  responses: Record<string, OpenAPIV3_1.ResponseObject>,
  args: {
    analyzer: TsAnalyzerContext;
    canonicalPath: string;
    methodKey: string;
    layoutIds: readonly string[];
    components: OpenAPIV3_1.ComponentsObject;
  },
): void {
  const { analyzer, canonicalPath, methodKey, layoutIds, components } = args;
  const members: UnwrappedTypedResponse[] = [];
  const handlerReturnType = getHandlerReturnType(analyzer, canonicalPath, methodKey);
  if (handlerReturnType) {
    members.push(...unwrapTypedResponseMembers(handlerReturnType, analyzer.checker));
  }
  for (const mwType of getMiddlewareReturnTypes(analyzer, canonicalPath, methodKey, layoutIds)) {
    members.push(
      ...unwrapTypedResponseMembers(mwType, analyzer.checker, { includeUntypedFallback: false }),
    );
  }
  if (members.length === 0) return;

  const grouped = new Map<
    string,
    { redirect: boolean; byMediaType: Map<string, OpenAPIV3_1.SchemaObject[]> }
  >();

  for (const member of members) {
    if (responses[member.status]) continue;
    let bucket = grouped.get(member.status);
    if (!bucket) {
      bucket = { redirect: false, byMediaType: new Map() };
      grouped.set(member.status, bucket);
    }

    if (member.format === "redirect") {
      bucket.redirect = true;
      continue;
    }
    if (NO_CONTENT_STATUSES.has(member.status)) continue;

    const mediaType = formatToMediaType(member.format);
    if (!mediaType || !member.payloadType) continue;

    const schema = analyzer.convertType(
      member.payloadType,
      components,
      `${methodKey} ${canonicalPath}`,
    );
    if (!schema) continue;

    const list = bucket.byMediaType.get(mediaType) ?? [];
    list.push(schema);
    bucket.byMediaType.set(mediaType, list);
  }

  for (const [status, bucket] of grouped) {
    if (bucket.redirect && bucket.byMediaType.size === 0) {
      responses[status] = { description: `Redirect (${status})` };
      continue;
    }
    const content: Record<string, OpenAPIV3_1.MediaTypeObject> = {};
    for (const [mediaType, schemas] of bucket.byMediaType) {
      content[mediaType] = { schema: mergeSchemaUnion(schemas) };
    }
    responses[status] = {
      description: defaultStatusDescription(status),
      ...(Object.keys(content).length > 0 ? { content } : {}),
    };
  }
}

function applyMetaResponses(
  responses: Record<string, OpenAPIV3_1.ResponseObject>,
  resolvedMetaResponses: readonly (readonly [
    string,
    OpenAPIV3_1.ResponseObject | OpenApiResponseMeta,
    OpenAPIV3_1.SchemaObject | undefined,
  ])[],
): void {
  for (const [status, rawRes, convertedSchema] of resolvedMetaResponses) {
    const metaRes = rawRes as OpenApiResponseMeta;
    const rawObj = rawRes as OpenAPIV3_1.ResponseObject;
    const existing = responses[status];

    if (existing) {
      responses[status] = {
        ...existing,
        ...(metaRes.description !== undefined ? { description: metaRes.description } : {}),
        ...(rawObj.headers ? { headers: { ...existing.headers, ...rawObj.headers } } : {}),
        ...(rawObj.links ? { links: { ...existing.links, ...rawObj.links } } : {}),
        ...(!existing.content && convertedSchema && !NO_CONTENT_STATUSES.has(status)
          ? { content: { "application/json": { schema: convertedSchema } } }
          : !existing.content && rawObj.content
            ? { content: rawObj.content }
            : {}),
      };
      continue;
    }

    if (convertedSchema && !NO_CONTENT_STATUSES.has(status)) {
      responses[status] = {
        description: metaRes.description ?? defaultStatusDescription(status),
        ...(metaRes.headers ? { headers: metaRes.headers } : {}),
        ...(metaRes.links ? { links: metaRes.links } : {}),
        content: { "application/json": { schema: convertedSchema } },
      };
    } else {
      const { schema: _ignored, ...rest } = rawObj as OpenAPIV3_1.ResponseObject & {
        schema?: unknown;
      };
      responses[status] = {
        ...rest,
        description: rawObj.description ?? defaultStatusDescription(status),
      };
    }
  }
}

async function buildResponses(args: {
  routeDef: RouteManifestEntry["route"];
  layoutIds: readonly string[];
  meta: OpenApiMeta;
  canonicalPath: string;
  methodKey: string;
  hasInputs: boolean;
  hasOnError: boolean;
  analyzer?: TsAnalyzerContext | undefined;
  components: OpenAPIV3_1.ComponentsObject;
}): Promise<Record<string, OpenAPIV3_1.ResponseObject>> {
  const {
    routeDef,
    layoutIds,
    meta,
    canonicalPath,
    methodKey,
    hasInputs,
    hasOnError,
    analyzer,
    components,
  } = args;
  const responses: Record<string, OpenAPIV3_1.ResponseObject> = {};

  const [resolvedReturns, resolvedMetaResponses] = await Promise.all([
    routeDef.returns
      ? Promise.all(
          Object.entries(routeDef.returns).map(async ([status, schema]) => {
            const converted = await convertSchema(schema, "output", components);
            return [status, converted] as const;
          }),
        )
      : [],
    meta.responses
      ? Promise.all(
          Object.entries(meta.responses).map(async ([status, rawRes]) => {
            const metaRes = rawRes as OpenApiResponseMeta;
            const converted = metaRes.schema
              ? await convertSchema(metaRes.schema, "output", components)
              : undefined;
            return [status, rawRes, converted] as const;
          }),
        )
      : [],
  ]);

  // 1. Unit-level .returns() wins per status code
  for (const [status, schema] of resolvedReturns) {
    responses[status] = NO_CONTENT_STATUSES.has(status)
      ? { description: defaultStatusDescription(status) }
      : {
          description: defaultStatusDescription(status),
          content: { "application/json": { schema } },
        };
  }

  // 2. TypeScript HandlerReturn + MiddlewareReturn fill unannotated statuses (combining multi-branch unions via anyOf)
  if (analyzer) {
    applyTsInferredResponses(responses, {
      analyzer,
      canonicalPath,
      methodKey,
      layoutIds,
      components,
    });
  }

  // 3. Automatic 422 response when any input schema (.params/.query/.body) exists in the chain
  if (hasInputs && !responses["422"]) {
    const meta422 = meta.responses?.["422"] as
      | (OpenApiResponseMeta & OpenAPIV3_1.ResponseObject)
      | undefined;
    const hasExplicit422Body = Boolean(meta422?.schema || meta422?.content);
    if (!hasExplicit422Body) {
      responses["422"] = {
        description: defaultStatusDescription("422"),
        content: {
          "application/json": {
            schema: ensureValidationErrorRef(components),
          },
        },
      };
    }
  }

  // 4. Merge explicit .meta(openapi({ responses })) — enrich existing statuses and add new ones
  applyMetaResponses(responses, resolvedMetaResponses);

  // 5. Default 500 response when onError is configured
  if (hasOnError && !responses["500"]) {
    responses["500"] = { description: defaultStatusDescription("500") };
  }

  // 6. OpenAPI 3.1 requires at least one response in a Responses Object
  if (Object.keys(responses).length === 0) {
    responses["200"] = { description: defaultStatusDescription("200") };
  }

  return responses;
}

function expandHttpMethods(methodKey: string, routeDef: RouteManifestEntry["route"]): string[] {
  if (methodKey === "ANY") {
    const methods =
      routeDef.methods && routeDef.methods.length > 0 ? routeDef.methods : DEFAULT_HTTP_METHODS;
    return methods.map((m) => m.toLowerCase());
  }
  if (methodKey === "ALL") {
    return DEFAULT_HTTP_METHODS.map((m) => m.toLowerCase());
  }
  return [methodKey.toLowerCase()];
}

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of Object.keys(record).sort()) {
    out[key] = record[key]!;
  }
  return out;
}

function sortPaths(paths: OpenAPIV3_1.PathsObject): OpenAPIV3_1.PathsObject {
  const sorted: OpenAPIV3_1.PathsObject = {};
  for (const pathKey of Object.keys(paths).sort()) {
    const pathItem = paths[pathKey] as Record<string, unknown>;
    const sortedItem: Record<string, unknown> = {};
    const keys = Object.keys(pathItem).sort((a, b) => {
      const ai = METHOD_ORDER.indexOf(a);
      const bi = METHOD_ORDER.indexOf(b);
      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b);
    });
    for (const k of keys) sortedItem[k] = pathItem[k];
    sorted[pathKey] = sortedItem as OpenAPIV3_1.PathItemObject;
  }
  return sorted;
}

export async function generateOpenApi(
  options: GenerateOpenApiOptions,
): Promise<GenerateOpenApiResult> {
  const { manifest, taser } = options;
  const effectiveBasePath = resolveEffectiveBasePath(taser?.options?.basePath, options.servers);
  const hasOnError = Boolean(taser?.options?.onError);

  const analyzer =
    options.routesGenPath && options.cwd
      ? createTsAnalyzer({
          routesGenPath: options.routesGenPath,
          cwd: options.cwd,
          tsconfigPath: options.tsconfigPath,
          previousProgram: options.previousProgram,
        })
      : undefined;

  const components: OpenAPIV3_1.ComponentsObject = {
    schemas: {},
    ...(options.securitySchemes ? { securitySchemes: { ...options.securitySchemes } } : {}),
  };
  const paths: OpenAPIV3_1.PathsObject = {};

  const routeEntries: Array<{
    canonicalPath: string;
    methodKey: string;
    entry: RouteManifestEntry;
  }> = [];
  for (const [canonicalPath, methodsMap] of Object.entries(manifest.routes)) {
    for (const [methodKey, entry] of Object.entries(methodsMap)) {
      routeEntries.push({ canonicalPath, methodKey, entry });
    }
  }

  const builtOperations = await Promise.all(
    routeEntries.map(async ({ canonicalPath, methodKey, entry }) => {
      const routeDef = entry.route;
      const chain = collectRouteChain(manifest, entry);
      const meta = collectChainMeta(chain);
      if (meta.hide) return [];

      // .all.ts routes are omitted unless explicitly annotated with .meta(openapi(...))
      if (methodKey === "ALL" && !routeDef.metadata?.[OPENAPI_META_KEY]) return [];

      const inputs = await resolveInputSchemas(chain, components);
      const responses = await buildResponses({
        routeDef,
        layoutIds: entry.layouts ?? [],
        meta,
        canonicalPath,
        methodKey,
        hasInputs: hasInputSchemas(chain),
        hasOnError,
        analyzer,
        components,
      });

      const expandedPaths = expandOpenApiPaths(effectiveBasePath, canonicalPath);
      const httpMethods = expandHttpMethods(methodKey, routeDef);
      const multiOperation = httpMethods.length > 1 || expandedPaths.length > 1;
      const operations: Array<{
        path: string;
        method: string;
        operation: Record<string, unknown>;
      }> = [];

      for (const [variantIndex, variant] of expandedPaths.entries()) {
        const parameters = buildParameters(
          variant.params,
          inputs.paramProps,
          inputs.queryProps,
          inputs.queryRequired,
        );

        const baseOperation: Record<string, unknown> = {
          ...(meta.summary !== undefined ? { summary: meta.summary } : {}),
          ...(meta.description !== undefined ? { description: meta.description } : {}),
          ...(meta.tags && meta.tags.length > 0 ? { tags: [...meta.tags] } : {}),
          ...(meta.deprecated !== undefined ? { deprecated: meta.deprecated } : {}),
          ...(meta.externalDocs ? { externalDocs: meta.externalDocs } : {}),
          ...(meta.security ? { security: [...meta.security] } : {}),
          ...(meta.servers ? { servers: [...meta.servers] } : {}),
          ...(parameters.length > 0 ? { parameters } : {}),
          ...(inputs.bodyEntry
            ? {
                requestBody: {
                  required: true,
                  content: bodyModeContent(inputs.bodyEntry.mode, inputs.bodyEntry.schema),
                },
              }
            : {}),
          responses,
          ...meta.extensions,
        };

        for (const method of httpMethods) {
          const operationId =
            meta.operationId === undefined
              ? undefined
              : !multiOperation
                ? meta.operationId
                : expandedPaths.length > 1 && httpMethods.length > 1
                  ? `${meta.operationId}_${method}_${variantIndex}`
                  : httpMethods.length > 1
                    ? `${meta.operationId}_${method}`
                    : `${meta.operationId}_${variantIndex}`;

          operations.push({
            path: variant.openApiPath,
            method,
            operation: {
              ...(operationId !== undefined ? { operationId } : {}),
              ...baseOperation,
            },
          });
        }
      }

      return operations;
    }),
  );

  for (const group of builtOperations) {
    for (const { path, method, operation } of group) {
      const pathItem = (paths[path] ??= {}) as Record<string, unknown>;
      pathItem[method] = operation;
    }
  }

  const sortedSchemas = sortRecord(components.schemas ?? {});
  const hasSchemas = Object.keys(sortedSchemas).length > 0;
  const sortedComponents: OpenAPIV3_1.ComponentsObject | undefined =
    hasSchemas || components.securitySchemes
      ? {
          ...(hasSchemas ? { schemas: sortedSchemas } : {}),
          ...(components.securitySchemes
            ? { securitySchemes: sortRecord(components.securitySchemes) }
            : {}),
        }
      : undefined;

  const document: OpenAPIV3_1.Document = {
    openapi: "3.1.0",
    info: options.info ?? { title: DEFAULT_API_TITLE, version: DEFAULT_API_VERSION },
    ...(options.servers && options.servers.length > 0 ? { servers: [...options.servers] } : {}),
    ...(options.security && options.security.length > 0 ? { security: [...options.security] } : {}),
    paths: sortPaths(paths),
    ...(sortedComponents ? { components: sortedComponents } : {}),
  };

  return { document, tsProgram: analyzer?.program };
}
