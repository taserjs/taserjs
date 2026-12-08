import { withDefaultHeaders } from "./headers.js";
import { isPlainObjectOrArray } from "./object.js";

export type ResponseFormat = "json" | "text" | "html" | "binary" | "stream" | "redirect";

/** A `Response` carrying its payload and format at the type level. */
export interface TypedResponse<
  T = unknown,
  TStatus extends number = number,
  TFormat extends ResponseFormat = "json",
> extends Response {
  readonly _data?: T;
  readonly _status?: TStatus;
  readonly _format?: TFormat;
  json: TFormat extends "json" ? () => Promise<T> : never;
  text(): TFormat extends "text" | "html" ? Promise<T & string> : Promise<string>;
}

export type ExtractStatus<
  TDefault extends number,
  TInit extends ResponseInit | undefined,
> = TInit extends { status: infer S extends number } ? S : TDefault;

/**
 * `unknown extends T` detects `any` from a cast: `[any] extends [string]` is
 * true, which would otherwise misreport text.
 */
export type FormatOf<T> = unknown extends T
  ? "json"
  : [T] extends [string]
    ? "text"
    : [T] extends [Blob | ArrayBuffer | ArrayBufferView]
      ? "binary"
      : [T] extends [ReadableStream]
        ? "stream"
        : "json";

/**
 * Scalars whose `Response` body would otherwise be coerced to `text/plain`. `FormatOf<T>` classes
 * them as JSON, so they must go through `JSON.stringify` to keep the payload and format in sync.
 */
function isJsonScalar(value: unknown): value is number | boolean {
  return typeof value === "number" || typeof value === "boolean";
}

function inferRuntimeFormat(data: unknown, serializedAsJson: boolean): ResponseFormat {
  if (data === undefined || data === null || serializedAsJson) return "json";
  if (typeof data === "string") return "text";
  if (data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    return "binary";
  }
  if (data instanceof ReadableStream) return "stream";
  return "text";
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const TEXT_HEADERS = { "content-type": "text/plain; charset=utf-8" };
const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" };

/**
 * Carries `_format` across the HTTP boundary. The expando is lost once a response is serialized,
 * and `Content-Type` cannot distinguish a JSON-typed `Blob` from a JSON body or a content-type-less
 * stream from JSON. Mirrored in `@taserjs/client` as `RESPONSE_FORMAT_HEADER`.
 */
export const RESPONSE_FORMAT_HEADER = "x-taser-format";

/** Where every reply helper funnels so `_data`, `_status`, `_format` reach clients. */
function typedResponse<T, TStatus extends number, TFormat extends ResponseFormat>(
  body: BodyInit | null,
  init: ResponseInit | undefined,
  defaultStatus: number,
  headers: HeadersInit | undefined,
  data: T,
  format: TFormat,
): TypedResponse<T, TStatus, TFormat> {
  const status = init?.status ?? defaultStatus;
  const response = new Response(body, {
    ...init,
    status,
    ...(headers !== undefined ? { headers } : {}),
  }) as TypedResponse<T, TStatus, TFormat>;

  // `Content-Type` alone cannot express every format (a JSON-typed `Blob`, a `pipe()` stream with no
  // content type), so the format travels as a header the typed client reads back.
  response.headers.set(RESPONSE_FORMAT_HEADER, format);

  (response as any)._data = data;
  (response as any)._status = status;
  (response as any)._format = format;

  return response;
}

/** Auto-detects JSON for plain objects/arrays and JSON scalars, otherwise passes the body through. */
function createReply<TStatus extends number>(defaultStatus: TStatus) {
  return function <T = unknown, const TInit extends ResponseInit = ResponseInit>(
    data?: T,
    init?: TInit,
  ): TypedResponse<T, ExtractStatus<TStatus, TInit>, FormatOf<T>> {
    let body: BodyInit | null;
    let headers: HeadersInit | undefined;

    // `FormatOf<T>` classifies numbers and booleans as JSON, so they must be serialized as JSON to
    // keep the decoded payload and the stamped `_format` in agreement.
    const serializedAsJson = isPlainObjectOrArray(data) || isJsonScalar(data);

    if (data === undefined || data === null) {
      body = null;
    } else if (serializedAsJson) {
      body = JSON.stringify(data);
      headers = withDefaultHeaders(init?.headers, JSON_HEADERS);
    } else {
      body = data as BodyInit;
    }

    const format = inferRuntimeFormat(data, serializedAsJson) as FormatOf<T>;

    return typedResponse<T, ExtractStatus<TStatus, TInit>, FormatOf<T>>(
      body,
      init,
      defaultStatus,
      headers,
      data as T,
      format,
    );
  };
}

/**
 * Creates a JSON TypedResponse defaulting to 200.
 * Always serializes to JSON and sets content-type: application/json; charset=utf-8.
 */
export function json<T, const TInit extends ResponseInit = ResponseInit>(
  data: T,
  init?: TInit,
): TypedResponse<T, ExtractStatus<200, TInit>, "json"> {
  return typedResponse(
    JSON.stringify(data),
    init,
    200,
    withDefaultHeaders(init?.headers, JSON_HEADERS),
    data,
    "json",
  );
}

/** HTTP 200 with no default headers (auto-detects plain objects/arrays for JSON). */
export const ok = createReply(200);

/** HTTP 201 with no default headers (auto-detects plain objects/arrays for JSON). */
export const created = createReply(201);

/** HTTP 202 with no default headers (auto-detects plain objects/arrays for JSON). */
export const accepted = createReply(202);

/** HTTP 204 with a null body and no default headers. */
export function noContent<const TInit extends ResponseInit = ResponseInit>(
  init?: TInit,
): TypedResponse<null, ExtractStatus<204, TInit>, "json"> {
  return typedResponse(null, init, 204, undefined, null, "json");
}

/** Creates a plain text TypedResponse. */
export function text<const TInit extends ResponseInit = ResponseInit>(
  data: string,
  init?: TInit,
): TypedResponse<string, ExtractStatus<200, TInit>, "text"> {
  return typedResponse(
    data,
    init,
    200,
    withDefaultHeaders(init?.headers, TEXT_HEADERS),
    data,
    "text",
  );
}

/** Creates an HTML TypedResponse. */
export function html<const TInit extends ResponseInit = ResponseInit>(
  data: string,
  init?: TInit,
): TypedResponse<string, ExtractStatus<200, TInit>, "html"> {
  return typedResponse(
    data,
    init,
    200,
    withDefaultHeaders(init?.headers, HTML_HEADERS),
    data,
    "html",
  );
}

/** Creates a redirect TypedResponse defaulting to 302. */
export function redirect<const TInit extends ResponseInit = ResponseInit>(
  url: string | URL,
  init?: TInit,
): TypedResponse<null, ExtractStatus<302, TInit>, "redirect"> {
  const location = typeof url === "string" ? url : url.toString();

  let headers: HeadersInit = { location };
  if (init?.headers) {
    headers = new Headers(init.headers);
    headers.set("location", location);
  }

  return typedResponse(null, init, 302, headers, null, "redirect");
}

export const badRequest = createReply(400);
export const unauthorized = createReply(401);
export const forbidden = createReply(403);
export const notFound = createReply(404);
export const methodNotAllowed = createReply(405);
export const conflict = createReply(409);
export const payloadTooLarge = createReply(413);
export const unprocessable = createReply(422);
export const tooManyRequests = createReply(429);
export const internalServerError = createReply(500);
