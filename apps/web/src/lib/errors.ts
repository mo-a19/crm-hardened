/** A problem with what was sent. The message is safe to show to the person. */
export class InputError extends Error {}

/** The PostgreSQL error code, also when the database library wrapped the error. */
export function dbErrorCode(error: unknown): string | undefined {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined, i = 0; e && i < 4; i++) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
    e = e.cause as typeof e;
  }
  return undefined;
}
