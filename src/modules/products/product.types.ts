import type { ObjectId } from "mongodb";

export const PRODUCT_STATUSES = ["pending", "approved", "rejected", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
/** Statuses a product can return to when an archived listing is restored. */
export type ArchivedFromStatus = Exclude<ProductStatus, "archived">;

export const PRODUCT_FILE_TYPES = [
  "zip",
  "rar",
  "7z",
  "pdf",
  "fig",
  "sketch",
  "psd",
  "ai",
  "eps",
  "svg",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "pptx",
  "key",
  "docx",
  "xlsx",
  "mp4",
] as const;
export type ProductFileType = (typeof PRODUCT_FILE_TYPES)[number];

export const MAX_PRODUCT_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MIN_PRODUCT_PRICE_CENTS = 50; // $0.50 (Stripe minimum charge)
export const MAX_PRODUCT_PRICE_CENTS = 1_000_000; // $10,000.00

export const PRODUCT_SORTS = ["price_asc", "price_desc", "newest", "best_selling"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export type Product = {
  _id: ObjectId;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  categoryId: ObjectId;
  sellerId: string;
  thumbnail: string;
  previews: string[];
  /** Regular price in integer USD cents. */
  price: number;
  /** Discounted price in integer USD cents, or null when not discounted. */
  discountPrice: number | null;
  tags: string[];
  fileType: ProductFileType;
  /** Size of the private product file in bytes. */
  fileSize: number;
  /** Private Supabase Storage key. Never returned to clients. */
  fileKey: string;
  status: ProductStatus;
  /** Status the product had before it was archived, so it can be unarchived. */
  archivedFromStatus: ArchivedFromStatus | null;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  totalSales: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type CategoryRef = {
  id: string;
  name: string;
  slug: string;
};

export type PublicSellerRef = {
  id: string;
  name: string;
  image: string | null;
};

export type AdminSellerRef = {
  id: string;
  name: string;
  email: string;
  image: string | null;
};

export type SellerProduct = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: CategoryRef | null;
  thumbnail: string;
  previews: string[];
  price: number;
  discountPrice: number | null;
  tags: string[];
  fileType: ProductFileType;
  fileSize: number;
  status: ProductStatus;
  rejectionReason: string | null;
  totalSales: number;
  ratingAvg: number;
  ratingCount: number;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminProduct = SellerProduct & {
  seller: AdminSellerRef | null;
};

export type PublicProduct = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  category: CategoryRef | null;
  seller: PublicSellerRef | null;
  thumbnail: string;
  previews: string[];
  price: number;
  discountPrice: number | null;
  tags: string[];
  fileType: ProductFileType;
  fileSize: number;
  totalSales: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
};
