import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function recordAuditLog(
  ctx: MutationCtx,
  entry: {
    actorUserId?: Id<"users">;
    actorName: string;
    action: string;
    targetTable: string;
    targetId: string;
    summary: string;
    metadata?: {
      username?: string;
      role?: string;
      previousRole?: string;
      isActive?: boolean;
      via?: string;
      uhid?: string;
      billNo?: string;
      labNo?: string;
      serviceCode?: string;
      templateCode?: string;
      amountPaise?: number;
      reason?: string;
    };
  }
): Promise<void> {
  await ctx.db.insert("auditLogs", {
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    action: entry.action,
    targetTable: entry.targetTable,
    targetId: entry.targetId,
    summary: entry.summary,
    metadata: entry.metadata,
    createdAt: Date.now(),
  });
}
