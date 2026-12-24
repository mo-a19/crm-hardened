import { requireRecords } from "@/services/ownership";
import { handler, wholeNumber } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, success, badRequest } from "@/lib/api-utils";
import { listNotes, createNote } from "@/services/notes";

/** GET /api/v1/notes — All notes in workspace */
export const GET = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { searchParams } = new URL(req.url);
  const limit = wholeNumber(searchParams.get("limit"), 50, 1, 200);
  const offset = wholeNumber(searchParams.get("offset"), 0, 0);

  const result = await listNotes(ctx.workspaceId, { limit, offset });

  return success({
    notes: result.notes,
    pagination: { limit, offset, total: result.total },
  });
});

/** POST /api/v1/notes — Create a new note */
export const POST = handler(async (
req: NextRequest
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const body = await req.json();
  const { recordId, title, content } = body;

  if (!recordId) {
    return badRequest("recordId is required");
  }

  await requireRecords([recordId], ctx.workspaceId);

  const note = await createNote(
    recordId,
    title || "Untitled",
    content || null,
    ctx.userId
  );

  return success(note, 201);
});
