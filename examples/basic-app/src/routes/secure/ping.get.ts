import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t
  .get("/secure/ping")
  .handler(({ state }) => json({ sub: state.jwtPayload.sub }));
