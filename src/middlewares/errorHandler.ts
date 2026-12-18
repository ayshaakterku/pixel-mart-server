import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { ApiError } from "../lib/apiError.js";
import { sendError } from "../lib/apiResponse.js";
import { isProduction } from "../config/env.js";

type ErrorWithCode = Error & {
  code?: string | number;
  keyValue?: Record<string, unknown>;
  status?: number;
};

function normalizeError(error: unknown): { status: number; message: string; errors?: unknown } {
  if (error instanceof ApiError) {
    return { status: error.statusCode, message: error.message, errors: error.errors };
  }

  if (error instanceof ZodError) {
    return {
      status: 400,
      message: "Validation failed",
      errors: error.issues.map((issue) => ({
        field: issue.path.join(".") || "(root)",
        message: issue.message,
      })),
    };
  }

  const candidate = error as ErrorWithCode | undefined;
  const status = candidate?.status;

  // MongoDB duplicate key
  if (candidate?.code === 11000) {
    return {
      status: 409,
      message: "A record with these details already exists",
      errors: candidate.keyValue,
    };
  }

  // Malformed JSON body from express.json()
  if (error instanceof SyntaxError && status === 400) {
    return { status: 400, message: "Malformed JSON payload" };
  }

  return {
    status: 500,
    message: "Something went wrong on the server",
    errors: isProduction ? undefined : candidate?.stack,
  };
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  const { status, message, errors } = normalizeError(error);

  if (status >= 500) {
    console.error("[error]", error);
  }

  if (res.headersSent) {
    return;
  }

  sendError(res, status, message, errors);
}
