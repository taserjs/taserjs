import { createClient } from "@taserjs/client";
import type {
  Client,
  ClientRequestOptions,
  ClientResponse,
  ClientResponseFormat,
  CreateClientOptions,
  InferRequestType,
  SafeData,
} from "@taserjs/client";

import {
  buildBranchKey,
  buildQueryKey,
  createMutationFn,
  createQueryFn,
  type ClientInput,
  type TaserMutationOptions,
  type TaserQueryOptions,
} from "./runtime.js";

export type QueryMethodKey = "$get" | "$query";

export type MutationMethodKey = "$post" | "$put" | "$patch" | "$delete";

type AnyMethod = (...args: any[]) => Promise<ClientResponse<any, ClientResponseFormat>>;

/** The `{ param, query, body, headers }` object a client method accepts. */
export type AdapterInput<F> = F extends (...args: any[]) => Promise<ClientResponse<any, any>>
  ? InferRequestType<F>
  : never;

/** The decoded payload type `queryFn` / `mutationFn` resolves to via `safe()`. */
export type AdapterOutput<F> = F extends (...args: any[]) => Promise<ClientResponse<any, any>>
  ? SafeData<ReturnType<F>>
  : never;

type InputIsOptional<F> = undefined extends AdapterInput<F> ? true : false;

/** The input argument is omitted when the route requires nothing. */
export type QueryArgs<F> =
  InputIsOptional<F> extends true
    ? [input?: AdapterInput<F>, options?: QueryCallOptions]
    : [input: AdapterInput<F>, options?: QueryCallOptions];

export type QueryCallOptions = {
  request?: ClientRequestOptions;
  /** Extra key segments, e.g. a tenant id. */
  scope?: readonly unknown[];
};

export type MutationArgs<TVariables> = [options?: MutationCallOptions<TVariables>];

export type MutationCallOptions<TVariables = ClientInput> = {
  request?: ClientRequestOptions;
  mutationKey?: readonly unknown[];
  /** Map caller variables onto the client's `{ body, param, … }` input. */
  mapInput?: (variables: TVariables) => ClientInput;
};

export type QueryLeaf<F> = {
  queryKey: (...args: QueryArgs<F>) => readonly unknown[];
  queryOptions: (...args: QueryArgs<F>) => TaserQueryOptions<AdapterOutput<F>>;
};

export type MutationLeaf<F> = {
  /** `TVariables` is inferred from `mapInput`, so callers can use their own shape. */
  mutationOptions: <TVariables = AdapterInput<F>>(
    ...args: MutationArgs<TVariables>
  ) => TaserMutationOptions<AdapterOutput<F>, TVariables>;
  /** The default key `mutationOptions()` uses; handy for `useIsMutating({ mutationKey })`. */
  mutationKey: (options?: Pick<MutationCallOptions, "mutationKey">) => readonly unknown[];
};

/**
 * Options for `key()`, mirroring the subset oRPC supports. Both properties are accepted for
 * signature parity and intentionally ignored so queries and mutations under a path share one
 * prefix.
 */
export type KeyOptions<TInput = unknown> = {
  input?: TInput;
  type?: "query" | "mutation";
};

/**
 * A partial-match key: `$.admin.key()` matches every cached query under `/admin`,
 * since `["admin"]` prefixes `["admin", "reports"]`.
 */
export type KeyLeaf<TInput = unknown> = {
  key: (options?: KeyOptions<TInput>) => readonly unknown[];
};

/** The client method (still callable) plus its query helpers. */
export type TanStackQueryLeaf<F> = F & QueryLeaf<F> & KeyLeaf;

/** The client method (still callable) plus `mutationOptions`. */
export type TanStackMutationLeaf<F> = F & MutationLeaf<F> & KeyLeaf;

type ClientVerb = QueryMethodKey | MutationMethodKey | "$options";

type Decorate<F, K extends string> = K extends QueryMethodKey
  ? TanStackQueryLeaf<F>
  : K extends MutationMethodKey
    ? TanStackMutationLeaf<F>
    : F;

/** A branch node: still traversable, and able to produce a partial key. */
export type TanStackQueryBranch<TClient> = TanStackQueryUtils<TClient> & KeyLeaf;

/** Maps a typed client onto itself, adding helpers to each `$verb` leaf. */
export type TanStackQueryUtils<TClient> = [TClient] extends [(...args: any[]) => any]
  ? KeyLeaf<TClient>
  : {
      [K in keyof TClient]: K extends string
        ? TClient[K] extends AnyMethod
          ? Decorate<TClient[K], K>
          : K extends ClientVerb
            ? TClient[K]
            : TanStackQueryBranch<TClient[K]>
        : TClient[K];
    } & KeyLeaf;

export interface QueryUtilsOptions {
  /** Segments prepended to every key, e.g. `["taser"]` in a shared `QueryClient`. */
  keyPrefix?: readonly unknown[];
}

/** Build the client from scratch; inference flows from `AppManifest`. */
export type ClientFactoryOptions = QueryUtilsOptions & CreateClientOptions;

/** Decorate a client you already created and configured. */
export type ExistingClientOptions<TClient> = QueryUtilsOptions & {
  client: TClient;
};

