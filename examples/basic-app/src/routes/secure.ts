import { t } from "@taserjs/router";
import { jwk } from "@taserjs/router/middleware/jwk";

/**
 * JWKS-guarded branch.
 *
 * Hono's `jwk()` requires an explicit `alg` allow-list, so this file fails to compile if that
 * required option is dropped from the documentation example again.
 */
export default t.layout("/secure/*").use(
  jwk<{ sub: string; email: string }>({
    jwks_uri: "https://your-auth-domain/.well-known/jwks.json",
    alg: ["RS256"],
  }),
);
