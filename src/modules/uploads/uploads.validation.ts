import { z } from "zod";

const DATA_URL_PATTERN =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

export const imageUploadSchema = z
  .object({
    image: z
      .string()
      .min(32, "Image data is required")
      .max(6_000_000, "Image is too large (max 4 MB)")
      .refine((value) => DATA_URL_PATTERN.test(value), "Only PNG, JPEG, WebP or GIF images are allowed"),
  })
  .strict();

export type ImageUploadInput = z.infer<typeof imageUploadSchema>;
