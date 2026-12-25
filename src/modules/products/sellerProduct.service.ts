import { ObjectId, type Collection, type Document, type Filter } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { toObjectId } from "../../lib/objectId.js";
import { escapeRegex, slugify } from "../../lib/slugify.js";
import { getProductFileInfo, removeProductFile } from "../../lib/storage.js";
import { findCategoryById } from "../categories/category.service.js";
import {
  categoryLookupStages,
  fileExtension,
  getRestoredProductStatus,
  isSellerFileKey,
  toSellerProduct,
  type ProductWithRefs,
} from "./product.helpers.js";
import {
  MAX_PRODUCT_FILE_BYTES,
  PRODUCT_FILE_TYPES,
  type Product,
  type ProductFileType,
  type SellerProduct,
} from "./product.types.js";
import type {
  CreateProductInput,
  SellerProductsQuery,
  UpdateProductInput,
} from "./product.validation.js";

const PRODUCTS_COLLECTION = "products";

async function productsCollection(): Promise<Collection<Product>> {
  const db = await getDb();
  return db.collection<Product>(PRODUCTS_COLLECTION);
}

async function generateUniqueSlug(name: string, excludeId?: ObjectId): Promise<string> {
  const collection = await productsCollection();
  const base = slugify(name, 70);

  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    const filter: Filter<Product> = { slug: candidate };
    if (excludeId) filter._id = { $ne: excludeId };
    const exists = await collection.findOne(filter, { projection: { _id: 1 } });
    if (!exists) return candidate;
  }

  return `${base}-${Date.now().toString(36)}`;
}

async function assertActiveCategory(categoryId: ObjectId): Promise<void> {
  const category = await findCategoryById(categoryId);
  if (!category) throw ApiError.badRequest("Selected category does not exist");
  if (!category.isActive) throw ApiError.badRequest("Selected category is not active");
}

/**
 * Verify that a seller attached a file they actually uploaded to their own
 * folder in private storage. The stored size/type come from the storage
 * metadata when available, so the client cannot spoof file facts.
 */
async function verifyUploadedFile(
  sellerId: string,
  input: { fileKey: string; fileType?: string; fileSize?: number },
): Promise<{ fileType: ProductFileType; fileSize: number }> {
  if (!isSellerFileKey(input.fileKey, sellerId)) {
    throw ApiError.forbidden("You can only attach files uploaded to your own product folder");
  }

  const ext = fileExtension(input.fileKey);
  if (!ext || !PRODUCT_FILE_TYPES.includes(ext as ProductFileType)) {
    throw ApiError.badRequest("Unsupported product file type");
  }
  if (input.fileType !== undefined && input.fileType !== ext) {
    throw ApiError.badRequest("File type does not match the uploaded file");
  }

  const info = await getProductFileInfo(input.fileKey);
  if (!info) {
    throw ApiError.badRequest("Uploaded file was not found in storage. Upload it again.");
  }

  const size = info.size ?? input.fileSize;
  if (size === null || size === undefined || size <= 0) {
    throw ApiError.badRequest("File size could not be determined. Upload the file again.");
  }
  if (size > MAX_PRODUCT_FILE_BYTES) {
    throw ApiError.badRequest("Product file must be 100 MB or smaller");
  }

  return { fileType: ext as ProductFileType, fileSize: size };
}

async function aggregateSellerProduct(id: ObjectId): Promise<ProductWithRefs | null> {
  const collection = await productsCollection();
  const [doc] = await collection
    .aggregate<ProductWithRefs>([{ $match: { _id: id } }, ...categoryLookupStages])
    .toArray();
  return doc ?? null;
}

async function loadOwnedProduct(
  sellerId: string,
  id: ObjectId,
): Promise<Product> {
  const collection = await productsCollection();
  const product = await collection.findOne({ _id: id });
  if (!product) throw ApiError.notFound("Product not found");
  if (product.sellerId !== sellerId) {
    throw ApiError.forbidden("You can only access your own products");
  }
  return product;
}

