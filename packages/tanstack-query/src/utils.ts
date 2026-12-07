import type { ClientRequestOptions, ClientResponse, InferRequestType } from "@taserjs/client";

import {
  buildQueryKey,
  createMutationFn,
  createQueryFn,
  type TaserMutationOptions,
  type TaserQueryOptions,
} from "./runtime.js";

/** Client proxy methods that map to a TanStack query. */
export type QueryMethodKey = "$get" | "$query";

/** Client proxy methods that map to a TanStack mutation. */
export type MutationMethodKey = "$post" | "$put" | "$patch" | "$delete";

/** Client proxy methods that are neither query nor mutation: callable, but given no helpers. */
export type PassthroughMethodKey = "$options";

type AnyMethod = (...args: any[]) => Promise<ClientResponse<any>>;

/** The input object a client method accepts (`{ param, query, body, headers }`). */
export type AdapterInput<F> = F extends (...args: any[]) => Promise<ClientResponse<any>>
  ? InferRequestType<F>
  : never;

/** The inferred JSON payload of a client method. */
export type AdapterOutput<F> = F extends (...args: any[]) => Promise<ClientResponse<infer O>>
  ? O
  : never;

type InputIsOptional<F> = undefined extends AdapterInput<F> ? true : false;

/** Arguments for `queryOptions` / `queryKey`; the input is omitted when nothing is required. */
export type QueryArgs<F> =
  InputIsOptional<F> extends true
    ? [input?: AdapterInput<F>, options?: QueryCallOptions]
    : [input: AdapterInput<F>, options?: QueryCallOptions];

export type QueryCallOptions = {
  /** Per-call client overrides (`{ headers, fetch, init }`), forwarded verbatim. */
  request?: ClientRequestOptions;
  /** Extra key segments appended for scoping, e.g. a tenant id. */
  scope?: readonly unknown[];
};

/** Arguments for `mutationOptions`. */
export type MutationArgs<TVariables> = [options?: MutationCallOptions<TVariables>];

export type MutationCallOptions<TVariables> = {
  /** Per-call client overrides (`{ headers, fetch, init }`), forwarded verbatim. */
  request?: ClientRequestOptions;
  /** Override the derived mutation key. */
  mutationKey?: readonly unknown[];
  /** Map the caller's variables onto the client's input object. */
  mapInput?: (variables: TVariables) => AdapterInput<never>;
};

/** Helpers attached to a query-capable leaf (`$get`, `$query`). */
export type QueryLeaf<F> = {
  /** Deterministic cache key, stable across renders and safe for hydration. */
  queryKey: (...args: QueryArgs<F>) => readonly unknown[];
  /** Options for `useQuery`, `prefetchQuery`, `ensureQueryData`, and friends. */
  queryOptions: (...args: QueryArgs<F>) => TaserQueryOptions<AdapterOutput<F>>;
};

/** Helpers attached to a mutation-capable leaf (`$post`, `$put`, `$patch`, `$delete`). */
export type MutationLeaf<F, TVariables> = {
  mutationOptions: (
    ...args: MutationArgs<TVariables>
  ) => TaserMutationOptions<AdapterOutput<F>, TVariables>;
};

/**
 * A decorated leaf: the original client method (still callable, same signature)
 * plus its TanStack helpers. Default mutation variables are the method's own input.
 */
export type TanStackQueryLeaf<F> = F & QueryLeaf<F>;

/** A mutation-capable leaf: the client method plus `mutationOptions`. */
export type TanStackMutationLeaf<F, TVariables = AdapterInput<F>> = F & MutationLeaf<F, TVariables>;

type Decorate<F, K extends string> = K extends QueryMethodKey
  ? TanStackQueryLeaf<F>
  : K extends MutationMethodKey
    ? TanStackMutationLeaf<F>
    : F;

/**
 * Maps a typed client onto itself, adding helpers to every `$verb` leaf while
 * preserving path segments, `_id` dynamic properties, and call signatures.
 */
