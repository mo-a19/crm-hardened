import { handler } from "@/lib/handler";
import { NextRequest } from "next/server";
import { getAuthContext, unauthorized, notFound, success } from "@/lib/api-utils";
import { updateTask, deleteTask } from "@/services/tasks";

/** PATCH /api/v1/tasks/[taskId] */
export const PATCH = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { taskId } = await params;

  const body = await req.json();
  const task = await updateTask(taskId, ctx.workspaceId, body);
  if (!task) return notFound("Task not found");
  return success(task);
});

/** DELETE /api/v1/tasks/[taskId] */
export const DELETE = handler(async (
  req: NextRequest,
  { params }: { params: Promise<{ taskId: string }> }
) => {
  const ctx = await getAuthContext(req);
  if (!ctx) return unauthorized();

  const { taskId } = await params;

  const task = await deleteTask(taskId, ctx.workspaceId);
  if (!task) return notFound("Task not found");
  return success({ deleted: true });
});
