import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../lib/apiError.js";
import { escapeRegex } from "../../lib/slugify.js";
import {
  categoryLookupStages,
  sellerLookupStages,
  toPublicProduct,
  type ProductWithRefs,
} from "../products/product.helpers.js";
import type { Product, PublicProduct } from "../products/product.types.js";
import {
  extractAssistantContent,
  parseAiRecommendations,
  type ParsedAiResult,
} from "./ai.parser.js";
import type { AiRecommendation, AiRecommendResponse } from "./ai.types.js";

export const SHORTLIST_LIMIT = 20;
export const AI_TIMEOUT_MS = 15_000;

const MAX_KEYWORDS = 12;

/**
 * Words that add no product-matching signal in a shopper's natural-language
 * request. Kept deliberately small so style words like "modern" still count.
 */
const STOPWORDS = new Set([
  "a",
  "about",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "best",
  "build",
  "building",
  "but",
  "by",
  "can",
  "could",
  "create",
  "did",
  "do",
  "does",
  "find",
  "for",
  "from",
  "get",
  "good",
  "had",
  "has",
  "have",
  "help",
  "her",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "look",
  "looking",
  "made",
  "make",
  "me",
  "more",
  "most",
  "much",
  "my",
  "need",
  "needed",
  "needing",
  "of",
  "on",
  "one",
  "or",
  "our",
  "out",
  "please",
  "really",
  "should",
  "similar",
  "so",
  "some",
  "something",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "to",
  "too",
  "up",
  "us",
  "use",
  "used",
  "very",
  "want",
  "wanted",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

/**
 * Turn a natural-language request into unique search keywords for the
 * MongoDB shortlist aggregation.
 */
export function extractKeywords(query: string): string[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));

  return Array.from(new Set(tokens)).slice(0, MAX_KEYWORDS);
}

function keywordWeight(field: string, keyword: string, weight: number): Document {
  return {
    $multiply: [
      {
        $cond: [
          {
            $regexMatch: {
              input: field,
              regex: escapeRegex(keyword),
              options: "i",
            },
          },
          1,
          0,
        ],
      },
      weight,
    ],
  };
}

/**
 * All-approved-products aggregation that scores listings against the request
 * keywords (name, tags, category, seller, descriptions) and blends in rating
 * and sales quality so there is always a useful shortlist to rank.
 */
export function buildShortlistPipeline(keywords: string[]): Document[] {
  const keywordExpressions: Document[] = [];
  for (const keyword of keywords) {
    keywordExpressions.push(
      keywordWeight("$searchName", keyword, 8),
      keywordWeight("$searchTags", keyword, 6),
      keywordWeight("$searchCategory", keyword, 4),
      keywordWeight("$searchSeller", keyword, 3),
      keywordWeight("$searchShort", keyword, 2),
      keywordWeight("$searchDescription", keyword, 1),
    );
  }

  return [
    { $match: { status: "approved" } },
    ...categoryLookupStages,
    ...sellerLookupStages,
    {
      $addFields: {
        searchName: { $ifNull: ["$name", ""] },
        searchTags: {
          $reduce: {
            input: { $ifNull: ["$tags", []] },
            initialValue: "",
            in: {
              $concat: ["$$value", " ", { $ifNull: ["$$this", ""] }],
            },
          },
        },
        searchCategory: { $ifNull: ["$categoryDoc.name", ""] },
        searchSeller: { $ifNull: ["$sellerDoc.name", ""] },
        searchShort: { $ifNull: ["$shortDescription", ""] },
        searchDescription: { $ifNull: ["$description", ""] },
      },
    },
    {
      $addFields: {
        relevanceScore:
          keywordExpressions.length > 0 ? { $add: keywordExpressions } : 0,
      },
    },
    {
      $addFields: {
        shortlistScore: {
          $add: [
            { $ifNull: ["$relevanceScore", 0] },
            { $multiply: [{ $ifNull: ["$ratingAvg", 0] }, 0.75] },
            {
              $multiply: [
                { $ln: { $add: [{ $ifNull: ["$totalSales", 0] }, 1] } },
                0.5,
              ],
            },
          ],
        },
      },
    },
    { $sort: { shortlistScore: -1, ratingAvg: -1, totalSales: -1, createdAt: -1 } },
    { $limit: SHORTLIST_LIMIT },
  ];
}

async function shortlistApprovedProducts(keywords: string[]): Promise<PublicProduct[]> {
  const db = await getDb();
  const docs = await db
    .collection<Product>("products")
    .aggregate<ProductWithRefs>(buildShortlistPipeline(keywords))
    .toArray();
  return docs.map(toPublicProduct);
}

function formatPriceCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

type PromptProduct = {
  id: string;
  name: string;
  category: string;
  shortDescription: string;
  tags: string[];
  fileType: string;
  price: string;
  regularPrice?: string;
  rating: string;
  totalSales: number;
};

