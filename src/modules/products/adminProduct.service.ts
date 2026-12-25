import { type Document, type ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { escapeRegex } from "../../lib/slugify.js";
import { removeProductFile } from "../../lib/storage.js";
import {
  categoryLookupStages,
  getRestoredProductStatus,
  sellerLookupStages,
  toAdminProduct,
  type ProductWithRefs,
} from "./product.helpers.js";
import type { AdminProduct, Product } from "./product.types.js";
import type { AdminProductsQuery } from "./product.validation.js";

async function productsCollection() {
  const db = await getDb();
  return db.collection<Product>("products");
}

async function hydrateAdminProduct(id: ObjectId): Promise<AdminProduct> {
  const collection = await productsCollection();
  const [doc] = await collection
    .aggregate<ProductWithRefs>([
      { $match: { _id: id } },
      ...categoryLookupStages,
      ...sellerLookupStages,
    ])
    .toArray();

  if (!doc) throw ApiError.notFound("Product not found");
  return toAdminProduct(doc);
}

export async function listAdminProducts(query: AdminProductsQuery): Promise<{
  items: AdminProduct[];
  total: number;
}> {
  const collection = await productsCollection();
  const pipeline: Document[] = [];

  if (query.status) {
    pipeline.push({ $match: { status: query.status } });
  }

  pipeline.push(...categoryLookupStages, ...sellerLookupStages);

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    pipeline.push({
      $match: {
        $or: [{ name: pattern }, { "sellerDoc.name": pattern }, { "sellerDoc.email": pattern }],
      },
    });
  }

  pipeline.push(
    { $sort: { createdAt: -1 } },
    {
      $facet: {
        items: [{ $skip: (query.page - 1) * query.limit }, { $limit: query.limit }],
        total: [{ $count: "count" }],
      },
    },
  );

  const [result] = await collection
    .aggregate<{ items: ProductWithRefs[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(toAdminProduct),
    total: result?.total[0]?.count ?? 0,
  };
}

export async function getAdminProductById(id: ObjectId): Promise<AdminProduct> {
  return hydrateAdminProduct(id);
}

export async function approveAdminProduct(
  id: ObjectId,
  adminId: string,
): Promise<AdminProduct> {
  const collection = await productsCollection();
  const now = new Date();

  const updated = await collection.findOneAndUpdate(
    { _id: id, status: { $in: ["pending", "rejected"] } },
    {
      $set: {
        status: "approved",
        rejectionReason: null,
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    const existing = await collection.findOne({ _id: id });
    if (!existing) throw ApiError.notFound("Product not found");
    if (existing.status === "archived") {
      throw ApiError.conflict("Archived products cannot be approved");
    }
    throw ApiError.conflict("This product is already approved");
  }

  return hydrateAdminProduct(id);
}

export async function rejectAdminProduct(
  id: ObjectId,
  adminId: string,
  reason: string,
): Promise<AdminProduct> {
  const collection = await productsCollection();
  const now = new Date();

  const updated = await collection.findOneAndUpdate(
    { _id: id, status: { $ne: "archived" } },
    {
      $set: {
        status: "rejected",
        rejectionReason: reason,
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (!updated) {
    const existing = await collection.findOne({ _id: id });
    if (!existing) throw ApiError.notFound("Product not found");
    throw ApiError.conflict("Archived products cannot be rejected");
  }

  return hydrateAdminProduct(id);
}

export async function archiveAdminProduct(
  id: ObjectId,
  adminId: string,
): Promise<AdminProduct> {
  const collection = await productsCollection();
  const existing = await collection.findOne({ _id: id });
  if (!existing) throw ApiError.notFound("Product not found");

  if (existing.status !== "archived") {
    const now = new Date();
    await collection.updateOne(
      { _id: id },
      {
        $set: {
          status: "archived",
          archivedFromStatus: existing.status,
          reviewedBy: adminId,
          reviewedAt: now,
          updatedAt: now,
        },
      },
    );
  }

  return hydrateAdminProduct(id);
}

export async function restoreAdminProduct(
  id: ObjectId,
  adminId: string,
): Promise<AdminProduct> {
  const collection = await productsCollection();
  const existing = await collection.findOne({ _id: id });
  if (!existing) throw ApiError.notFound("Product not found");
  if (existing.status !== "archived") {
    throw ApiError.conflict("This product is not archived");
  }

  const now = new Date();
  const nextStatus = getRestoredProductStatus(existing);
  const update: Partial<Product> = {
    status: nextStatus,
    archivedFromStatus: null,
    updatedAt: now,
  };

  if (nextStatus === "approved") {
    update.rejectionReason = null;
    update.reviewedBy = adminId;
    update.reviewedAt = now;
  } else if (nextStatus === "pending") {
    update.rejectionReason = null;
    update.reviewedBy = null;
    update.reviewedAt = null;
  }

  const result = await collection.updateOne(
    { _id: id, status: "archived" },
    { $set: update },
  );
  if (result.matchedCount === 0) {
    throw ApiError.conflict("This product is no longer archived");
  }

  return hydrateAdminProduct(id);
}

export async function deleteAdminProduct(id: ObjectId): Promise<{ id: string }> {
  const collection = await productsCollection();
  const existing = await collection.findOne({ _id: id });
  if (!existing) throw ApiError.notFound("Product not found");

  await collection.deleteOne({ _id: id });
  await removeProductFile(existing.fileKey);
  return { id: existing._id.toHexString() };
}
