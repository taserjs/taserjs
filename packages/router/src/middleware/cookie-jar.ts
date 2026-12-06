import type { Context } from "hono";
import { generateCookie, generateSignedCookie } from "hono/cookie";
import { parse, parseSigned } from "hono/utils/cookie";
import type { Cookie, CookieOptions, CookiePrefixOptions, SignedCookie } from "hono/utils/cookie";

import type { MiddlewareResponse } from "../types.js";

type CookieSecret = string | BufferSource;

export type CookieJarOptions = CookieOptions & {
  secret?: CookieSecret | undefined;
};

/** The cookie jar handed to route handlers and middleware below `cookie()`. */
export interface TaserCookieJar {
  get(name: string, prefixOptions?: CookiePrefixOptions): string | undefined;
  get(): Cookie;
  getSigned(
    name: string,
    secret?: CookieSecret,
    prefixOptions?: CookiePrefixOptions,
  ): Promise<string | undefined | false>;
  getSigned(secret?: CookieSecret): Promise<SignedCookie>;
  set(name: string, value: string, opt?: CookieOptions): TaserCookieJar;
  setSigned(
    name: string,
    value: string,
    secretOrOpt?: CookieSecret | CookieOptions,
    opt?: CookieOptions,
  ): Promise<TaserCookieJar>;
  delete(name: string, opt?: CookieOptions): string | undefined;
}

/**
 * Per-mount configuration, resolved once when `cookie()` is called so the per-request jar does
 * not re-split options on every request.
 */
export interface CookieJarConfig {
  readonly secret: CookieSecret | undefined;
  readonly writeDefaults: CookieOptions;
  readonly hasWriteDefaults: boolean;
}

export function resolveCookieJarConfig(options: CookieJarOptions = {}): CookieJarConfig {
  const { secret, ...writeDefaults } = options;
  return { secret, writeDefaults, hasWriteDefaults: Object.keys(writeDefaults).length > 0 };
}

const COOKIE_NAME_PREFIXES = { secure: "__Secure-", host: "__Host-" } as const;
const NO_REQUEST_COOKIES: Cookie = Object.freeze(Object.create(null));
/** Immutable-header responses are rebuilt, and these non-standard fields must survive that. */
const RESPONSE_EXPANDO_KEYS = ["_data", "_status"] as const;

function prefixedName(name: string, prefix: CookiePrefixOptions | undefined): string {
  return prefix ? COOKIE_NAME_PREFIXES[prefix] + name : name;
}

function isBufferSource(value: CookieSecret | CookieOptions): value is BufferSource {
  return typeof value === "object" && "byteLength" in value;
}

function appendCookieHeaders(target: Response, cookies: readonly string[]): void {
  for (let i = 0; i < cookies.length; i++) {
    target.headers.append("set-cookie", cookies[i]!);
  }
}

function appendSetCookies(res: Response, cookies: readonly string[]): Response {
  try {
    appendCookieHeaders(res, cookies);
    return res;
  } catch (error) {
    // `Response.redirect()` and `fetch()` results have immutable headers. The guard throws on the
    // first append, so nothing has been written yet when we get here.
    if (!(error instanceof TypeError)) throw error;
    const rebuilt = new Response(res.body, res);
    for (const key of RESPONSE_EXPANDO_KEYS) {
      if (key in res) {
        (rebuilt as unknown as Record<string, unknown>)[key] = (
          res as unknown as Record<string, unknown>
        )[key];
      }
    }
    appendCookieHeaders(rebuilt, cookies);
    return rebuilt;
  }
}

/**
 * Reads cookies from the request headers and queues `Set-Cookie` values in a private list that is
 * appended to the outgoing response exactly once. It deliberately never touches a Hono `Context`:
 * reading `c.res` or assigning it forces Hono to build and clone a `Response`.
 */
export class CookieJar implements TaserCookieJar {
  readonly _requestHeaders: Headers;
  readonly _config: CookieJarConfig;
  _cookieHeader: string | null | undefined = undefined;
  _requestCookies: Cookie | undefined = undefined;
  _pending: string[] | undefined = undefined;

  constructor(requestHeaders: Headers, config: CookieJarConfig) {
    this._requestHeaders = requestHeaders;
    this._config = config;
  }

