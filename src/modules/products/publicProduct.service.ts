import type { Document } from "mongodb";
import { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { isObjectIdString } from "../../lib/objectId.js";
import { findCategoryBySlug } from "../categories/category.service.js";
import {
  categoryLookupStages,
  sellerLookupStages,
  toPublicProduct,
  type ProductWithRefs,
} from "./product.helpers.js";
import type { Product, PublicProduct } from "./product.types.js";
import type { PublicProductsQuery } from "./product.validation.js";

async function productsCollection() {
  const db = await getDb();
  return db.collection<Product>("products");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Resolve active sellers whose display name matches the search term. */
async function findSellerIdsByName(term: string): Promise<string[]> {
  const db = await getDb();
  const sellers = await db
    .collection("users")
    .find(
      { role: "seller", status: "active", name: { $regex: escapeRegex(term), $options: "i" } },
      { projection: { _id: 1 } },
    )
    .limit(50)
    .toArray();

  return sellers.map((seller) => String(seller._id));
}

function sortStage(sort: PublicProductsQuery["sort"]): Document {
  switch (sort) {
    case "price_asc":
      return { $sort: { effectivePrice: 1, createdAt: -1 } };
    case "price_desc":
      return { $sort: { effectivePrice: -1, createdAt: -1 } };
    case "best_selling":
      return { $sort: { totalSales: -1, createdAt: -1 } };
    case "newest":
    default:
      return { $sort: { createdAt: -1 } };
  }
}

/**
 * Public storefront listing: only approved products, with server-side search,
 * filters, sorting and pagination combined in a single aggregation pipeline.
 */
export async function listPublicProducts(query: PublicProductsQuery): Promise<{
  items: PublicProduct[];
  total: number;
}> {
  let categoryId: ObjectId | null = null;
  if (query.category) {
    const category = await findCategoryBySlug(query.category);
    if (!category || !category.isActive) {
      return { items: [], total: 0 };
    }
    categoryId = category._id;
  }

  const firstMatch: Document = { status: "approved" };
  if (categoryId) firstMatch.categoryId = categoryId;
  if (query.q) {
    const sellerIds = await findSellerIdsByName(query.q);
    if (sellerIds.length > 0) {
      // Match product text (name, description, tags) or the creator's storefront name.
      firstMatch.$or = [{ $text: { $search: query.q } }, { sellerId: { $in: sellerIds } }];
    } else {
      firstMatch.$text = { $search: query.q };
    }
  }

  const pipeline: Document[] = [{ $match: firstMatch }];

  const hasPriceFilter = query.minPrice !== undefined || query.maxPrice !== undefined;
  const sortsByPrice = query.sort === "price_asc" || query.sort === "price_desc";
  const hasExtraFilter =
    hasPriceFilter || query.rating !== undefined || query.fileType !== undefined;

  if (hasPriceFilter || sortsByPrice) {
    pipeline.push({
      $addFields: { effectivePrice: { $ifNull: ["$discountPrice", "$price"] } },
    });
  }

  if (hasExtraFilter) {
    const filter: Document = {};
    if (hasPriceFilter) {
      const priceRange: Document = {};
      if (query.minPrice !== undefined) priceRange.$gte = query.minPrice;
      if (query.maxPrice !== undefined) priceRange.$lte = query.maxPrice;
      filter.effectivePrice = priceRange;
    }
    if (query.rating !== undefined) {
      filter.ratingAvg = { $gte: query.rating };
    }
    if (query.fileType !== undefined) {
      filter.fileType = query.fileType;
    }
    pipeline.push({ $match: filter });
  }

  pipeline.push({
    $facet: {
      items: [
        sortStage(query.sort),
        { $skip: (query.page - 1) * query.limit },
        { $limit: query.limit },
        ...categoryLookupStages,
        ...sellerLookupStages,
      ],
      total: [{ $count: "count" }],
    },
  });

  const collection = await productsCollection();
  const [result] = await collection
    .aggregate<{ items: ProductWithRefs[]; total: Array<{ count: number }> }>(pipeline)
    .toArray();

  return {
    items: (result?.items ?? []).map(toPublicProduct),
    total: result?.total[0]?.count ?? 0,
  };
}

/**
 * Public comparison: load up to three approved products by id, preserving the
 * requested order. Ids that are missing or not approved are reported back so
 * the client can explain why they were skipped.
 */
export async function comparePublicProducts(ids: string[]): Promise<{
  items: PublicProduct[];
  missingIds: string[];
}> {
  const uniqueIds = Array.from(new Set(ids.map((id) => id.toLowerCase())));
  if (uniqueIds.length === 0) return { items: [], missingIds: [] };

  const collection = await productsCollection();
  const docs = await collection
    .aggregate<ProductWithRefs>([
      {
        $match: {
          _id: { $in: uniqueIds.map((id) => new ObjectId(id)) },
          status: "approved",
        },
      },
      ...categoryLookupStages,
      ...sellerLookupStages,
    ])
    .toArray();

  const byId = new Map(docs.map((doc) => [doc._id.toHexString(), toPublicProduct(doc)]));
  const items: PublicProduct[] = [];
  const missingIds: string[] = [];

  for (const id of uniqueIds) {
    const product = byId.get(id);
    if (product) items.push(product);
    else missingIds.push(id);
  }

  return { items, missingIds };
}

/** Public product details by Mongo id or slug. Only approved products are visible. */
export async function getPublicProductByIdOrSlug(identifier: string): Promise<PublicProduct> {
  const filter: Document = isObjectIdString(identifier)
    ? { _id: new ObjectId(identifier), status: "approved" }
    : { slug: identifier.toLowerCase(), status: "approved" };

  const collection = await productsCollection();
  const [doc] = await collection
    .aggregate<ProductWithRefs>([
      { $match: filter },
      { $limit: 1 },
      ...categoryLookupStages,
      ...sellerLookupStages,
    ])
    .toArray();

  if (!doc) throw ApiError.notFound("Product not found");
  return toPublicProduct(doc);
}
