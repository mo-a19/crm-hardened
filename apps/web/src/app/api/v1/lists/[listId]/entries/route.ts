import { handler, wholeNumber } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, badRequest, notFound, success } from "@/lib/api-utils";
import { listListEntries, addListEntry, verifyListWorkspace } from "@/services/lists";

/** GET /api/v1/lists/[listId]/entries — List entries */
export const GET = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const { searchParams } = new URL(req.url);
  const limit = wholeNumber(searchParams.get("limit"), 50, 1, 200);
  const offset = wholeNumber(searchParams.get("offset"), 0, 0);

  const result = await listListEntries(listId, { limit, offset });

  return success({
    entries: result.entries,
    pagination: { limit, offset, total: result.total },
  });
});

/** POST /api/v1/lists/[listId]/entries — Add a record to the list */
export const POST = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ listId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { listId } = await params;
  if (!(await verifyListWorkspace(listId, ctx.workspaceId, ctx.userId))) {
    return notFound("List not found");
  }

  const body = await req.json();

  if (!body.recordId) {
    return badRequest("recordId is required");
  }

  const entry = await addListEntry(listId, body.recordId, ctx.userId, body.values);
  return success(entry, 201);
});
