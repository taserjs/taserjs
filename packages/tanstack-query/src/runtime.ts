import type { ClientRequestOptions } from "@taserjs/client";

/**
 * Runtime half of the adapter. Imports nothing from `@tanstack/query-core`;
 * the returned objects are structurally compatible `queryKey` / `queryFn`
 * shapes, so `queryKey`-only consumers never load the peer.
 */

/** Structurally assignable to TanStack's `UseQueryOptions`. */
export type TaserQueryOptions<TData> = {
  queryKey: readonly unknown[];
  queryFn: (context: QueryFunctionContext) => Promise<TData>;
};

/** Structurally assignable to TanStack's `UseMutationOptions`. */
export type TaserMutationOptions<TData, TVariables> = {
  mutationKey: readonly unknown[];
  mutationFn: (variables: TVariables, context: MutationFunctionContext) => Promise<TData>;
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

export type ClientInput =
  | {
      param?: Record<string, unknown>;
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: unknown;
    }
  | undefined;

const PARAM_PREFIXES = ["_", ":"] as const;

function isParamSegment(segment: string): boolean {
  return segment === "*" || PARAM_PREFIXES.some((prefix) => segment.startsWith(prefix));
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

function stableSortEntries(value: Record<string, unknown>): [string, unknown][] {
  return Object.entries(value)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => [key, compact(item)] as [string, unknown])
    .filter(([, item]) => item !== undefined);
}

/**
 * Builds a deterministic key: path segments, then bound params in sorted order,
 * then `{ query }` / `{ body }`.
 */
export function buildQueryKey(
  segments: readonly string[],
  input: ClientInput = undefined,
): readonly unknown[] {
  const pathSegments = segments.filter((segment) => !isParamSegment(segment));
  const key: unknown[] = [...pathSegments];

  if (input?.param) {
    for (const [name, value] of stableSortEntries(input.param)) {
      key.push([name, value]);
    }
  }

  const query = input?.query ? compact(input.query) : undefined;
  if (query !== undefined) key.push({ query });

  const body = input?.body ? compact(input.body) : undefined;
  if (body !== undefined) key.push({ body });

  return key;
}

/** Rejects non-2xx: the client resolves every status and never throws. */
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

async function parseErrorBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("json")) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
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
  if (!response.ok) {
    throw new TaserQueryError(response, await parseErrorBody(response));
  }
  return response.json();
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

/** Wraps a client method into a `mutationFn` that rejects on non-2xx. */
export function createMutationFn<TData, TVariables>(
  request: (input: unknown, options?: ClientRequestOptions) => Promise<unknown>,
  baseOptions?: ClientRequestOptions,
  mapInput?: (variables: TVariables) => unknown,
): (variables: TVariables, context: MutationFunctionContext) => Promise<TData> {
  return async (variables) => {
    const input = mapInput ? mapInput(variables) : variables;
    const response = (await request(input, baseOptions)) as Response;
    return (await unwrap(response)) as TData;
  };
}
