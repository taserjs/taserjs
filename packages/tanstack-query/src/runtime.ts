import { safe, type ClientRequestOptions } from "@taserjs/client";
import { buildQueryEntries, decodeClientSegment, isDynamicSegment } from "@taserjs/client/internal";

// Structural shapes so `@tanstack/query-core` is never imported at runtime.
export type TaserQueryOptions<TData> = {
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TData>;
};

export type TaserMutationOptions<TData, TVariables> = {
  mutationKey: readonly unknown[];
  mutationFn: (variables: TVariables, context?: MutationFunctionContext) => Promise<TData>;
};

export type QueryFunctionContext = {
  signal?: AbortSignal;
  [key: string]: unknown;
};

export type MutationFunctionContext = {
  [key: string]: unknown;
};

export type ClientInput = {
  param?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
};

/** TanStack rejects `undefined` query data, so empty successes normalize to `null`. */
export type QueryValue<TData> =
  | Exclude<TData, undefined>
  | (undefined extends TData ? null : never);

const SPLAT_SEGMENT = "*";
const SPLAT_PARAM = "_splat";

const byKey = ([a]: readonly [string, unknown], [b]: readonly [string, unknown]) =>
  a < b ? -1 : a > b ? 1 : 0;

const paramName = (segment: string) =>
  segment === SPLAT_SEGMENT || segment === SPLAT_PARAM ? SPLAT_PARAM : segment.slice(1);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function normalizeBody(value: unknown): unknown {
  if (Array.isArray(value)) {
    return Array.from(value, (item) => (item === undefined ? null : normalizeBody(item)));
  }
  if (value instanceof Date || !isPlainRecord(value)) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(byKey)
      .map(([key, item]) => [key, normalizeBody(item)]),
  );
}

function resolvePath(
  segments: readonly string[],
  param: Record<string, unknown> | undefined,
): { pathKey: unknown[]; bound: Set<string> } {
  const pathKey: unknown[] = [];
  const bound = new Set<string>();

  for (const segment of segments.flatMap((s) => s.split("/")).filter(Boolean)) {
    if (!isDynamicSegment(segment)) {
      pathKey.push(decodeClientSegment(segment));
      continue;
    }

    const name = paramName(segment);
    const raw = param?.[name] ?? (name === SPLAT_PARAM ? param?.[SPLAT_SEGMENT] : undefined);

    if (raw === undefined || raw === null) {
      pathKey.push([name]);
      continue;
    }

    pathKey.push([name, String(raw)]);
    bound.add(name);
    if (name === SPLAT_PARAM) bound.add(SPLAT_SEGMENT);
  }

  return { pathKey, bound };
}

export function buildBranchKey(segments: readonly string[]): readonly unknown[] {
  return resolvePath(segments, undefined).pathKey;
}

export function buildQueryKey(
  segments: readonly string[],
  input: ClientInput = {},
  methodKey?: string,
): readonly unknown[] {
  const { pathKey, bound } = resolvePath(segments, input.param);
  const key: unknown[] = [...pathKey];

  if (methodKey) key.push(methodKey);

  if (input.param) {
    const extras = Object.entries(input.param)
      .filter(([name, value]) => !bound.has(name) && value !== undefined && value !== null)
      .sort(byKey);
    for (const [name, value] of extras) key.push([name, String(value)]);
  }

  const query = buildQueryEntries(input.query).sort(byKey);
  if (query.length > 0) key.push({ query: Object.fromEntries(query) });

  if ("body" in input && input.body !== undefined) {
    key.push({ body: normalizeBody(input.body) });
  }

  return key;
}

export class TaserQueryError<TBody = unknown> extends Error {
  readonly response: Response;
  readonly status: number;
  readonly body: TBody | undefined;

  constructor(response: Response, body: TBody | undefined) {
    super(`Request failed with status ${response.status}`);
    this.name = "TaserQueryError";
    this.response = response;
    this.status = response.status;
    this.body = body;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

const withSignal = (base: ClientRequestOptions | undefined, signal: AbortSignal | undefined) =>
  signal ? { ...base, init: { ...base?.init, signal } } : base;

async function unwrap(response: Response): Promise<unknown> {
  const result = await safe(Promise.resolve(response));
  if (!result.isSuccess) throw new TaserQueryError(response, result.error);
  return result.data;
}

export function createQueryFn<TData>(
  request: (input: unknown, options?: ClientRequestOptions) => Promise<unknown>,
  input: unknown,
  baseOptions?: ClientRequestOptions,
): (context: QueryFunctionContext) => Promise<QueryValue<TData>> {
  return async ({ signal }) => {
    const response = (await request(input, withSignal(baseOptions, signal))) as Response;
    const data = await unwrap(response);
    return (data === undefined ? null : data) as QueryValue<TData>;
  };
}

export function createMutationFn<TData, TVariables>(
  request: (input: unknown, options?: ClientRequestOptions) => Promise<unknown>,
  baseOptions?: ClientRequestOptions,
  mapInput?: (variables: TVariables) => unknown,
): (variables: TVariables, context?: MutationFunctionContext) => Promise<TData> {
  return async (variables) => {
    const input = mapInput ? mapInput(variables) : variables;
    const response = (await request(input, baseOptions)) as Response;
    return (await unwrap(response)) as TData;
  };
}
