import type { PublicProduct } from "../products/product.types.js";

export type PublicCreator = {
  id: string;
  name: string;
  image: string | null;
  bio: string | null;
  publishedCount: number;
  joinedAt: string;
};

export type PublicCreatorProfile = {
  creator: PublicCreator;
  products: PublicProduct[];
};