  get(name: string, prefixOptions?: CookiePrefixOptions): string | undefined;
  get(): Cookie;
  get(name?: string, prefixOptions?: CookiePrefixOptions): string | Cookie | undefined {
    if (typeof name === "string") {
      if (this._requestCookies === undefined) {
        const header = this._readCookieHeader();
        if (!header) {
          this._requestCookies = NO_REQUEST_COOKIES;
          return undefined;
        }
        const key = prefixedName(name, prefixOptions);
        const parsed = parse(header, key);
        return Object.hasOwn(parsed, key) ? parsed[key] : undefined;
      }
      return this._requestCookies[prefixedName(name, prefixOptions)];
    }
    const requestCookies = this._parseRequestCookies();
    return Object.assign(Object.create(null), requestCookies) as Cookie;
  }

  async getSigned(
    name: string,
    secret?: CookieSecret,
    prefixOptions?: CookiePrefixOptions,
  ): Promise<string | undefined | false>;
  async getSigned(secret?: CookieSecret): Promise<SignedCookie>;
  async getSigned(
    nameOrSecret?: string | CookieSecret,
    maybeSecret?: CookieSecret,
    prefixOptions?: CookiePrefixOptions,
  ): Promise<string | SignedCookie | undefined | false> {
    const requestCookieHeader = this._requestHeaders.get("cookie");

    const readsOneCookie =
      typeof nameOrSecret === "string" &&
      (maybeSecret !== undefined || this._config.secret !== undefined);
    if (readsOneCookie) {
      if (!requestCookieHeader) return undefined;
      const secret = maybeSecret ?? this._config.secret!;
      const key = prefixedName(nameOrSecret, prefixOptions);
      return (await parseSigned(requestCookieHeader, secret, key))[key];
    }

    const secret = (nameOrSecret as CookieSecret | undefined) ?? this._config.secret;
    if (!secret) {
      throw new Error("Secret is required to read signed cookies");
    }
    return requestCookieHeader ? await parseSigned(requestCookieHeader, secret) : {};
  }

  set(name: string, value: string, opt?: CookieOptions): this {
    (this._pending ??= []).push(generateCookie(name, value, this._withWriteDefaults(opt)));
    return this;
  }

  async setSigned(
    name: string,
    value: string,
    secretOrOpt?: CookieSecret | CookieOptions,
    opt?: CookieOptions,
  ): Promise<this> {
    let secret: CookieSecret | undefined;
    let options: CookieOptions | undefined;

    if (typeof secretOrOpt === "string" || (secretOrOpt && isBufferSource(secretOrOpt))) {
      secret = secretOrOpt;
      options = opt;
    } else {
      secret = this._config.secret;
      options = secretOrOpt;
    }

    if (!secret) {
      throw new Error("Secret is required to set signed cookies");
    }

    (this._pending ??= []).push(
      await generateSignedCookie(name, value, secret, this._withWriteDefaults(options)),
    );
    return this;
  }

  delete(name: string, opt?: CookieOptions): string | undefined {
    const options = this._withWriteDefaults(opt);
    const previousValue = this.get(name, options.prefix);
    (this._pending ??= []).push(generateCookie(name, "", { ...options, maxAge: 0 }));
    return previousValue;
  }

  /** Appends queued cookies to `res`. Queued cookies are consumed, so a second flush is a no-op. */
  flush<TRes extends Response | MiddlewareResponse<any, any>>(res: TRes): TRes {
    const pending = this._pending;
    if (!pending || pending.length === 0) return res;
    this._pending = undefined;
    return appendSetCookies(res as Response, pending) as unknown as TRes;
  }

  /**
   * For thrown (non-`Response`) errors: Hono's default `onError` builds its response from the
   * context, so queued cookies are handed to it there. Only runs on the error path.
   */
  queueOn(honoContext: Context): void {
    const pending = this._pending;
    if (!pending || pending.length === 0) return;
    this._pending = undefined;
    for (const cookie of pending) {
      honoContext.header("Set-Cookie", cookie, { append: true });
    }
  }

  _readCookieHeader(): string | null {
    if (this._cookieHeader === undefined) {
      this._cookieHeader = this._requestHeaders.get("cookie");
    }
    return this._cookieHeader;
  }

  _parseRequestCookies(): Cookie {
    if (this._requestCookies === undefined) {
      const header = this._readCookieHeader();
      this._requestCookies = header ? parse(header) : NO_REQUEST_COOKIES;
    }
    return this._requestCookies;
  }

  _withWriteDefaults(opt: CookieOptions | undefined): CookieOptions {
    if (!this._config.hasWriteDefaults) return opt ?? this._config.writeDefaults;
    return opt ? { ...this._config.writeDefaults, ...opt } : this._config.writeDefaults;
  }
}
