import { ObjectId } from "mongodb";
import { ApiError } from "./apiError.js";

export const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

export function isObjectIdString(value: string): boolean {
  return OBJECT_ID_PATTERN.test(value);
}

/** Parse a Mongo ObjectId or throw a 400 ApiError with a clear message. */
export function toObjectId(value: string, label = "id"): ObjectId {
  if (!OBJECT_ID_PATTERN.test(value)) {
    throw ApiError.badRequest(`Invalid ${label}`);
  }
  return new ObjectId(value);
}
