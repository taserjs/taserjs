import { t } from "@taserjs/router";
import z from "zod";

export default t
  .layout("/*")
  .use(async ({ req }, next) => {
    return await next({ appWide: "*", segment: req.params._splat });
  })
  .use(t.middleware().query(z.object({ baz: z.string().optional() })));
