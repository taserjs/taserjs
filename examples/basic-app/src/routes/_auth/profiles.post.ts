import { t } from "@taserjs/router";
import { created } from "@taserjs/router/reply";
import { z } from "zod";

/**
 * Form submission with the `"form"` body mode.
 *
 * A create is `POST` on the collection, and the payload is a resource: a profile with a name.
 * `"form"` accepts both multipart/form-data and urlencoded bodies; pair with `formBody()` from
 * @taserjs/client on the client side.
 */
export default t
  .post("/profiles")
  .body(z.object({ name: z.string().min(1) }), "form")
  .handler(({ req }) => {
    return created({ id: crypto.randomUUID(), name: req.body.name });
  });
