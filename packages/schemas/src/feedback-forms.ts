import { z } from "zod";

// In-app feedback and Roma answer ratings (14.0d), shared by web and mobile. Mirrors migration
// 20261204120000_feedback.sql; the database checks everything again.

export const FEEDBACK_KINDS = ["bug", "idea", "praise", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_KIND_OPTIONS: readonly { value: FeedbackKind; label: string }[] = [
  { value: "bug", label: "Bug" },
  { value: "idea", label: "Idea" },
  { value: "praise", label: "Praise" },
  { value: "other", label: "Other" },
];

export const FEEDBACK_MAX_CHARS = 1000;
export const ROMA_COMMENT_MAX_CHARS = 300;

export const APP_PLATFORMS = ["web", "android", "ios"] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];

/** Same rule as the database (feedback_app_version): no free text in a version. */
export const appVersionSchema = z.string().regex(/^[0-9A-Za-z.+-]{1,32}$/);

const text = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim());

/** Raw form strings → a feedback row. Rating "" means none. */
export const feedbackFormSchema = z.object({
  kind: text.pipe(z.enum(FEEDBACK_KINDS, { message: "Choose what this is about" })),
  rating: text.pipe(
    z
      .string()
      .regex(/^[1-5]?$/, "Choose 1 to 5 stars")
      .transform((v) => (v === "" ? null : Number(v))),
  ),
  message: text.pipe(
    z
      .string()
      .min(1, "Write a few words")
      .max(FEEDBACK_MAX_CHARS, "Keep it under 1,000 characters"),
  ),
});
export type FeedbackForm = z.output<typeof feedbackFormSchema>;

export const ROMA_RATINGS = ["up", "down"] as const;
export type RomaRating = (typeof ROMA_RATINGS)[number];

export const ROMA_DOWN_REASONS = ["wrong_numbers", "not_helpful", "too_long", "other"] as const;
export type RomaDownReason = (typeof ROMA_DOWN_REASONS)[number];

export const ROMA_DOWN_REASON_OPTIONS: readonly { value: RomaDownReason; label: string }[] = [
  { value: "wrong_numbers", label: "Wrong numbers" },
  { value: "not_helpful", label: "Not helpful" },
  { value: "too_long", label: "Too long" },
  { value: "other", label: "Other" },
];

export const ROMA_SHARE_LABEL = "Share this answer with the builder";
export const ROMA_SHARE_NOTE = "Only this question and answer are shared, nothing else.";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

/** A rating of one Roma answer. Reason, comment and sharing only go with 👎. */
export const romaRatingSchema = z
  .object({
    messageId: uuid,
    rating: z.enum(ROMA_RATINGS),
    reason: z.enum(ROMA_DOWN_REASONS).nullable().default(null),
    comment: text.pipe(
      z
        .string()
        .max(ROMA_COMMENT_MAX_CHARS, `Keep it under ${ROMA_COMMENT_MAX_CHARS} characters`)
        .transform((v) => (v === "" ? null : v)),
    ),
    share: z.boolean().default(false),
  })
  .transform((v) => (v.rating === "up" ? { ...v, reason: null, comment: null, share: false } : v));
export type RomaRatingInput = z.input<typeof romaRatingSchema>;
