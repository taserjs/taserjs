import { openapi } from "@taserjs/openapi";
import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

import { requirePaidPlan } from "../../middleware/plan.js";
import { createReport } from "../../services/reports.js";

/**
 * The handler the hero diagram ends on.
 *
 * Every facet arrives from a different layer, and none of them are imported for their type:
 *
 *   ctx.logger        <- createContext().boot
 *   ctx.requestId     <- createContext().request
 *   state.user        <- requireAuth,      mounted by the layout
 *   state.userTier    <- requireAuth,      mounted by the layout
 *   storage           <- withStorage,      mounted by the layout (next.provide)
 *   state.planChecked <- requirePaidPlan,  mounted by this route only
 *   req.body          <- .body() below
 *
 * The handler itself only translates: validate, delegate to the reports service, reply. The work lives
 * in src/services/reports.ts so a job or another route can reuse it without a request object.
 */
export default t
  .post("/admin/reports")
  .meta(
    openapi({
      summary: "Create an admin report",
      description: "Generates a CSV or PDF report using injected storage and auth state.",
    }),
  )
  .use(requirePaidPlan)
  .body(
    z.object({
      title: z.string().min(3),
      format: z.enum(["csv", "pdf"]).default("pdf"),
    }),
  )
  .handler(async ({ req, ctx, state, storage }) => {
    ctx.logger.info({ requestId: ctx.requestId, actor: state.user.email }, "creating report");

    const report = await createReport(storage, ctx.requestId, req.body);

    return created({
      ...report,
      createdBy: state.user.email,
      tier: state.userTier,
      planChecked: state.planChecked,
    });
  });
