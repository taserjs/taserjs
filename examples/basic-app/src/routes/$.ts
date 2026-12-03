import { t } from "@taserjs/router";

export default t.layout("/*").use(async ({ req }, next) => {
  return await next({ appWide: "*", segment: req.params._splat });
});
