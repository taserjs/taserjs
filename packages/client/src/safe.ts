import { isResponseFormat, RESPONSE_FORMAT_HEADER } from "./constants.js";
import type { ClientResponseFormat, SuccessStatusCode } from "./types.js";

/**
 * `isDefined` is deliberately absent: Taser declares errors as status codes on
 * `.returns()`, so `status` is the discriminant.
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

/** The client method's resolved response type. */
type ResponseOf<T> = T extends Promise<infer R> ? R : T;

/**
 * What `decodeSuccess` actually produces for a format. Binary routes always resolve a `Blob`
 * (even a `buffer()` route whose payload is an `ArrayBuffer`).
 */
type DecodedData<TData, TFormat> = TFormat extends "binary"
  ? Blob
  : TFormat extends "text" | "html"
    ? string
    : TFormat extends "stream"
      ? ReadableStream<Uint8Array> | null
      : TFormat extends "redirect"
        ? undefined
        : DecodedJsonData<TData>;

/**
 * An empty success (`noContent()`, a `204`, or a bodyless response) resolves `undefined`, so a
 * `null` payload — the only way the helpers spell "no body" — also admits `undefined`.
 * Non-empty JSON payloads keep their inferred type.
 */
type DecodedJsonData<TData> = [null] extends [TData] ? TData | undefined : TData;

/** Reads the phantom `_data` / `_format` carriers and maps them to the decoded shape. */
export type SafeData<T> =
  ResponseOf<T> extends { readonly _data?: infer Data; readonly _format?: infer Format }
    ? [Data] extends [never]
      ? unknown
      : DecodedData<Data, Format>
    : unknown;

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
      // Never await the body: a `pipe()` route streams lazily to the caller.
      return response.body;
    case "redirect":
      return undefined;
    default: {
      // 204 has no body to parse.
      if (response.status === 204) return undefined;

      // Only a parse failure yields `undefined`; a failed body read rejects so callers see it.
      const text = await response.text();
      if (text === "") return undefined;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return undefined;
      }
    }
  }
}

/**
 * `_format` is lost over the wire, so the transport header the reply helpers stamp is the primary
 * signal; `Content-Type` is the fallback for responses built without them.
 */
function readFormat(response: Response): ClientResponseFormat {
  const transported = response.headers.get(RESPONSE_FORMAT_HEADER);
  if (isResponseFormat(transported)) return transported;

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

  return "json";
}

/**
 * Splits a client call into success/failure. Transport errors (offline, abort)
 * still reject, so `try/catch` remains correct for those.
 */
export async function safe<TRequest extends Promise<any>>(
  request: TRequest,
): Promise<SafeResult<SafeData<TRequest>, unknown>>;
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