function compactProduct(product: PublicProduct): PromptProduct {
  const effectivePrice = product.discountPrice ?? product.price;
  const entry: PromptProduct = {
    id: product.id,
    name: product.name,
    category: product.category?.name ?? "Uncategorised",
    shortDescription: product.shortDescription,
    tags: product.tags.slice(0, 10),
    fileType: product.fileType,
    price: formatPriceCents(effectivePrice),
    rating: `${product.ratingAvg.toFixed(1)} (${product.ratingCount} reviews)`,
    totalSales: product.totalSales,
  };
  if (product.discountPrice !== null && product.discountPrice < product.price) {
    entry.regularPrice = formatPriceCents(product.price);
  }
  return entry;
}

export type ChatMessage = {
  role: "system" | "user";
  content: string;
};

export function buildRecommendationMessages(
  query: string,
  shortlist: PublicProduct[],
): ChatMessage[] {
  const system = [
    "You are PixelMart's AI product matchmaker for a curated marketplace of approved digital products.",
    "You must recommend products ONLY from the provided shortlist. Never invent products, ids, prices, formats or features.",
    "Pick up to 3 products that best fit the shopper's request, ranked best match first. If nothing genuinely fits, return an empty recommendations array.",
    "For each pick, explain in 1-2 concise sentences why it fits the shopper's stated need using only facts from the shortlist.",
    "Respond with a single JSON object and nothing else, using exactly this shape:",
    '{"summary":"one short sentence about the matches or why none fit","recommendations":[{"id":"<shortlist product id>","reason":"<why it fits>","matchScore":0}]}',
    "Rules: use ids exactly as given, at most 3 unique ids, matchScore is an integer from 0 to 100, no markdown fences, no extra commentary.",
  ].join("\n");

  const catalog = shortlist.map(compactProduct);
  const user = [
    `Shopper request: ${query}`,
    "",
    `Approved product shortlist (${catalog.length} items):`,
    JSON.stringify(catalog, null, 2),
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

/** Call the server-only OpenAI-compatible chat completions endpoint. */
export async function requestChatCompletion(messages: ChatMessage[]): Promise<string> {
  if (!env.AI_API_KEY) {
    throw ApiError.serviceUnavailable(
      "AI recommendations aren't available right now. Please try again later or browse Explore for matching products.",
    );
  }

  const endpoint = `${env.AI_BASE_URL.replace(/\/+$/, "")}/chat/completions`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        messages,
        response_format: { type: "json_object" },
        max_completion_tokens: 800,
      }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw ApiError.gatewayTimeout(
        "The AI Finder took too long to respond. Please try again.",
      );
    }
    console.error(
      "[ai] provider request failed:",
      error instanceof Error ? error.message : error,
    );
    throw ApiError.badGateway(
      "The AI service could not be reached right now. Please try again shortly.",
    );
  }

  if (!response.ok) {
    const details = await response.text().catch(() => "");
    console.error(
      `[ai] provider returned ${response.status}: ${details.slice(0, 300)}`,
    );
    if (response.status === 429) {
      throw ApiError.serviceUnavailable(
        "The AI service is busy right now. Please wait a moment and try again.",
      );
    }
    throw ApiError.badGateway(
      "The AI service returned an error. Please try again shortly.",
    );
  }

  const payload: unknown = await response.json().catch(() => null);
  const content = extractAssistantContent(payload);
  if (!content) {
    throw ApiError.badGateway(
      "The AI service returned an empty answer. Please try again.",
    );
  }
  return content;
}

/**
 * Full AI recommendation flow:
 * 1. Shortlist approved products from MongoDB using keyword relevance.
 * 2. Ask the server-only LLM to rank up to three and explain why.
 * 3. Validate the model JSON and keep only ids that exist in the shortlist.
 */
export async function getAiRecommendations(query: string): Promise<AiRecommendResponse> {
  if (!env.AI_API_KEY) {
    throw ApiError.serviceUnavailable(
      "AI recommendations aren't available right now. Please try again later or browse Explore for matching products.",
    );
  }

  const keywords = extractKeywords(query);
  const shortlist = await shortlistApprovedProducts(keywords);

  if (shortlist.length === 0) {
    return {
      query,
      summary: "There are no approved products to recommend yet.",
      recommendations: [],
      shortlistSize: 0,
    };
  }

  const content = await requestChatCompletion(
    buildRecommendationMessages(query, shortlist),
  );

  let parsed: ParsedAiResult;
  try {
    parsed = parseAiRecommendations(
      content,
      shortlist.map((product) => product.id),
    );
  } catch (error) {
    console.error(
      "[ai] could not parse model response:",
      error instanceof Error ? error.message : error,
    );
    throw ApiError.badGateway(
      "The AI service returned an unexpected answer. Please try again.",
    );
  }

  const byId = new Map(
    shortlist.map((product) => [product.id.toLowerCase(), product]),
  );
  const recommendations: AiRecommendation[] = [];
  for (const item of parsed.recommendations) {
    const product = byId.get(item.id);
    if (!product) continue;
    recommendations.push({
      product,
      reason: item.reason,
      matchScore: item.matchScore,
    });
  }

  return {
    query,
    summary: parsed.summary,
    recommendations,
    shortlistSize: shortlist.length,
  };
}