export type TanStackQueryUtils<TClient> = TClient extends (...args: any[]) => any
  ? TClient
  : {
      [K in keyof TClient]: K extends string
        ? TClient[K] extends AnyMethod
          ? Decorate<TClient[K], K>
          : TanStackQueryUtils<TClient[K]>
        : TClient[K];
    };

export interface CreateTanStackQueryUtilsOptions {
  /**
   * Segments prepended to every key. Defaults to `[]`.
   * Set e.g. `["taser"]` to namespace keys inside a shared `QueryClient`.
   */
  keyPrefix?: readonly unknown[];
}

const QUERY_METHODS = new Set<string>(["$get", "$query"] satisfies QueryMethodKey[]);
const MUTATION_METHODS = new Set<string>([
  "$post",
  "$put",
  "$patch",
  "$delete",
] satisfies MutationMethodKey[]);
const METHOD_PATTERN = /^\$\w+$/;

interface QueryInput {
  request?: ClientRequestOptions;
  scope?: readonly unknown[];
  param?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

function decorateLeaf(
  callable: (...args: never[]) => Promise<unknown>,
  path: readonly string[],
  methodKey: string,
  keyPrefix: readonly unknown[],
) {
  const segments = path.slice(0, -1);

  const queryKey = (...args: unknown[]): readonly unknown[] => {
    const [input, callOptions] = args as [QueryInput | undefined, QueryCallOptions | undefined];
    return [...keyPrefix, ...buildQueryKey(segments, input), ...(callOptions?.scope ?? [])];
  };

  const queryOptions = (...args: unknown[]) => {
    const [input, callOptions] = args as [QueryInput | undefined, QueryCallOptions | undefined];
    return {
      queryKey: queryKey(...args),
      queryFn: createQueryFn(
        (vars, options) => callable(vars as never, options as never),
        input,
        callOptions?.request,
      ),
    };
  };

  const mutationOptions = (...args: unknown[]) => {
    const [callOptions] = args as [MutationCallOptions<unknown> | undefined];
    return {
      mutationKey: callOptions?.mutationKey ?? [...keyPrefix, ...path],
      mutationFn: createMutationFn(
        (vars, options) => callable(vars as never, options as never),
        callOptions?.request,
        callOptions?.mapInput,
      ),
    };
  };

  return new Proxy(callable as never, {
    get(target, prop, receiver) {
      if (prop === "queryKey") return queryKey;
      if (prop === "queryOptions") return QUERY_METHODS.has(methodKey) ? queryOptions : undefined;
      if (prop === "mutationOptions") {
        return MUTATION_METHODS.has(methodKey) ? mutationOptions : undefined;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * Extends an existing typed client with TanStack helpers.
 *
 * The client instance is reused rather than rebuilt, so `baseUrl`, `headers`,
 * `fetch`, and interceptors all behave exactly as they do today.
 */
export function createTanStackQueryUtils<TClient>(
  client: TClient,
  options: CreateTanStackQueryUtilsOptions = {},
): TanStackQueryUtils<TClient> {
  const keyPrefix = options.keyPrefix ?? [];

  function wrap(path: readonly string[], value: unknown): unknown {
    if (typeof value === "function") {
      const methodKey = path[path.length - 1] ?? "";
      if (METHOD_PATTERN.test(methodKey)) {
        return decorateLeaf(value as never, path, methodKey, keyPrefix);
      }
      // Intermediate client nodes are callable too; keep walking their properties.
      return wrapBranch(path, value as unknown as Record<string | symbol, unknown>);
    }

    if (!value || typeof value !== "object") return value;

    return wrapBranch(path, value as Record<string | symbol, unknown>);
  }

  function wrapBranch(path: readonly string[], target: Record<string | symbol, unknown>): unknown {
    return new Proxy(target, {
      get(node, prop, receiver) {
        if (typeof prop !== "string") return Reflect.get(node, prop, receiver);
        const child = Reflect.get(node, prop, receiver);
        if (child === undefined) return child;
        return wrap([...path, prop], child);
      },
    });
  }

  return wrap([], client) as TanStackQueryUtils<TClient>;
}
