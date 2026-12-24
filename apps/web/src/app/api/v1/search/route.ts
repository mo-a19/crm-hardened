import { handler, wholeNumber } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, success } from "@/lib/api-utils";
import { globalSearch } from "@/services/search";

export const GET = handler(async (
req: NextRequest
) => {
  const auth = await getAuthContext(req);
  if (!auth) return unauthorized();

  const q = req.nextUrl.searchParams.get("q") ?? "";
  if (!q.trim()) return badRequest("Query parameter 'q' is required");

  const limit = wholeNumber(req.nextUrl.searchParams.get("limit"), 20, 1, 50);

  const results = await globalSearch(auth.workspaceId, q, { limit, userId: auth.userId });
  return success(results);
});
