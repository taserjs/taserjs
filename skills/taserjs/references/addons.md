# Addons: Databases, Loggers & Validators

Read when wiring a database client or logger into boot context, or picking a Standard Schema validator.

Addons are ordinary source files wired into `createContext().boot`, so handlers read them as
`ctx.db` / `ctx.logger`. Nothing about them is magic or mandatory — delete and replace freely.

---

## 1. Databases

### Drizzle (`--db drizzle`)

Writes `src/db/schema.ts`, `src/db/index.ts`, `drizzle.config.ts`, and `.env.example`.

```ts title="src/db/index.ts"
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import * as schema from "./schema.js";

export function createDb() {
  const filePath = (process.env.DATABASE_URL ?? "file:./local.db").replace(/^file:/, "");
  return drizzle(new Database(filePath), { schema });
}
```

Scripts: `pnpm db:generate` (drizzle-kit generate), `pnpm db:push`.

`better-sqlite3` compiles native bindings; under pnpm add it to `onlyBuiltDependencies` or run
`pnpm approve-builds`.

### Prisma (`--db prisma`)

Writes `prisma/schema.prisma`, `prisma.config.ts`, and a driver-adapter client.

```ts title="src/db/index.ts"
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { PrismaClient } from "./prisma/client.js";

export function createDb() {
  const adapter = new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./local.db" });
  return new PrismaClient({ adapter });
}
```

Scripts: `pnpm db:generate`, `pnpm db:push`.

### Kysely (`--db kysely`)

Writes `src/db/schema.ts` (table interfaces) and a dialect-initialised instance.

```ts title="src/db/index.ts"
import Database from "better-sqlite3";
import { Kysely, SqliteDialect } from "kysely";

import type { DB } from "./schema.js";

export function createDb() {
  const filePath = (process.env.DATABASE_URL ?? "file:./local.db").replace(/^file:/, "");
  return new Kysely<DB>({ dialect: new SqliteDialect({ database: new Database(filePath) }) });
}
```

Drivers: `sqlite` (better-sqlite3), `postgres` (pg), `mysql` (mysql2).

---

## 2. Loggers

```ts title="src/logger.ts (pino)"
import pino from "pino";

export function createLogger() {
  return pino({ level: process.env.LOG_LEVEL ?? "info" });
}
```

```ts title="src/logger.ts (winston)"
import winston from "winston";

export function createLogger() {
  return winston.createLogger({
    level: process.env.LOG_LEVEL ?? "info",
    format: winston.format.json(),
    transports: [new winston.transports.Console()],
  });
}
```

---

## 3. Bind them in boot

```ts title="src/context.ts"
import { createContext } from "@taserjs/router";

import { createDb } from "./db/index.js";
import { createLogger } from "./logger.js";

export const context = createContext({
  boot: () => ({
    db: createDb(),
    logger: createLogger(),
  }),
  request: () => ({ requestId: crypto.randomUUID() }),
});
```

Boot runs once per process (or cold start), so connection pools and loggers are created once. Do not
create clients inside handlers — that leaks connections under load.

For a client that must be scoped per tenant or per user, inject it from middleware with
`next.provide` instead of adding it to boot (see
[context-and-middleware.md](context-and-middleware.md)).

---

## 4. Validators

Any Standard Schema v1 library works with `.params()`, `.query()`, and `.body()` with no adapter.

```ts
// Zod
t.get("/items").query(z.object({ limit: z.coerce.number().default(10) }));

// Valibot
t.get("/items").query(v.object({ limit: v.fallback(v.pipe(v.string(), v.transform(Number)), 10) }));

// ArkType
t.get("/items").query(type({ "limit?": "string.integer.parse = 10" }));
```

Pick one per project. Mixing libraries across routes makes the shared schema modules — and the error
envelope — inconsistent, because each library's issue shape differs.

---

## Verify

1. `tsc --noEmit`: `ctx.db` and `ctx.logger` are typed in handlers with no import.
2. `pnpm db:push` (or `db:generate && migrate`) runs against a real (or local) database.
3. A route that queries the database returns data, and a broken `DATABASE_URL` fails at boot rather
   than on first request.
