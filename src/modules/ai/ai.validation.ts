import { z } from "zod";

export const recommendQuerySchema = z
  .object({
    query: z
      .string()
      .trim()
      .min(5, "Describe what you need in at least 5 characters")
      .max(400, "Keep your request under 400 characters"),
  })
  .strict();

export type RecommendInput = z.infer<typeof recommendQuerySchema>;
