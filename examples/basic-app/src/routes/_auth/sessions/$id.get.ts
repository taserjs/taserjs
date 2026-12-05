import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

/**
 * Sessions are a collection under the pathless `_authenticated` group, so this serves
 * `GET /sessions/:id` with no URL segment for the group and no auth logic in the handler:
 * `_auth.ts` cascades `state.token` before this runs.
 */
export default t.get("/sessions/:id").handler(({ req, ctx, state }) => {
  return json({ id: req.params.id, token: state.token, requestId: ctx.requestId });
});
