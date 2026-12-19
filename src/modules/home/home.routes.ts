import { Router } from "express";
import { getHome } from "./home.controller.js";

/** Public Home page overview: featured, trending, recent, creators, reviews. */
export const homeRouter = Router();
homeRouter.get("/", getHome);
