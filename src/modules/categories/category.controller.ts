import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { toObjectId } from "../../lib/objectId.js";
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "./category.service.js";
import { toPublicCategory } from "./category.types.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.validation.js";

type Validated = {
  body?: unknown;
  query?: unknown;
  params?: unknown;
};

function getValidated(res: Response): Validated {
  return (res.locals.validated ?? {}) as Validated;
}

export async function getPublicCategories(_req: Request, res: Response) {
  const categories = await listCategories(false);
  sendSuccess(res, categories.map(toPublicCategory));
}

export async function getAdminCategories(_req: Request, res: Response) {
  const categories = await listCategories(true);
  sendSuccess(res, categories.map(toPublicCategory));
}

export async function postCategory(req: Request, res: Response) {
  const input = getValidated(res).body as CreateCategoryInput;
  const category = await createCategory(input);
  sendSuccess(res, { category: toPublicCategory(category) }, {
    status: 201,
    message: "Category created",
  });
}

export async function patchCategory(req: Request, res: Response) {
  const { params, body } = getValidated(res) as {
    params: { id: string };
    body: UpdateCategoryInput;
  };
  const category = await updateCategory(toObjectId(params.id, "category id"), body);
  sendSuccess(res, { category: toPublicCategory(category) }, { message: "Category updated" });
}

export async function removeCategory(req: Request, res: Response) {
  const { params } = getValidated(res) as { params: { id: string } };
  const deleted = await deleteCategory(toObjectId(params.id, "category id"));
  sendSuccess(res, { id: deleted._id.toHexString() }, { message: "Category deleted" });
}
