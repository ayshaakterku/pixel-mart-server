import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import {
  addToWishlist,
  getWishlist,
  removeFromWishlist,
} from "./wishlist.service.js";
import type { WishlistProductInput } from "./wishlist.validation.js";

type Validated = {
  params?: { productId?: string };
};

/** GET /api/wishlist — the signed-in buyer's saved approved products. */
export async function getMyWishlist(req: Request, res: Response) {
  const data = await getWishlist(req.user!.id);
  sendSuccess(res, data, {
    message:
      data.items.length === 0
        ? "Your wishlist is empty"
        : "Wishlist loaded",
  });
}

/** POST /api/wishlist — save an approved product. */
export async function postWishlistProduct(req: Request, res: Response) {
  const { productId } = req.body as WishlistProductInput;
  const data = await addToWishlist(req.user!.id, productId);
  sendSuccess(res, data, {
    status: data.added ? 201 : 200,
    message: data.added ? "Saved to your wishlist" : "Already in your wishlist",
  });
}

/** DELETE /api/wishlist/:productId — remove a saved product. */
export async function deleteWishlistProduct(req: Request, res: Response) {
  const { params } = (res.locals.validated ?? {}) as Validated;
  const data = await removeFromWishlist(req.user!.id, params?.productId ?? "");
  sendSuccess(res, data, {
    message: data.removed ? "Removed from your wishlist" : "Product was not in your wishlist",
  });
}
