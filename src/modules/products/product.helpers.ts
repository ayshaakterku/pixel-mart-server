import type {
  AdminProduct,
  ArchivedFromStatus,
  CategoryRef,
  Product,
  PublicProduct,
  PublicSellerRef,
  SellerProduct,
} from "./product.types.js";

export type CategoryDoc = {
  _id: unknown;
  name: string;
  slug: string;
};

export type SellerDoc = {
  _id: unknown;
  name?: string;
  email?: string;
  image?: string | null;
};

export type ProductWithRefs = Product & {
  categoryDoc?: CategoryDoc | null;
  sellerDoc?: SellerDoc | null;
};

function toCategoryRef(doc: ProductWithRefs): CategoryRef | null {
  const category = doc.categoryDoc;
  if (!category || category._id == null) return null;
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
  };
}

function toPublicSellerRef(doc: ProductWithRefs): PublicSellerRef | null {
  const seller = doc.sellerDoc;
  if (!seller || seller._id == null) return null;
  return {
    id: String(seller._id),
    name: seller.name ?? "PixelMart Creator",
    image: seller.image ?? null,
  };
}

function baseProductFields(doc: Product) {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    slug: doc.slug,
    shortDescription: doc.shortDescription,
    description: doc.description,
    thumbnail: doc.thumbnail,
    previews: doc.previews ?? [],
    price: doc.price,
    discountPrice: doc.discountPrice ?? null,
    tags: doc.tags ?? [],
    fileType: doc.fileType,
    fileSize: doc.fileSize,
    totalSales: doc.totalSales ?? 0,
    ratingAvg: doc.ratingAvg ?? 0,
    ratingCount: doc.ratingCount ?? 0,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export function toSellerProduct(doc: ProductWithRefs): SellerProduct {
  return {
    ...baseProductFields(doc),
    category: toCategoryRef(doc),
    status: doc.status,
    rejectionReason: doc.rejectionReason ?? null,
    reviewedAt: doc.reviewedAt ? doc.reviewedAt.toISOString() : null,
  };
}

export function toAdminProduct(doc: ProductWithRefs): AdminProduct {
  const sellerDoc = doc.sellerDoc;
  return {
    ...toSellerProduct(doc),
    seller:
      sellerDoc && sellerDoc._id != null
        ? {
            id: String(sellerDoc._id),
            name: sellerDoc.name ?? "Unknown seller",
            email: sellerDoc.email ?? "",
            image: sellerDoc.image ?? null,
          }
        : null,
  };
}

export function toPublicProduct(doc: ProductWithRefs): PublicProduct {
  return {
    ...baseProductFields(doc),
    category: toCategoryRef(doc),
    seller: toPublicSellerRef(doc),
  };
}

/**
 * Decide which status an archived product returns to when unarchived.
 * Archived listings created before `archivedFromStatus` existed fall back to
 * pending review. A rejected product without a reason also returns to pending.
 */
export function getRestoredProductStatus(
  product: Pick<Product, "archivedFromStatus" | "rejectionReason">,
): ArchivedFromStatus {
  const prior = product.archivedFromStatus;
  if (prior === "approved" || prior === "pending") return prior;
  if (prior === "rejected" && product.rejectionReason) return "rejected";
  return "pending";
}

export const categoryLookupStages = [
  {
    $lookup: {
      from: "categories",
      localField: "categoryId",
      foreignField: "_id",
      as: "categoryDoc",
    },
  },
  { $unwind: { path: "$categoryDoc", preserveNullAndEmptyArrays: true } },
];

export const sellerLookupStages = [
  {
    $lookup: {
      from: "users",
      localField: "sellerId",
      foreignField: "_id",
      as: "sellerDoc",
    },
  },
  { $unwind: { path: "$sellerDoc", preserveNullAndEmptyArrays: true } },
];

/** Validate that a storage key belongs to this seller's products folder. */
export function isSellerFileKey(fileKey: string, sellerId: string): boolean {
  const prefix = `products/${sellerId}/`;
  if (!fileKey.startsWith(prefix)) return false;
  const remainder = fileKey.slice(prefix.length);
  return (
    remainder.length > 0 &&
    !remainder.includes("/") &&
    !remainder.includes("..") &&
    /^[A-Za-z0-9._-]+$/.test(remainder)
  );
}

export function fileExtension(fileKey: string): string | null {
  const match = /\.([A-Za-z0-9]+)$/.exec(fileKey);
  return match?.[1]?.toLowerCase() ?? null;
}
