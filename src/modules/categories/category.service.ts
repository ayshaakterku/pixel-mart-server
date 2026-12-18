import { ObjectId, type Collection } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../lib/apiError.js";
import { slugify } from "../../lib/slugify.js";
import type { Category } from "./category.types.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.validation.js";

const CATEGORIES_COLLECTION = "categories";

async function categoriesCollection(): Promise<Collection<Category>> {
  const db = await getDb();
  return db.collection<Category>(CATEGORIES_COLLECTION);
}

export async function listCategories(includeInactive = false): Promise<Category[]> {
  const collection = await categoriesCollection();
  return collection
    .find(includeInactive ? {} : { isActive: true })
    .sort({ name: 1 })
    .toArray();
}

export async function findCategoryById(id: ObjectId): Promise<Category | null> {
  const collection = await categoriesCollection();
  return collection.findOne({ _id: id });
}

export async function findCategoryBySlug(slug: string): Promise<Category | null> {
  const collection = await categoriesCollection();
  return collection.findOne({ slug });
}

async function assertSlugAvailable(slug: string, excludeId?: ObjectId): Promise<void> {
  const existing = await findCategoryBySlug(slug);
  if (existing && (!excludeId || !existing._id.equals(excludeId))) {
    throw ApiError.conflict(`A category with the slug "${slug}" already exists`);
  }
}

export async function createCategory(input: CreateCategoryInput): Promise<Category> {
  const collection = await categoriesCollection();
  const slug = input.slug ?? slugify(input.name);
  await assertSlugAvailable(slug);

  const now = new Date();
  const category: Category = {
    _id: new ObjectId(),
    name: input.name,
    slug,
    isActive: input.isActive,
    createdAt: now,
    updatedAt: now,
  };

  await collection.insertOne(category);
  return category;
}

export async function updateCategory(
  id: ObjectId,
  input: UpdateCategoryInput,
): Promise<Category> {
  const collection = await categoriesCollection();
  const existing = await findCategoryById(id);
  if (!existing) throw ApiError.notFound("Category not found");

  const update: Partial<Category> = { updatedAt: new Date() };
  if (input.name !== undefined) update.name = input.name;
  if (input.slug !== undefined && input.slug !== existing.slug) {
    await assertSlugAvailable(input.slug, id);
    update.slug = input.slug;
  }
  if (input.isActive !== undefined) update.isActive = input.isActive;

  const updated = await collection.findOneAndUpdate(
    { _id: id },
    { $set: update },
    { returnDocument: "after" },
  );
  if (!updated) throw ApiError.notFound("Category not found");
  return updated;
}

export async function deleteCategory(id: ObjectId): Promise<Category> {
  const collection = await categoriesCollection();
  const existing = await findCategoryById(id);
  if (!existing) throw ApiError.notFound("Category not found");

  const db = await getDb();
  const productCount = await db.collection("products").countDocuments({ categoryId: id });
  if (productCount > 0) {
    throw ApiError.conflict(
      `This category is used by ${productCount} product${productCount === 1 ? "" : "s"}. Deactivate it instead of deleting.`,
    );
  }

  await collection.deleteOne({ _id: id });
  return existing;
}
