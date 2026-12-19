import type { Request, Response } from "express";
import { sendSuccess } from "../../lib/apiResponse.js";
import { getAiRecommendations } from "./ai.service.js";
import type { RecommendInput } from "./ai.validation.js";

/** POST /api/ai/recommend — shortlist approved products and rank them with the LLM. */
export async function postAiRecommend(req: Request, res: Response) {
  const { query } = req.body as RecommendInput;
  const data = await getAiRecommendations(query);
  sendSuccess(res, data, {
    message:
      data.recommendations.length > 0
        ? "Recommendations ready"
        : "No strong match found for that request",
  });
}
