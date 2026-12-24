import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * A database on another computer must use an encrypted connection in
 * production. One on this computer or in Docker has no certificate, so it
 * may not. DATABASE_SSL=true or false decides when this guess is wrong.
 */
function sslMode(url: string | undefined) {
  if (process.env.DATABASE_SSL) return process.env.DATABASE_SSL === "true" ? ("require" as const) : undefined;
  if (process.env.NODE_ENV !== "production" || !url || !URL.canParse(url)) return undefined;
  const { hostname } = new URL(url);
  const local = hostname === "localhost" || hostname === "127.0.0.1" || !hostname.includes(".");
  return local ? undefined : ("require" as const);
}

const url = process.env.DATABASE_URL;
const ssl = sslMode(url);

export const client = postgres(url ?? "", { ...(ssl && { ssl }), max: Number(process.env.DATABASE_POOL ?? 10) });
export const db = drizzle(client, { schema });
