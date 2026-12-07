import type { ClientResponse, ClientResponseFormat, SuccessStatusCode } from "./types.js";

/**
 * Value-based error handling, in the spirit of oRPC's `safe()`:
 *
 * ```ts
 * const result = await safe(api.users._id.$get({ param: { id } }));
 * if (result.isSuccess) return result.data.email;
 * return result.error; // parsed body, or undefined when not JSON
 * ```
 *
 * No `isDefined` discriminant (oRPC has one because it separates declared error
 * types from transport errors); Taser describes errors as status codes on
 * `.returns()`, so `status` carries that distinction.
 */

/** A handler answered 2xx; `data` is decoded per the route's format. */
export type SafeSuccess<TData> = {
  readonly isSuccess: true;
  readonly data: TData;
  readonly error: undefined;
  readonly status: SuccessStatusCode;
  readonly response: Response;
};

/** A handler answered non-2xx; `error` is the parsed JSON body, if any. */
export type SafeFailure<TError = unknown> = {
  readonly isSuccess: false;
  readonly data: undefined;
  readonly error: TError;
  readonly status: number;
  readonly response: Response;
};

export type SafeResult<TData, TError = unknown> = SafeSuccess<TData> | SafeFailure<TError>;

/** The client method's resolved response type; accepts a promise or an already-resolved value. */
type ResponseOf<T> = T extends Promise<infer R> ? R : T;

/** Payload type a client method resolves to. Reads the phantom `_data` carrier. */
export type SafeData<T> =
  ResponseOf<T> extends { readonly _data?: infer Data }
    ? [Data] extends [never]
      ? unknown
      : Data
    : unknown;

/** The wire format of a client method, defaulting to `"json"`. */
export type SafeFormat<T> = ResponseOf<T> extends ClientResponse<any, infer F> ? F : "json";

/** Error body union declared by `.returns()` non-success statuses. */
export type InferErrorBody<TRoute> = TRoute extends {
  readonly $Infer?: { readonly Returns?: infer TReturns };
}
  ? ExtractErrorSchemaOutputs<TReturns>
  : TRoute extends { readonly returns?: infer TReturns }
    ? ExtractErrorSchemaOutputs<TReturns>
    : never;

type ExtractErrorSchemaOutputs<TReturns> =
  TReturns extends Record<number, unknown>
    ? {
        [K in keyof TReturns]: K extends SuccessStatusCode
          ? never
          : TReturns[K] extends { readonly "~standard": { readonly types?: infer Types } }
            ? NonNullable<Types> extends { readonly output: infer O }
              ? O
              : unknown
            : unknown;
      }[keyof TReturns]
    : never;

async function readErrorBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("json")) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/** Decodes by format, so a `blob()` route yields a `Blob` rather than failing on `json()`. */
async function decodeSuccess(response: Response, format: ClientResponseFormat): Promise<unknown> {
  switch (format) {
    case "text":
    case "html":
      return response.text();
    case "binary":
      return response.blob();
    case "stream":
      return response.body;
    case "redirect":
      return undefined;
    default:
      return response.json();
  }
}

/**
 * `_format` does not survive serialisation, so `Content-Type` is the primary
 * signal; the stamp is used when present (an in-process response).
 */
function readFormat(response: Response): ClientResponseFormat {
  const stamped = (response as { _format?: ClientResponseFormat })._format;
  if (stamped) return stamped;

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("text/event-stream")) return "stream";
  if (contentType.startsWith("text/html")) return "html";
  if (contentType.startsWith("text/")) return "text";
  if (contentType.startsWith("application/json") || contentType.includes("+json")) return "json";
  if (
    contentType.startsWith("application/octet-stream") ||
    contentType.startsWith("image/") ||
    contentType.startsWith("audio/") ||
    contentType.startsWith("video/") ||
    contentType.startsWith("font/") ||
    contentType.startsWith("application/pdf") ||
    contentType.startsWith("application/zip")
  ) {
    return "binary";
  }

  // Unknown or empty (204) bodies read as JSON, preserving the previous default.
  return "json";
}

/**
 * Splits a client call into success/failure. Transport errors (offline, abort)
 * still reject, so `try/catch` remains correct for those.
 */
export async function safe<TRequest extends Promise<any>>(
  request: TRequest,
): Promise<SafeResult<SafeData<TRequest>, unknown>>;
export async function safe(request: Promise<Response>): Promise<SafeResult<unknown, unknown>>;
export async function safe(request: Promise<Response>): Promise<SafeResult<unknown, unknown>> {
  const response = await request;

  if (response.ok) {
    return {
      isSuccess: true,
      data: await decodeSuccess(response, readFormat(response)),
      error: undefined,
      status: response.status as SuccessStatusCode,
      response,
    };
  }

  return {
    isSuccess: false,
    data: undefined,
    error: await readErrorBody(response),
    status: response.status,
    response,
  };
}
