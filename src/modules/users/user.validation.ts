import { z } from "zod";

export const updateMeSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(60, "Name must be at most 60 characters")
      .optional(),
    image: z
      .string()
      .trim()
      .max(500)
      .refine(
        (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
        "Image must be a valid http(s) URL",
      )
      .optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine(
        (value) => value === "" || /^[+0-9()\-.\s]{6,30}$/.test(value),
        "Enter a valid phone number",
      )
      .optional(),
    bio: z
      .string()
      .trim()
      .max(500, "Bio must be at most 500 characters")
      .optional(),
  })
  // Strict: role, status, email, wishlist etc. are rejected, never silently accepted.
  .strict();

export type UpdateMeInput = z.infer<typeof updateMeSchema>;