export async function getSellerProductById(
  sellerId: string,
  id: ObjectId,
): Promise<SellerProduct> {
  const product = await loadOwnedProduct(sellerId, id);
  const hydrated = await aggregateSellerProduct(product._id);
  if (!hydrated) throw ApiError.notFound("Product not found");
  return toSellerProduct(hydrated);
}

export async function listSellerProducts(
  sellerId: string,
  query: SellerProductsQuery,
): Promise<{ items: SellerProduct[]; total: number }> {
  const collection = await productsCollection();
  const match: Filter<Product> = { sellerId };
  if (query.status) match.status = query.status;
  if (query.q) match.name = { $regex: escapeRegex(query.q), $options: "i" };

  const pipeline: Document[] = [
    { $match: match },
    { $sort: { createdAt: -1 } },
    ...categoryLookupStages,
    {
      $facet: {
        items: [{ $skip: (query.page - 1) * query.limit }, { $limit: query.limit }],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await collection
    .aggregate<{ items: ProductWithRefs[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(toSellerProduct),
    total: result?.total[0]?.count ?? 0,
  };
}

export async function createSellerProduct(
  sellerId: string,
  input: CreateProductInput,
): Promise<SellerProduct> {
  const collection = await productsCollection();
  const categoryId = toObjectId(input.categoryId, "category id");
  await assertActiveCategory(categoryId);
  const file = await verifyUploadedFile(sellerId, {
    fileKey: input.fileKey,
    fileType: input.fileType,
    fileSize: input.fileSize,
  });

  const now = new Date();
  const product: Product = {
    _id: new ObjectId(),
    name: input.name,
    slug: await generateUniqueSlug(input.name),
    shortDescription: input.shortDescription,
    description: input.description,
    categoryId,
    sellerId,
    thumbnail: input.thumbnail,
    previews: input.previews,
    price: input.price,
    discountPrice: input.discountPrice,
    tags: input.tags,
    fileType: file.fileType,
    fileSize: file.fileSize,
    fileKey: input.fileKey,
    status: "pending",
    archivedFromStatus: null,
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    totalSales: 0,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  await collection.insertOne(product);

  const created = await aggregateSellerProduct(product._id);
  if (!created) throw new ApiError(500, "Could not load the saved product");
  return toSellerProduct(created);
}

export async function updateSellerProduct(
  sellerId: string,
  id: ObjectId,
  input: UpdateProductInput,
): Promise<{ product: SellerProduct; resubmitted: boolean }> {
  const collection = await productsCollection();
  const existing = await loadOwnedProduct(sellerId, id);

  if (existing.status === "archived") {
    throw ApiError.conflict("Archived products cannot be edited");
  }

  if (input.fileKey === undefined && (input.fileType !== undefined || input.fileSize !== undefined)) {
    throw ApiError.badRequest("Upload a new product file to change its type or size");
  }

  const update: Partial<Product> = {};
  let changed = false;
  let oldFileKeyToRemove: string | null = null;

  if (input.name !== undefined && input.name !== existing.name) {
    update.name = input.name;
    changed = true;
  }
  if (input.categoryId !== undefined) {
    const categoryId = toObjectId(input.categoryId, "category id");
    if (!categoryId.equals(existing.categoryId)) {
      await assertActiveCategory(categoryId);
      update.categoryId = categoryId;
      changed = true;
    }
  }
  if (
    input.shortDescription !== undefined &&
    input.shortDescription !== existing.shortDescription
  ) {
    update.shortDescription = input.shortDescription;
    changed = true;
  }
  if (input.description !== undefined && input.description !== existing.description) {
    update.description = input.description;
    changed = true;
  }
  if (input.thumbnail !== undefined && input.thumbnail !== existing.thumbnail) {
    update.thumbnail = input.thumbnail;
    changed = true;
  }
  if (input.previews !== undefined && JSON.stringify(input.previews) !== JSON.stringify(existing.previews)) {
    update.previews = input.previews;
    changed = true;
  }
  if (input.price !== undefined && input.price !== existing.price) {
    update.price = input.price;
    changed = true;
  }
  if (
    input.discountPrice !== undefined &&
    input.discountPrice !== existing.discountPrice
  ) {
    update.discountPrice = input.discountPrice;
    changed = true;
  }
  if (input.tags !== undefined && JSON.stringify(input.tags) !== JSON.stringify(existing.tags)) {
    update.tags = input.tags;
    changed = true;
  }
  if (input.fileKey !== undefined && input.fileKey !== existing.fileKey) {
    const file = await verifyUploadedFile(sellerId, {
      fileKey: input.fileKey,
      fileType: input.fileType,
      fileSize: input.fileSize,
    });
    update.fileKey = input.fileKey;
    update.fileType = file.fileType;
    update.fileSize = file.fileSize;
    oldFileKeyToRemove = existing.fileKey;
    changed = true;
  }

  const nextPrice = update.price ?? existing.price;
  const nextDiscount =
    update.discountPrice !== undefined ? update.discountPrice : existing.discountPrice;
  if (nextDiscount !== null && nextDiscount >= nextPrice) {
    throw ApiError.badRequest("Discount price must be lower than the regular price");
  }

  if (!changed) {
    const hydrated = await aggregateSellerProduct(existing._id);
    if (!hydrated) throw ApiError.notFound("Product not found");
    return { product: toSellerProduct(hydrated), resubmitted: false };
  }

  update.updatedAt = new Date();
  if (update.name) {
    update.slug = await generateUniqueSlug(update.name, existing._id);
  }

  // Edited approved or rejected products re-enter moderation.
  const resubmitted = existing.status === "approved" || existing.status === "rejected";
  if (resubmitted) {
    update.status = "pending";
    update.rejectionReason = null;
    update.reviewedBy = null;
    update.reviewedAt = null;
  }

  await collection.updateOne({ _id: existing._id }, { $set: update });

  if (oldFileKeyToRemove) {
    await removeProductFile(oldFileKeyToRemove);
  }

  const updated = await aggregateSellerProduct(existing._id);
  if (!updated) throw ApiError.notFound("Product not found");
  return { product: toSellerProduct(updated), resubmitted };
}

export async function archiveSellerProduct(
  sellerId: string,
  id: ObjectId,
): Promise<SellerProduct> {
  const collection = await productsCollection();
  const existing = await loadOwnedProduct(sellerId, id);

  if (existing.status !== "archived") {
    await collection.updateOne(
      { _id: existing._id },
      {
        $set: {
          status: "archived",
          archivedFromStatus: existing.status,
          updatedAt: new Date(),
        },
      },
    );
  }

  const updated = await aggregateSellerProduct(existing._id);
  if (!updated) throw ApiError.notFound("Product not found");
  return toSellerProduct(updated);
}

export async function restoreSellerProduct(
  sellerId: string,
  id: ObjectId,
): Promise<SellerProduct> {
  const collection = await productsCollection();
  const existing = await loadOwnedProduct(sellerId, id);

  if (existing.status !== "archived") {
    throw ApiError.conflict("This product is not archived");
  }

  const result = await collection.updateOne(
    { _id: existing._id, status: "archived" },
    {
      $set: {
        status: getRestoredProductStatus(existing),
        archivedFromStatus: null,
        updatedAt: new Date(),
      },
    },
  );

  if (result.matchedCount === 0) {
    throw ApiError.conflict("This product is no longer archived");
  }

  const updated = await aggregateSellerProduct(existing._id);
  if (!updated) throw ApiError.notFound("Product not found");
  return toSellerProduct(updated);
}

export async function deleteSellerProduct(
  sellerId: string,
  id: ObjectId,
): Promise<{ id: string }> {
  const collection = await productsCollection();
  const existing = await loadOwnedProduct(sellerId, id);

  if (existing.totalSales > 0) {
    throw ApiError.conflict(
      "Products with sales can only be archived to preserve order history.",
    );
  }

  await collection.deleteOne({ _id: existing._id });
  await removeProductFile(existing.fileKey);
  return { id: existing._id.toHexString() };
}
