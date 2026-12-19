import { z } from "zod";

export const creatorParamsSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid creator id"),
});

export type CreatorParams = z.infer<typeof creatorParamsSchema>;
