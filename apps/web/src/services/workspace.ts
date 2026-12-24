import { db } from "@/db";
import { apiKeys, workspaces, workspaceMembers, users, objects, attributes, statuses } from "@/db/schema";
import { eq, and, isNull } from "drizzle-orm";
import { InputError } from "@/lib/errors";
import { STANDARD_OBJECTS, DEAL_STAGES } from "@crm/shared";

// ─── Workspace ───────────────────────────────────────────────────────

// `settings` holds the secret AI key, so it is never part of what a page or an API caller gets.
const publicColumns = {
  id: workspaces.id,
  name: workspaces.name,
  slug: workspaces.slug,
  createdAt: workspaces.createdAt,
  updatedAt: workspaces.updatedAt,
};

export async function getWorkspace(workspaceId: string) {
  const rows = await db
    .select(publicColumns)
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  return rows[0] ?? null;
}

export async function renameWorkspace(workspaceId: string, name: string) {
  const [updated] = await db
    .update(workspaces)
    .set({ name, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId))
    .returning(publicColumns);
  return updated;
}

/** Create a new workspace with the creator as admin, and seed standard objects */
export async function createWorkspace(name: string, userId: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    || "workspace";

  // Ensure slug uniqueness by appending random suffix
  const existingSlugs = await db
    .select({ slug: workspaces.slug })
    .from(workspaces)
    .where(eq(workspaces.slug, slug))
    .limit(1);

  const finalSlug = existingSlugs.length > 0
    ? `${slug}-${crypto.randomUUID().slice(0, 8)}`
    : slug;

  // All or nothing: a half-made workspace would have no People, Companies or Deals
  return db.transaction(async (tx) => {
  const [workspace] = await tx
    .insert(workspaces)
    .values({
      name,
      slug: finalSlug,
      settings: {},
    })
    .returning(publicColumns);

  // Add creator as admin
  await tx.insert(workspaceMembers).values({
    workspaceId: workspace.id,
    userId,
    role: "admin",
  });

  // Seed standard objects
  await seedWorkspaceObjects(workspace.id, tx);

  return workspace;
  });
}

/** List all workspaces a user is a member of */
export async function listUserWorkspaces(userId: string) {
  return db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      slug: workspaces.slug,
      role: workspaceMembers.role,
      createdAt: workspaces.createdAt,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(workspaces.createdAt);
}

/** Seed standard objects (People, Companies, Deals) + attributes + deal stages for a workspace */
export async function seedWorkspaceObjects(workspaceId: string, tx: Pick<typeof db, "insert"> = db) {
  for (const stdObj of STANDARD_OBJECTS) {
    const [object] = await tx
      .insert(objects)
      .values({
        workspaceId,
        slug: stdObj.slug,
        singularName: stdObj.singularName,
        pluralName: stdObj.pluralName,
        icon: stdObj.icon,
        isSystem: true,
      })
      .returning();

    for (let i = 0; i < stdObj.attributes.length; i++) {
      const attr = stdObj.attributes[i];
      const [attribute] = await tx
        .insert(attributes)
        .values({
          objectId: object.id,
          slug: attr.slug,
          title: attr.title,
          type: attr.type,
          config: attr.config || {},
          isSystem: attr.isSystem,
          isRequired: attr.isRequired,
          isUnique: attr.isUnique,
          isMultiselect: attr.isMultiselect,
          sortOrder: i,
        })
        .returning();

      // Create deal stages for the "stage" status attribute
      if (stdObj.slug === "deals" && attr.slug === "stage") {
        for (const stage of DEAL_STAGES) {
          await tx.insert(statuses).values({
            attributeId: attribute.id,
            title: stage.title,
            color: stage.color,
            sortOrder: stage.sortOrder,
            isActive: stage.isActive,
            celebrationEnabled: stage.celebrationEnabled,
          });
        }
      }
    }
  }
}

// ─── Members ─────────────────────────────────────────────────────────

export async function listMembers(workspaceId: string) {
  return db
    .select({
      id: workspaceMembers.id,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
      createdAt: workspaceMembers.createdAt,
      userName: users.name,
      userEmail: users.email,
      userImage: users.image,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(workspaceMembers.createdAt);
}

export async function addMemberByEmail(
  workspaceId: string,
  email: string,
  role: "admin" | "member" = "member"
) {
  // Find user by email
  const userRows = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);

  if (userRows.length === 0) {
    throw new InputError("No user found with that email address");
  }

  const user = userRows[0];

  // Check if already a member
  const existing = await db
    .select()
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, user.id)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    throw new InputError("User is already a member of this workspace");
  }

  const [member] = await db
    .insert(workspaceMembers)
    .values({ workspaceId, userId: user.id, role })
    .returning();

  return {
    ...member,
    userName: user.name,
    userEmail: user.email,
    userImage: user.image,
  };
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Locks the admins, so two admins cannot remove each other at the same moment. */
async function requireAnotherAdmin(tx: Transaction, workspaceId: string, memberId: string) {
  const admins = await tx
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, "admin")))
    .orderBy(workspaceMembers.id)
    .for("update");
  if (admins.length === 1 && admins[0].id === memberId) {
    throw new InputError("A workspace needs at least one admin");
  }
}

export async function updateMemberRole(workspaceId: string, memberId: string, role: "admin" | "member") {
  return db.transaction(async (tx) => {
    if (role === "member") await requireAnotherAdmin(tx, workspaceId, memberId);
    const [updated] = await tx
      .update(workspaceMembers)
      .set({ role })
      .where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, workspaceId)))
      .returning();
    return updated ?? null;
  });
}

export async function removeMember(workspaceId: string, memberId: string) {
  return db.transaction(async (tx) => {
    await requireAnotherAdmin(tx, workspaceId, memberId);
    const [removed] = await tx
      .delete(workspaceMembers)
      .where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, workspaceId)))
      .returning();
    if (!removed) return null;
    await tx
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.workspaceId, workspaceId), eq(apiKeys.userId, removed.userId), isNull(apiKeys.revokedAt)));
    return removed;
  });
}
