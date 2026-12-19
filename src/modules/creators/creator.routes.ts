import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import { getCreator } from "./creator.controller.js";
import { creatorParamsSchema } from "./creator.validation.js";

/** Public creator profiles (active sellers only). */
export const creatorsRouter = Router();
creatorsRouter.get("/:id", validate({ params: creatorParamsSchema }), getCreator);
