import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { ApiError } from "../lib/apiError.js";

type RequestSchemas = {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
};

/**
 * Parse and replace request input with validated data.
 * Express 5 exposes req.query as a getter, so validated query/params are
 * stored on res.locals.validated for controllers to read.
 */
export function validate(schemas: RequestSchemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      } = {};

      if (schemas.params) {
        validated.params = schemas.params.parse(req.params);
      }

      if (schemas.query) {
        validated.query = schemas.query.parse(req.query);
      }

      if (schemas.body) {
        validated.body = schemas.body.parse(req.body);
        req.body = validated.body;
      }

      res.locals.validated = validated;
      next();
    } catch (error) {
      next(error instanceof ApiError ? error : error);
    }
  };
}
