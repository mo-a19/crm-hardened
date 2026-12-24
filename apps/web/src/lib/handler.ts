import { NextResponse } from "next/server";
import { InputError, dbErrorCode } from "./errors";

function problem(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * Wraps a route so that bad input gives a clear 400 and an unexpected failure
 * gives a plain 500, without showing database details to the caller.
 */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      if (error instanceof InputError) return problem(400, "BAD_REQUEST", error.message);
      if (error instanceof SyntaxError) return problem(400, "BAD_REQUEST", "The request is not valid JSON");
      const code = dbErrorCode(error);
      if (code === "23505") return problem(400, "BAD_REQUEST", "That already exists");
      if (code?.startsWith("22") || code === "23502") {
        return problem(400, "BAD_REQUEST", "One of the values has the wrong format");
      }
      console.error("Request failed:", error);
      return problem(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
    }
  };
}

/** Reads a whole number from the address, and falls back when it makes no sense. */
export function wholeNumber(raw: unknown, fallback: number, min: number, max = 1_000_000) {
  const n = Number(raw ?? fallback);
  return Number.isInteger(n) ? Math.min(Math.max(n, min), max) : fallback;
}
