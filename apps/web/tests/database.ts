import { startDatabase } from "../scripts/local-db.mjs";

export default async function setup() {
  const { url, stop } = await startDatabase({ port: 5599, path: undefined });
  process.env.DATABASE_URL = url;
  process.env.DATABASE_POOL = "1";
  return stop;
}
