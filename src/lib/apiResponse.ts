import type { Response } from "express";

export type PaginationMeta = {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

type SuccessOptions = {
  status?: number;
  message?: string;
  meta?: PaginationMeta | Record<string, unknown>;
};

export function sendSuccess<T>(res: Response, data: T, options: SuccessOptions = {}) {
  const { status = 200, message = "Success", meta } = options;
  return res.status(status).json({
    success: true,
    message,
    data,
    ...(meta ? { meta } : {}),
  });
}

export function sendError(
  res: Response,
  status: number,
  message: string,
  errors?: unknown,
) {
  return res.status(status).json({
    success: false,
    message,
    ...(errors !== undefined ? { errors } : {}),
  });
}

export function buildPaginationMeta(total: number, page: number, limit: number): PaginationMeta {
  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
