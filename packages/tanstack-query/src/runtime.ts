import { safe, type ClientRequestOptions } from "@taserjs/client";

// Nothing imports `@tanstack/query-core`: these shapes are structural, so the peer never loads.
/** Structurally assignable to TanStack's `UseQueryOptions`. */
export type TaserQueryOptions<TData> = {
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TData>;
};

/** Structurally assignable to TanStack's `UseMutationOptions`. */
export type TaserMutationOptions<TData, TVariables> = {
  mutationKey: readonly unknown[];
  // Optional so the type also satisfies query-core versions whose MutationFunction takes only
  // `variables`; two-argument callers keep working.
  mutationFn: (variables: TVariables, context?: MutationFunctionContext) => Promise<TData>;
};

/** The fields the adapter reads from TanStack's query context. */
export type QueryFunctionContext = {
  signal?: AbortSignal;
  [key: string]: unknown;
};

/** TanStack's mutation context; unlike the query one it carries no `signal`. */
export type MutationFunctionContext = {
  [key: string]: unknown;
};

/**
 * The facets of a client call input. `buildQueryKey` ignores `headers`
 * (they must not affect cache identity), but `mapInput` may set them.
 */
export type ClientInput = {
  param?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
  headers?: Record<string, string>;
};

const PARAM_PREFIXES = ["_", ":"] as const;
const SPLAT_SEGMENT = "*";
const SPLAT_PARAM = "_splat";

function isParamSegment(segment: string): boolean {
  return segment === SPLAT_SEGMENT || PARAM_PREFIXES.some((prefix) => segment.startsWith(prefix));
}

/** The `param` key a dynamic segment binds: `_id` and `:id` bind `id`; splats bind `_splat`. */
function paramNameOf(segment: string): string {
  return segment === SPLAT_SEGMENT || segment === SPLAT_PARAM ? SPLAT_PARAM : segment.slice(1);
}

/** Drops `undefined` and empty containers so `{ query: {} }` keys like `{}`. */
function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(compact).filter((item) => item !== undefined);
    return items.length > 0 ? items : undefined;
  }

  if (value instanceof Date) return value;

  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, compact(item)] as const)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }

  return value;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

/**
 * Normalizes a request body for the key without collapsing distinct bodies. Mirrors
 * `JSON.stringify`: object keys are sorted, `undefined` members are dropped, and array holes become
 * `null` — but empty objects and arrays survive, so `{}`, `[]`, `[[], 1]`, and `[1]` stay distinct.
 * Non-plain values (`FormData`, `Blob`, `URLSearchParams`) keep their identity.
 */
function normalizeBody(value: unknown): unknown {
  if (Array.isArray(value)) {
    // `Array.from` visits holes, matching `JSON.stringify`'s `null` for a missing element.
    return Array.from(value, (item) => (item === undefined ? null : normalizeBody(item)));
  }

  if (value instanceof Date) return value;

  if (!isPlainRecord(value)) return value;

  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => [key, normalizeBody(item)] as const);

  return Object.fromEntries(entries);
}

function stableSortEntries(value: Record<string, unknown>): [string, unknown][] {
  return Object.entries(value)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => [key, compact(item)] as [string, unknown])
    .filter(([, item]) => item !== undefined);
}

function decodeStaticSegment(segment: string): string {
  if (segment.startsWith("$")) {
    return `.${segment.slice(1).replaceAll("_", "-")}`;
  }
  return segment.replaceAll("_", "-");
}

/**
 * Renders the path in order, keeping a slot for every dynamic segment even when it is unbound, so
 * `/users/:id/posts` never keys like `/users/posts`. Mirrors `@taserjs/client`'s segment rules so
 * proxy aliases (`_id`, `:id`, `user_profiles`, `"/users/:id"`) share one cache key.
 */
function buildPathKey(
  segments: readonly string[],
  param: Record<string, unknown> | undefined,
): { pathKey: unknown[]; boundParams: Set<string> } {
  const pathKey: unknown[] = [];
  const boundParams = new Set<string>();
  const flattened = segments.flatMap((s) => s.split("/")).filter((s) => s.length > 0);

  for (const segment of flattened) {
    if (!isParamSegment(segment)) {
      pathKey.push(decodeStaticSegment(segment));
      continue;
    }

    const name = paramNameOf(segment);
    const value = param?.[name] ?? (name === SPLAT_PARAM ? param?.[SPLAT_SEGMENT] : undefined);

    if (value === undefined || value === null) {
      pathKey.push([name]);
      continue;
    }

    pathKey.push([name, value]);
    boundParams.add(name);
    if (name === SPLAT_PARAM) boundParams.add(SPLAT_SEGMENT);
  }

  return { pathKey, boundParams };
}

/**
 * A partial-match key for a branch: the path in the same positional shape `buildQueryKey`
 * produces, so a dynamic segment still occupies its slot. Unbound, it is a prefix of every full key
 * beneath the branch.
 */
export function buildBranchKey(segments: readonly string[]): readonly unknown[] {
  return buildPathKey(segments, undefined).pathKey;
}

/**
 * Deterministic: path segments (dynamic slots in place), the verb, params bound outside the path,
 * then `{ query }` / `{ body }`. The verb keeps `$get` and `$query` — the same path, different
 * endpoints — in separate cache entries.
 */
export function buildQueryKey(
  segments: readonly string[],
  input: ClientInput = {},
  methodKey?: string,
): readonly unknown[] {
  const { pathKey, boundParams } = buildPathKey(segments, input.param);
  const key: unknown[] = [...pathKey];

  if (methodKey) key.push(methodKey);

  if (input?.param) {
    const extraParams = Object.fromEntries(
      Object.entries(input.param).filter(([name]) => !boundParams.has(name)),
    );
    for (const [name, value] of stableSortEntries(extraParams)) {
      key.push([name, value]);
    }
  }

  const query = input?.query ? compact(input.query) : undefined;
  if (query !== undefined) key.push({ query });

  // Presence, not truthiness: `false`, `0`, `null`, and `""` are real bodies the server receives.
  if ("body" in input && input.body !== undefined) key.push({ body: normalizeBody(input.body) });

  return key;
}

/** Rejects non-2xx: the client resolves every HTTP status; transport failures reject natively. */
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

function mergeSignal(
  base: ClientRequestOptions | undefined,
  signal: AbortSignal | undefined,
): ClientRequestOptions | undefined {
  if (!signal) return base;
  return { ...base, init: { ...base?.init, signal } };
}

async function unwrap(response: Response): Promise<unknown> {
  const result = await safe(Promise.resolve(response));
  if (!result.isSuccess) {
    throw new TaserQueryError(response, result.error);
  }
  return result.data;
}

/** Wraps a client method into a `queryFn` that rejects on non-2xx. */
export function createQueryFn<TData>(
  request: (input: unknown, options?: ClientRequestOptions) => Promise<unknown>,
  input: unknown,
  baseOptions?: ClientRequestOptions,
): (context: QueryFunctionContext) => Promise<TData> {
  return async ({ signal }) => {
    const response = (await request(input, mergeSignal(baseOptions, signal))) as Response;
    return (await unwrap(response)) as TData;
  };
}

/**
 * Wraps a client method into a `mutationFn` that rejects on non-2xx. The context argument is
 * optional so the signature also satisfies query-core releases whose `MutationFunction` takes only
 * `variables`; TanStack always passes it where it exists.
 */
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
