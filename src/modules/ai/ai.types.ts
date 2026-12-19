import type { PublicProduct } from "../products/product.types.js";

export type AiRecommendation = {
  product: PublicProduct;
  reason: string;
  matchScore: number | null;
};

export type AiRecommendResponse = {
  query: string;
  summary: string | null;
  recommendations: AiRecommendation[];
  /** Number of approved products the model was allowed to choose from. */
  shortlistSize: number;
};
