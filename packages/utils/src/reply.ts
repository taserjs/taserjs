import { withDefaultHeaders } from "./headers.js";
import { isPlainObjectOrArray } from "./object.js";

export type ResponseFormat = "json" | "text" | "html" | "binary" | "stream" | "redirect";

export interface TypedResponse<
  T = unknown,
  TStatus extends number = number,
  TFormat extends ResponseFormat = "json",
> extends Response {
  readonly _data?: T;
  readonly _status?: TStatus;
  readonly _format?: TFormat;
  json: TFormat extends "json" ? () => Promise<T> : never;
  text(): TFormat extends "text" | "html"
    ? Promise<T extends string ? T : string>
    : Promise<string>;
}

export type ExtractStatus<
  TDefault extends number,
  TInit extends ResponseInit | undefined,
> = TInit extends { status: infer S extends number } ? S : TDefault;

export type FormatOf<T> = unknown extends T
  ? "json"
  : [T] extends [string]
    ? "text"
    : [T] extends [Blob | ArrayBuffer | ArrayBufferView]
      ? "binary"
      : [T] extends [ReadableStream]
        ? "stream"
        : [T] extends [URLSearchParams | FormData]
          ? "text"
          : "json";

/** Carries `_format` across the HTTP wire so clients decode accurately without guessing MIME. */
export const RESPONSE_FORMAT_HEADER = "x-taser-format";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const TEXT_HEADERS = { "content-type": "text/plain; charset=utf-8" };
const HTML_HEADERS = { "content-type": "text/html; charset=utf-8" };

const isJsonValue = (value: unknown): boolean =>
  isPlainObjectOrArray(value) || typeof value === "number" || typeof value === "boolean";

function classify(data: unknown): { body: BodyInit | null; format: ResponseFormat; json: boolean } {
  if (data === undefined || data === null) return { body: null, format: "json", json: false };
  if (isJsonValue(data)) return { body: JSON.stringify(data), format: "json", json: true };
  if (typeof data === "string") return { body: data, format: "text", json: false };
  if (data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    return { body: data as BodyInit, format: "binary", json: false };
  }
  if (data instanceof ReadableStream) return { body: data, format: "stream", json: false };
  return { body: data as BodyInit, format: "text", json: false };
}

export function stamp<T, TStatus extends number, TFormat extends ResponseFormat>(
  response: Response,
  data: T,
  status: TStatus,
  format: TFormat,
): TypedResponse<T, TStatus, TFormat> {
  const typed = response as TypedResponse<T, TStatus, TFormat>;
  typed.headers.set(RESPONSE_FORMAT_HEADER, format);
  (typed as any)._data = data;
  (typed as any)._status = status;
  (typed as any)._format = format;
  return typed;
}

function buildResponse<T, TStatus extends number, TFormat extends ResponseFormat>(
  body: BodyInit | null,
  init: ResponseInit | undefined,
  defaultStatus: number,
  headers: HeadersInit | undefined,
  data: T,
  format: TFormat,
): TypedResponse<T, TStatus, TFormat> {
  const status = (init?.status ?? defaultStatus) as TStatus;
  const response = new Response(body, {
    ...init,
    status,
    ...(headers !== undefined ? { headers } : {}),
  });
  return stamp(response, data, status, format);
}

function createReply<TStatus extends number>(defaultStatus: TStatus) {
  return function <T = unknown, const TInit extends ResponseInit = ResponseInit>(
    data?: T,
    init?: TInit,
  ): TypedResponse<T, ExtractStatus<TStatus, TInit>, FormatOf<T>> {
    const { body, format, json: isJson } = classify(data);
    const headers = isJson ? withDefaultHeaders(init?.headers, JSON_HEADERS) : undefined;
    return buildResponse(body, init, defaultStatus, headers, data as T, format as FormatOf<T>);
  };
}

export function json<T, const TInit extends ResponseInit = ResponseInit>(
  data: T,
  init?: TInit,
): TypedResponse<T, ExtractStatus<200, TInit>, "json"> {
  return buildResponse(
    JSON.stringify(data),
    init,
    200,
    withDefaultHeaders(init?.headers, JSON_HEADERS),
    data,
    "json",
  );
}

export const ok = createReply(200);
export const created = createReply(201);
export const accepted = createReply(202);

export function noContent<const TInit extends ResponseInit = ResponseInit>(
  init?: TInit,
): TypedResponse<null, ExtractStatus<204, TInit>, "json"> {
  return buildResponse(null, init, 204, undefined, null, "json");
}

export function text<const TInit extends ResponseInit = ResponseInit>(
  data: string,
  init?: TInit,
): TypedResponse<string, ExtractStatus<200, TInit>, "text"> {
  return buildResponse(
    data,
    init,
    200,
    withDefaultHeaders(init?.headers, TEXT_HEADERS),
    data,
    "text",
  );
}

export function html<const TInit extends ResponseInit = ResponseInit>(
  data: string,
  init?: TInit,
): TypedResponse<string, ExtractStatus<200, TInit>, "html"> {
  return buildResponse(
    data,
    init,
    200,
    withDefaultHeaders(init?.headers, HTML_HEADERS),
    data,
    "html",
  );
}

export function redirect<const TInit extends ResponseInit = ResponseInit>(
  url: string | URL,
  init?: TInit,
): TypedResponse<null, ExtractStatus<302, TInit>, "redirect"> {
  const location = typeof url === "string" ? url : url.toString();
  const headers = new Headers(init?.headers);
  headers.set("location", location);
  return buildResponse(null, init, 302, headers, null, "redirect");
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
