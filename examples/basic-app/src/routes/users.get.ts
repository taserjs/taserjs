import { openapi } from "@taserjs/openapi";
import { t } from "@taserjs/router";
import { json } from "@taserjs/router/reply";

export default t
  .get("/users")
  .meta(openapi({ summary: "List users", tags: ["Users"] }))
  .handler((_ctx) => {
    return json({ ok: true });
  });
