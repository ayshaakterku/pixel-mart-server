import { Router } from "express";
import { verifyAdmin, verifyToken } from "../../middlewares/verifyToken.js";
import { validate } from "../../middlewares/validate.js";
import {
  getAdminCategories,
  getPublicCategories,
  patchCategory,
  postCategory,
  removeCategory,
} from "./category.controller.js";
import {
  categoryIdParamsSchema,
  createCategorySchema,
  updateCategorySchema,
} from "./category.validation.js";

/** Public: active categories only (used by Explore filters and seller product forms). */
export const categoriesRouter = Router();
categoriesRouter.get("/", getPublicCategories);

/** Admin: full category management. */
export const adminCategoriesRouter = Router();
adminCategoriesRouter.use(verifyToken, verifyAdmin);
adminCategoriesRouter.get("/", getAdminCategories);
adminCategoriesRouter.post("/", validate({ body: createCategorySchema }), postCategory);
adminCategoriesRouter.patch(
  "/:id",
  validate({ params: categoryIdParamsSchema, body: updateCategorySchema }),
  patchCategory,
);
adminCategoriesRouter.delete(
  "/:id",
  validate({ params: categoryIdParamsSchema }),
  removeCategory,
);
