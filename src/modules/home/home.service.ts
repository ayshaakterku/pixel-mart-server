import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { listFeaturedCreators } from "../creators/creator.service.js";
import {
  categoryLookupStages,
  sellerLookupStages,
  toPublicProduct,
  type ProductWithRefs,
} from "../products/product.helpers.js";
import type { Product } from "../products/product.types.js";
import { listLatestReviews } from "../reviews/review.service.js";
import {
  FEATURED_LIMIT,
  FEATURED_POOL_LIMIT,
  selectDailyFeatured,
} from "./home.rotation.js";
import type { HomeOverview } from "./home.types.js";

const SECTION_LIMIT = 6;

type HomeFacets = {
  featuredPool: ProductWithRefs[];
  trending: ProductWithRefs[];
  recent: ProductWithRefs[];
  totals: Array<{ approvedProducts: number; totalSales: number }>;
};

function withProductRefs(sort: Document, limit: number = SECTION_LIMIT): Document[] {
  return [
    { $sort: sort },
    { $limit: limit },
    ...categoryLookupStages,
    ...sellerLookupStages,
  ];
}

/**
 * One aggregation for all storefront product shelves, plus aggregation-driven
 * creator and review data. Only approved products are ever included.
 *
 * Featured: the top approved products by rating, review count, sales and
 * recency form a pool; a UTC-day-seeded shuffle picks today's six from it so
 * the shelf rotates daily and stays stable for every visitor within the day.
 */
export async function getHomeOverview(): Promise<HomeOverview> {
  const db = await getDb();
  const products = db.collection<Product>("products");

  const [facets] = await products
    .aggregate<HomeFacets>([
      { $match: { status: "approved" } },
      {
        $facet: {
          featuredPool: withProductRefs(
            {
              ratingAvg: -1,
              ratingCount: -1,
              totalSales: -1,
              createdAt: -1,
              _id: 1,
            },
            FEATURED_POOL_LIMIT,
          ),
          trending: withProductRefs({ totalSales: -1, createdAt: -1, _id: 1 }),
          recent: withProductRefs({ createdAt: -1, _id: 1 }),
          totals: [
            {
              $group: {
                _id: null,
                approvedProducts: { $sum: 1 },
                totalSales: { $sum: { $ifNull: ["$totalSales", 0] } },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const featured = selectDailyFeatured(facets?.featuredPool ?? [], FEATURED_LIMIT);

  const [creators, reviews, activeCreators] = await Promise.all([
    listFeaturedCreators(4),
    listLatestReviews(4),
    db.collection("users").countDocuments({ role: "seller", status: "active" }),
  ]);

  return {
    featured: featured.map(toPublicProduct),
    trending: (facets?.trending ?? []).map(toPublicProduct),
    recent: (facets?.recent ?? []).map(toPublicProduct),
    creators,
    reviews,
    stats: {
      approvedProducts: facets?.totals[0]?.approvedProducts ?? 0,
      activeCreators,
      totalSales: facets?.totals[0]?.totalSales ?? 0,
    },
  };
}
