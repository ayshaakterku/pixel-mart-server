import type { PublicCreator } from "../creators/creator.types.js";
import type { PublicProduct } from "../products/product.types.js";
import type { PublicReview } from "../reviews/review.types.js";

export type HomeStats = {
  approvedProducts: number;
  activeCreators: number;
  totalSales: number;
};

export type HomeOverview = {
  featured: PublicProduct[];
  trending: PublicProduct[];
  recent: PublicProduct[];
  creators: PublicCreator[];
  reviews: PublicReview[];
  stats: HomeStats;
};
