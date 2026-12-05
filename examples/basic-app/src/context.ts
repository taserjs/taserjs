import { createContext } from "@taserjs/router";

/**
 * The two context layers, both merged onto `ctx` in every layout, middleware, and handler.
 *
 * This example keeps context deliberately thin — a logger and a request id — so the interesting
 * parts of the request (auth, storage, validation) live in the middleware and route layers where
 * the cascading types are visible.
 */
export const context = createContext({
  boot: () => ({
    logger: console,
  }),
  request: () => ({
    requestId: crypto.randomUUID(),
  }),
});
