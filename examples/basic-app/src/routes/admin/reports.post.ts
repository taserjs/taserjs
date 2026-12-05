import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

import { requirePaidPlan } from "../../middleware/plan.js";

/**
 * The handler the hero diagram ends on.
 *
 * Every facet arrives from a different layer, and none of them are imported for their type:
 *
 *   ctx.logger      <- createContext().boot
 *   ctx.requestId   <- createContext().request
 *   state.user      <- requireAuth,        mounted by the layout
 *   state.userTier  <- requireAuth,        mounted by the layout
 *   storage         <- withStorage,        mounted by the layout
 *   state.planChecked <- requirePaidPlan,  mounted by this route only
 *   req.body        <- .body() below
 */
export default t
  .post("/admin/reports")
  .use(requirePaidPlan)
  .body(
    z.object({
      title: z.string().min(3),
      format: z.enum(["csv", "pdf"]).default("pdf"),
    }),
  )
  .handler(async ({ req, ctx, state, storage }) => {
    ctx.logger.info({ requestId: ctx.requestId, actor: state.user.email }, "creating report");

    const key = await storage.put(`reports/${ctx.requestId}.${req.body.format}`, req.body);

    return created({
      id: ctx.requestId, // context: request
      key, // service: storage
      createdBy: state.user.email, // layout: auth
      tier: state.userTier, // layout: auth
      planChecked: state.planChecked, // route: requirePaidPlan
      title: req.body.title, // input validation
      format: req.body.format,
    });
  });
