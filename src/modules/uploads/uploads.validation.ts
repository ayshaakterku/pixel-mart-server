import { z } from "zod";
import {
  MAX_PRODUCT_FILE_BYTES,
  PRODUCT_FILE_TYPES,
} from "../products/product.types.js";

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

const allowedFileTypesMessage = `Unsupported file type. Allowed: ${PRODUCT_FILE_TYPES.join(", ")}`;

export const productFileSignSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1, "File name is required")
      .max(180, "File name is too long")
      .refine((value) => {
        const dotIndex = value.lastIndexOf(".");
        if (dotIndex <= 0 || dotIndex === value.length - 1) return false;
        const extension = value.slice(dotIndex + 1).toLowerCase();
        return (PRODUCT_FILE_TYPES as readonly string[]).includes(extension);
      }, allowedFileTypesMessage),
    fileSize: z
      .number()
      .int("File size must be a whole number of bytes")
      .positive("File size must be greater than zero")
      .max(MAX_PRODUCT_FILE_BYTES, "Product file must be 100 MB or smaller"),
  })
  .strict();

export type ProductFileSignInput = z.infer<typeof productFileSignSchema>;
