import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";
import z from "zod";

export default t
  .get("/files/*")
  .query(z.object({ foo: z.string().optional() }))
  .handler(async ({ req, state }) => {
    return json({
      message: "Hello from /files/*",
      splat: req.params._splat,
      segment: state.segment,
      q: req.query,
    });
  });
