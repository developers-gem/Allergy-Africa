import mongoose from "mongoose";
import { FEEDBACK_ISSUES, INPUT_MODES } from "./ai.validation.js";

const { ObjectId, Mixed } = mongoose.Schema.Types;

/**
 * One AI analysis and its answer (response history), with the user's feedback.
 * Signed-in users keep theirs until they delete them. Guests' analyses expire after
 * AI_GUEST_HISTORY_DAYS (TTL index on expiresAt) and are reachable only with their feedback token.
 */
const feedbackSchema = new mongoose.Schema(
  {
    rating: { type: String, enum: ["helpful", "not_helpful"], required: true },
    issues: [{ type: String, enum: FEEDBACK_ISSUES }],
    comment: { type: String, maxlength: 2000, default: "" },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const analysisSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", default: null, index: true },
    guestTokenHash: { type: String, default: null, select: false },
    mode: { type: String, enum: INPUT_MODES, required: true },
    text: { type: String, required: true, maxlength: 4000 },
    answerLanguage: { type: String, required: true },
    inputLanguage: { type: String, default: "auto" },
    avoid: [{ type: String }],
    result: { type: Mixed, required: true },
    model: { type: String, required: true },
    provider: { type: String, required: true },
    promptVersion: { type: String, required: true },
    injectionSuspected: { type: Boolean, default: false },
    feedback: { type: feedbackSchema, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);
analysisSchema.index({ user: 1, createdAt: -1 });
// Staff history list and dashboard periods sort/filter all analyses by date.
analysisSchema.index({ createdAt: -1 });
analysisSchema.index({ "feedback.rating": 1, "feedback.updatedAt": -1 }, { partialFilterExpression: { "feedback.rating": { $exists: true } } });
analysisSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiAnalysis = mongoose.model("AiAnalysis", analysisSchema);

/**
 * One call to the AI gateway (successful or not). Holds no user text: only who, what, how long,
 * how many tokens and what it cost. Expires after AI_USAGE_LOG_DAYS.
 */
const usageSchema = new mongoose.Schema(
  {
    operation: { type: String, enum: ["analyze", "suggest_answer", "translate_phrases", "explain_term", "translate_post", "review_claims"], required: true },
    user: { type: ObjectId, ref: "User", default: null, index: true },
    analysis: { type: ObjectId, ref: "AiAnalysis", default: null },
    requestId: { type: String, default: null },
    gatewayRequestId: { type: String, default: null },
    status: { type: String, enum: ["success", "error"], required: true },
    errorCode: { type: String, default: null },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    promptVersion: { type: String, default: null },
    mode: { type: String, default: null },
    answerLanguage: { type: String, default: null },
    inputChars: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 }, // HTTP attempts, including the gateway adapter's retry
    calls: { type: Number, default: 0 }, // model calls (a second call is made when the first answer is invalid)
    latencyMs: { type: Number, default: 0 },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    cachedTokens: { type: Number, default: 0 },
    reasoningTokens: { type: Number, default: 0 },
    cost: { type: Number, default: null },
    costCurrency: { type: String, default: null },
    injectionSuspected: { type: Boolean, default: false },
    safetyClaimsRemoved: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
usageSchema.index({ createdAt: -1 });
usageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiUsageLog = mongoose.model("AiUsageLog", usageSchema);
