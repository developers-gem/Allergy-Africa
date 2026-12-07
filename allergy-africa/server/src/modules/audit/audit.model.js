import mongoose from "mongoose";

/** Append-only record of security-relevant actions (sign-ins, password changes, role changes…). */
const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    target: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    ip: { type: String, maxlength: 64 },
    details: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ createdAt: -1 });
// Filtering by event (or event family, a prefix match) with newest first.
auditLogSchema.index({ action: 1, createdAt: -1 });

export const AuditLog = mongoose.models.AuditLog ?? mongoose.model("AuditLog", auditLogSchema);

/** Records an audit event. Failures are logged, never thrown: auditing must not break the request. */
export async function audit(action, { actor = null, target = null, ip, details } = {}, logger) {
  try {
    await AuditLog.create({ action, actor, target, ip, details });
  } catch (err) {
    logger?.error({ err, action }, "Failed to write audit log");
  }
}
