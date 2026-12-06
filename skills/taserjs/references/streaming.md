# Streaming & Server-Sent Events

Read when a route returns a Web stream, SSE, a binary buffer, or a blob instead of JSON.

Import from `@taserjs/router/stream`. Helpers produce standard `Response` objects, so they compose with
middleware transforms and `.returns()` like any other reply.

```ts
import { sse, pipe, buffer, blob, formatSSE } from "@taserjs/router/stream";
```

There is no `file()` helper; send files as `blob(fileBlob)` or `pipe(fileReadableStream)`.

---

## 1. SSE

```ts title="src/routes/events.get.ts"
import { t } from "@taserjs/router";
import { sse } from "@taserjs/router/stream";

export default t.get("/events").handler(() =>
  sse(async (stream) => {
    await stream.write({ event: "connected", data: { ok: true } });

    let count = 0;
    const timer = setInterval(async () => {
      if (stream.aborted) return clearInterval(timer);

      count += 1;
      await stream.write({ id: String(count), event: "tick", data: { count } });

      if (count >= 5) {
        clearInterval(timer);
        stream.close();
      }
    }, 1000);

    stream.onAbort(() => clearInterval(timer));
  }),
);
```

`sse()` sets `content-type: text/event-stream`, `cache-control: no-cache, no-transform`,
`connection: keep-alive`, and `x-accel-buffering: no`.

| Member        | Signature                                          | Purpose                     |
| :------------ | :------------------------------------------------- | :-------------------------- |
| `write(msg)`  | `(message: SSEMessage \| string) => Promise<void>` | Send one event              |
| `close()`     | `() => void`                                       | End the stream cleanly      |
| `onAbort(fn)` | `(listener: () => void) => () => void`             | Run on client disconnect    |
| `aborted`     | `boolean`                                          | Whether the client has gone |

Always clear timers and listeners on abort. An SSE handler that ignores `onAbort` keeps a database
cursor and a timer alive for every disconnected browser.

SSE is unauthenticated by default in browsers (`EventSource` cannot set headers). Guard the _stream
creation_ — a route under an auth layout — and treat the connection itself as public once open.

---

## 2. Readable streams

```ts title="src/routes/export.get.ts"
import { t } from "@taserjs/router";
import { pipe } from "@taserjs/router/stream";

export default t.get("/export").handler(async ({ ctx }) => {
  const rows = ctx.db.reports.streamAll();

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      for await (const row of rows) {
        controller.enqueue(encoder.encode(`${row.id},${row.title}\n`));
      }
      controller.close();
    },
  });

  return pipe(stream, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
});
```

---

## 3. Buffers and blobs

```ts
import { blob, buffer } from "@taserjs/router/stream";

// Binary you already have in memory
return buffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
  headers: { "Content-Type": "image/png" },
});

// Blob: content-type comes from blob.type unless you override it
return blob(new Blob([csv], { type: "text/csv" }), {
  headers: { "Content-Disposition": 'attachment; filename="report.csv"' },
});
```

Set `Content-Disposition` explicitly for downloads; browsers otherwise try to render the payload.

---

## 4. Raw formatting

`formatSSE()` encodes one message when you need to buffer or proxy frames yourself:

```ts
formatSSE({ id: "42", event: "update", data: { status: "complete" }, retry: 5000 });
// id: 42
// event: update
// retry: 5000
// data: {"status":"complete"}
```

---

## Verify

1. `curl -N http://localhost:3000/events` shows frames arriving over time, then the stream closing.
2. Response headers include `text/event-stream` and `no-transform`.
3. Kill a client mid-stream and confirm the timer or cursor is released (log on `onAbort`).
4. `curl -i` a download route and check `Content-Type` plus `Content-Disposition`.