const QUERY_METHODS: ReadonlySet<string> = new Set<QueryMethodKey>(["$get", "$query"]);
const MUTATION_METHODS: ReadonlySet<string> = new Set<MutationMethodKey>([
  "$post",
  "$put",
  "$patch",
  "$delete",
]);
const METHOD_PATTERN = /^\$\w+$/;

function decorateLeaf(
  callable: (...args: never[]) => Promise<unknown>,
  path: readonly string[],
  methodKey: string,
  keyPrefix: readonly unknown[],
) {
  const segments = path.slice(0, -1);

  const queryKey = (...args: unknown[]): readonly unknown[] => {
    const [input, callOptions] = args as [ClientInput | undefined, QueryCallOptions | undefined];
    return [
      ...keyPrefix,
      ...buildQueryKey(segments, input, methodKey),
      ...(callOptions?.scope ?? []),
    ];
  };

  const queryOptions = (...args: unknown[]) => {
    const [input, callOptions] = args as [ClientInput | undefined, QueryCallOptions | undefined];
    return {
      queryKey: queryKey(...args),
      queryFn: createQueryFn(
        (vars, options) => callable(vars as never, options as never),
        input,
        callOptions?.request,
      ),
    };
  };

  const mutationKey = (...args: unknown[]) => {
    const [callOptions] = args as [MutationCallOptions<unknown> | undefined];
    return callOptions?.mutationKey ?? [...keyPrefix, ...buildBranchKey(segments), methodKey];
  };

  const mutationOptions = (...args: unknown[]) => {
    const [callOptions] = args as [MutationCallOptions<unknown> | undefined];
    return {
      mutationKey: mutationKey(callOptions),
      mutationFn: createMutationFn(
        (vars, options) => callable(vars as never, options as never),
        callOptions?.request,
        callOptions?.mapInput,
      ),
    };
  };

  const branchKey = createBranchKey(keyPrefix, segments);

  return new Proxy(callable as never, {
    get(target, prop, receiver) {
      if (prop === "queryKey") return queryKey;
      if (prop === "queryOptions") return QUERY_METHODS.has(methodKey) ? queryOptions : undefined;
      if (prop === "mutationKey") {
        return MUTATION_METHODS.has(methodKey) ? mutationKey : undefined;
      }
      if (prop === "mutationOptions") {
        return MUTATION_METHODS.has(methodKey) ? mutationOptions : undefined;
      }
      if (prop === "key") return branchKey;
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * A partial-match key: the path itself, in the same positional shape `buildQueryKey` produces, so
 * `$.users._id.$get.key()` yields `["users", ["id"]]` — a prefix of `["users", ["id", value], …]`.
 */
function createBranchKey(keyPrefix: readonly unknown[], path: readonly string[]) {
  return (_options?: KeyOptions): readonly unknown[] => [...keyPrefix, ...buildBranchKey(path)];
}

/**
 * Adds TanStack Query helpers to a client. Pass client options to build one,
 * or `client` to decorate an existing one — the two are mutually exclusive.
 */
export function createQueryUtils<TClient>(
  options: ExistingClientOptions<TClient>,
): TanStackQueryUtils<TClient>;
export function createQueryUtils<TApp = never>(
  options?: ClientFactoryOptions,
): TanStackQueryUtils<Client<TApp>>;
export function createQueryUtils(
  options: ClientFactoryOptions | ExistingClientOptions<unknown> = {},
) {
  const { keyPrefix = [], ...rest } = options;
  const client = "client" in options ? options.client : createClient(rest as CreateClientOptions);

  const leafCache = new WeakMap<object, unknown>();
  const branchCache = new Map<string, unknown>();
  const branchPath = (path: readonly string[]) => path.join("/");

  function wrap(path: readonly string[], value: unknown): unknown {
    if (typeof value === "function") {
      const methodKey = path[path.length - 1] ?? "";
      if (METHOD_PATTERN.test(methodKey)) {
        const cachedLeaf = leafCache.get(value as object);
        if (cachedLeaf) return cachedLeaf;
        const leaf = decorateLeaf(value as never, path, methodKey, keyPrefix);
        leafCache.set(value as object, leaf);
        return leaf;
      }
      // Intermediate client nodes are callable too; keep walking their properties.
      return wrapBranch(path, value as unknown as Record<string | symbol, unknown>);
    }

    if (!value || typeof value !== "object") return value;

    return wrapBranch(path, value as Record<string | symbol, unknown>);
  }

  function wrapBranch(path: readonly string[], target: Record<string | symbol, unknown>): unknown {
    const cacheKey = branchPath(path);
    if (branchCache.has(cacheKey)) return branchCache.get(cacheKey);

    const branch = new Proxy(target, {
      get(node, prop, receiver) {
        if (prop === "key") return createBranchKey(keyPrefix, path);
        if (typeof prop !== "string") return Reflect.get(node, prop, receiver);
        const child = Reflect.get(node, prop, receiver);
        if (child === undefined) return child;
        return wrap([...path, prop], child);
      },
    });

    branchCache.set(cacheKey, branch);
    return branch;
  }

  return wrap([], client) as never;
}
