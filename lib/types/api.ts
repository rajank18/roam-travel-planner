import { z } from "zod";
import { TripDiffEntrySchema, TripStateSchema } from "./trip";

export const ChatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1500),
});
export type ChatTurn = z.infer<typeof ChatTurnSchema>;

export const AgentRequestSchema = z.object({
  requestId: z.string().trim().min(1).max(64),
  message: z.string().trim().min(1).max(1000),
  tripState: TripStateSchema,
  history: z.array(ChatTurnSchema).max(12).default([]),
});
export type AgentRequest = z.infer<typeof AgentRequestSchema>;

export const ToolTraceItemSchema = z.object({
  tool: z.string(),
  ok: z.boolean(),
  cached: z.boolean().optional(),
  durationMs: z.number().min(0),
});
export type ToolTraceItem = z.infer<typeof ToolTraceItemSchema>;

export const AgentResponseStatusSchema = z.enum(["ok", "partial", "rate_limited", "error"]);
export type AgentResponseStatus = z.infer<typeof AgentResponseStatusSchema>;

export const AgentResponseSchema = z.object({
  requestId: z.string(),
  reply: z.string(),
  spokenSummary: z.string(),
  tripState: TripStateSchema,
  diff: z.array(TripDiffEntrySchema),
  toolTrace: z.array(ToolTraceItemSchema),
  followUpQuestions: z.array(z.string()).max(2),
  status: AgentResponseStatusSchema,
  warnings: z.array(z.string()),
});
export type AgentResponse = z.infer<typeof AgentResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
