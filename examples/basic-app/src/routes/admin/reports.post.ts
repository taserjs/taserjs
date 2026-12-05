import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

import { requireActiveUser } from "../../middleware/require-active.js";

/**
 * The Build a Protected API tutorial's terminal route, kept here so the docs have a compiling copy.
 *
 * Proves three documented behaviours at once:
 * - `.use()` precedes `.body()` (the phased builder lockout)
 * - branch-scoped middleware inherits `state.user` from src/routes/admin.ts
 * - `next({ userTier })` merges into `state` for the handler
 */
export default t
  .post("/admin/reports")
  .use(requireActiveUser)
  .body(
    z.object({
      title: z.string().min(3),
      format: z.enum(["csv", "pdf"]).default("pdf"),
    }),
  )
  .handler(({ req, state }) => {
    return created({
      id: crypto.randomUUID(),
      createdBy: state.user.email,
      tier: state.userTier,
      title: req.body.title,
      format: req.body.format,
    });
  });
