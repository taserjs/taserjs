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
import { isClientMethod } from "@taserjs/client/internal";

import {
  buildBranchKey,
  buildQueryKey,
  createMutationFn,
  createQueryFn,
  type ClientInput,
  type QueryValue,
  type TaserMutationOptions,
  type TaserQueryOptions,
} from "./runtime.js";

const QUERY_VERBS = ["$get", "$query"] as const;
const MUTATION_VERBS = ["$post", "$put", "$patch", "$delete"] as const;

export type QueryMethodKey = (typeof QUERY_VERBS)[number];
export type MutationMethodKey = (typeof MUTATION_VERBS)[number];

const QUERY_METHODS: ReadonlySet<string> = new Set(QUERY_VERBS);
const MUTATION_METHODS: ReadonlySet<string> = new Set(MUTATION_VERBS);

type AnyMethod = (...args: any[]) => Promise<ClientResponse<any, ClientResponseFormat>>;

export type AdapterInput<F> = F extends (...args: any[]) => Promise<ClientResponse<any, any>>
  ? InferRequestType<F>
  : never;

export type AdapterOutput<F> = F extends (...args: any[]) => Promise<ClientResponse<any, any>>
  ? SafeData<ReturnType<F>>
  : never;

export type AdapterQueryOutput<F> = QueryValue<AdapterOutput<F>>;

type InputIsOptional<F> = undefined extends AdapterInput<F> ? true : false;

export type QueryArgs<F> =
  InputIsOptional<F> extends true
    ? [input?: AdapterInput<F>, options?: QueryCallOptions]
    : [input: AdapterInput<F>, options?: QueryCallOptions];

export type QueryCallOptions = {
  request?: ClientRequestOptions;
  scope?: readonly unknown[];
};

export type MutationArgs<TVariables> = [options?: MutationCallOptions<TVariables>];

export type MutationCallOptions<TVariables = ClientInput> = {
  request?: ClientRequestOptions;
  mutationKey?: readonly unknown[];
  mapInput?: (variables: TVariables) => ClientInput;
};

export type QueryLeaf<F> = {
  queryKey: (...args: QueryArgs<F>) => readonly unknown[];
  queryOptions: (...args: QueryArgs<F>) => TaserQueryOptions<AdapterQueryOutput<F>>;
};

export type MutationLeaf<F> = {
  mutationOptions: <TVariables = AdapterInput<F>>(
    ...args: MutationArgs<TVariables>
  ) => TaserMutationOptions<AdapterOutput<F>, TVariables>;
  mutationKey: (options?: Pick<MutationCallOptions, "mutationKey">) => readonly unknown[];
};

export type KeyLeaf = {
  key: () => readonly unknown[];
};

export type TanStackQueryLeaf<F> = F & QueryLeaf<F> & KeyLeaf;
export type TanStackMutationLeaf<F> = F & MutationLeaf<F> & KeyLeaf;

type ClientVerb = QueryMethodKey | MutationMethodKey | "$options";

type Decorate<F, K extends string> = K extends QueryMethodKey
  ? TanStackQueryLeaf<F>
  : K extends MutationMethodKey
    ? TanStackMutationLeaf<F>
    : F;

export type TanStackQueryBranch<TClient> = TanStackQueryUtils<TClient> & KeyLeaf;

export type TanStackQueryUtils<TClient> = [TClient] extends [(...args: any[]) => any]
  ? KeyLeaf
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
  keyPrefix?: readonly unknown[];
}

export type ClientFactoryOptions = QueryUtilsOptions & CreateClientOptions;

export type ExistingClientOptions<TClient> = QueryUtilsOptions & {
  client: TClient;
};

function buildLeafHelpers(
  callable: (...args: never[]) => Promise<unknown>,
  segments: readonly string[],
  methodKey: string,
  keyPrefix: readonly unknown[],
): Record<PropertyKey, unknown> {
  const key = () => [...keyPrefix, ...buildBranchKey(segments)];
  const call = (vars: unknown, options?: ClientRequestOptions) =>
    callable(vars as never, options as never);

  if (QUERY_METHODS.has(methodKey)) {
    const queryKey = (input?: ClientInput, options?: QueryCallOptions): readonly unknown[] => [
      ...keyPrefix,
      ...buildQueryKey(segments, input, methodKey),
      ...(options?.scope ?? []),
    ];
    const queryOptions = (input?: ClientInput, options?: QueryCallOptions) => ({
      queryKey: queryKey(input, options),
      queryFn: createQueryFn(call, input, options?.request),
    });
    return { key, queryKey, queryOptions };
  }

  if (MUTATION_METHODS.has(methodKey)) {
    const mutationKey = (options?: Pick<MutationCallOptions, "mutationKey">) =>
      options?.mutationKey ?? [...keyPrefix, ...buildBranchKey(segments), methodKey];
    const mutationOptions = (options?: MutationCallOptions<unknown>) => ({
      mutationKey: mutationKey(options),
      mutationFn: createMutationFn(call, options?.request, options?.mapInput),
    });
    return { key, mutationKey, mutationOptions };
  }

  return { key };
}

const LEAF_HELPERS = new Set<PropertyKey>([
  "key",
  "queryKey",
  "queryOptions",
  "mutationKey",
  "mutationOptions",
]);

function decorateLeaf(
  callable: (...args: never[]) => Promise<unknown>,
  path: readonly string[],
  methodKey: string,
  keyPrefix: readonly unknown[],
) {
  const helpers = buildLeafHelpers(callable, path.slice(0, -1), methodKey, keyPrefix);
  return new Proxy(callable as never, {
    get(target, prop, receiver) {
      return LEAF_HELPERS.has(prop) ? helpers[prop] : Reflect.get(target, prop, receiver);
    },
  });
}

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

  const leaves = new WeakMap<object, unknown>();
  const branches = new Map<string, unknown>();

  function wrap(path: readonly string[], value: unknown): unknown {
    if (typeof value === "function") {
      const method = path[path.length - 1] ?? "";
      if (isClientMethod(method)) {
        const cached = leaves.get(value);
        if (cached) return cached;
        const leaf = decorateLeaf(value as never, path, method, keyPrefix);
        leaves.set(value, leaf);
        return leaf;
      }
      return wrapBranch(path, value as unknown as Record<string | symbol, unknown>);
    }

    return value && typeof value === "object"
      ? wrapBranch(path, value as Record<string | symbol, unknown>)
      : value;
  }

  function wrapBranch(path: readonly string[], target: Record<string | symbol, unknown>): unknown {
    const id = path.join("/");
    const cached = branches.get(id);
    if (cached) return cached;

    const keyFn = () => [...keyPrefix, ...buildBranchKey(path)];
    const key = new Proxy(keyFn, {
      get(fn, prop, receiver) {
        if (typeof prop !== "string") return Reflect.get(fn, prop, receiver);
        const child = Reflect.get(target, "key");
        if (child == null || (typeof child !== "object" && typeof child !== "function")) {
          return Reflect.get(fn, prop, receiver);
        }
        return Reflect.get(wrap([...path, "key"], child) as object, prop);
      },
    });
    const branch = new Proxy(target, {
      get(node, prop, receiver) {
        if (prop === "key") return key;
        if (typeof prop !== "string") return Reflect.get(node, prop, receiver);
        const child = Reflect.get(node, prop, receiver);
        return child === undefined ? undefined : wrap([...path, prop], child);
      },
    });

    branches.set(id, branch);
    return branch;
  }

  return wrap([], client) as never;
}
