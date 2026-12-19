import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ObjectId } from "mongodb";
import { ZodError } from "zod";
import {
  MAX_REASON_LENGTH,
  extractAssistantContent,
  parseAiRecommendations,
} from "../modules/ai/ai.parser.js";
import {
  SHORTLIST_LIMIT,
  buildRecommendationMessages,
  buildShortlistPipeline,
  extractKeywords,
} from "../modules/ai/ai.service.js";
import { recommendQuerySchema } from "../modules/ai/ai.validation.js";
import { compareProductsQuerySchema } from "../modules/products/product.validation.js";
import type { PublicProduct } from "../modules/products/product.types.js";
import {
  wishlistProductBodySchema,
  wishlistProductParamsSchema,
} from "../modules/wishlist/wishlist.validation.js";

function sampleProduct(overrides: Partial<PublicProduct> = {}): PublicProduct {
  const now = new Date("2026-01-10T08:00:00.000Z").toISOString();
  return {
    id: new ObjectId().toHexString(),
    name: "Editorial Portfolio Template",
    slug: "editorial-portfolio-template",
    shortDescription: "A warm portfolio template for photographers and studios.",
    description: "A longer description of the portfolio template.",
    category: { id: new ObjectId().toHexString(), name: "Website Templates", slug: "website-templates" },
    seller: { id: new ObjectId().toHexString(), name: "Studio Ink", image: null },
    thumbnail: "https://example.com/thumb.png",
    previews: ["https://example.com/preview.png"],
    price: 4900,
    discountPrice: 3900,
    tags: ["portfolio", "photography"],
    fileType: "zip",
    fileSize: 1024,
    totalSales: 12,
    ratingAvg: 4.8,
    ratingCount: 5,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("wishlist validation", () => {
  it("accepts a valid product id and rejects extra client fields", () => {
    const productId = new ObjectId().toHexString();
    const parsed = wishlistProductBodySchema.parse({ productId });
    assert.equal(parsed.productId, productId);

    assert.throws(() => wishlistProductBodySchema.parse({}), ZodError);
    assert.throws(() => wishlistProductBodySchema.parse({ productId: "not-an-id" }), ZodError);
    assert.throws(
      () => wishlistProductBodySchema.parse({ productId, userId: "someone-else" }),
      ZodError,
    );
    assert.throws(
      () => wishlistProductParamsSchema.parse({ productId: "123" }),
      ZodError,
    );
  });
});

describe("comparison validation", () => {
  const ids = [new ObjectId().toHexString(), new ObjectId().toHexString(), new ObjectId().toHexString()];

  it("parses comma-separated ids and normalizes case", () => {
    const parsed = compareProductsQuerySchema.parse({
      ids: ` ${ids[0]!.toUpperCase()}, ${ids[1]!} `,
    });
    assert.deepEqual(parsed.ids, [ids[0], ids[1]]);
  });

  it("allows at most three unique valid products", () => {
    assert.equal(compareProductsQuerySchema.parse({ ids: ids.join(",") }).ids.length, 3);
    assert.throws(
      () => compareProductsQuerySchema.parse({ ids: [...ids, new ObjectId().toHexString()].join(",") }),
      ZodError,
    );
    assert.throws(
      () => compareProductsQuerySchema.parse({ ids: `${ids[0]},${ids[0]}` }),
      ZodError,
    );
    assert.throws(() => compareProductsQuerySchema.parse({ ids: "" }), ZodError);
    assert.throws(() => compareProductsQuerySchema.parse({ ids: "nope,also-nope" }), ZodError);
  });
});

describe("AI recommendation validation and keywords", () => {
  it("trims queries and enforces the 5-400 character window", () => {
    assert.equal(recommendQuerySchema.parse({ query: "  warm portfolio template  " }).query, "warm portfolio template");
    assert.throws(() => recommendQuerySchema.parse({ query: "hi" }), ZodError);
    assert.throws(() => recommendQuerySchema.parse({ query: "x".repeat(401) }), ZodError);
    assert.throws(
      () => recommendQuerySchema.parse({ query: "warm portfolio template", role: "admin" }),
      ZodError,
    );
  });

  it("extracts meaningful unique keywords without filler words", () => {
    const keywords = extractKeywords(
      "I am looking for a warm editorial portfolio template with Figma files for a photographer",
    );
    assert.ok(keywords.includes("warm"));
    assert.ok(keywords.includes("portfolio"));
    assert.ok(keywords.includes("figma"));
    assert.ok(keywords.includes("photographer"));
    assert.ok(!keywords.includes("looking"));
    assert.ok(!keywords.includes("for"));
    assert.equal(new Set(keywords).size, keywords.length);
  });

  it("builds an approved-only shortlist aggregation", () => {
    const pipeline = buildShortlistPipeline(["portfolio", "figma"]);
    assert.deepEqual(pipeline[0], { $match: { status: "approved" } });

    const serialized = JSON.stringify(pipeline);
    assert.ok(serialized.includes("portfolio"));
    assert.ok(serialized.includes("figma"));
    assert.ok(serialized.includes("ratingAvg"));
    assert.deepEqual(pipeline[pipeline.length - 1], { $limit: SHORTLIST_LIMIT });
  });

  it("sends compact product facts and shortlist ids to the model prompt", () => {
    const product = sampleProduct();
    const messages = buildRecommendationMessages("warm portfolio for a photographer", [product]);
    assert.equal(messages.length, 2);
    assert.equal(messages[0]?.role, "system");
    assert.ok(messages[0]?.content.includes("ONLY from the provided shortlist"));
    assert.ok(messages[0]?.content.includes("JSON"));
    const user = messages[1]?.content ?? "";
    assert.ok(user.includes(product.id));
    assert.ok(user.includes(product.name));
    assert.ok(user.includes("$39.00"));
    assert.ok(user.includes("Website Templates"));
  });
});

describe("AI recommendation parser", () => {
  const allowed = ["a".repeat(24), "b".repeat(24), "c".repeat(24), "d".repeat(24)];

  it("keeps only shortlisted ids, deduplicates and caps at three", () => {
    const content = JSON.stringify({
      summary: "Three good matches.",
      recommendations: [
        { id: allowed[0], reason: "Matches the portfolio request.", matchScore: 95.6 },
        { id: "f".repeat(24), reason: "Invented product." },
        { id: allowed[1], reason: "Has the right format.", matchScore: 140 },
        { id: allowed[0], reason: "Duplicate entry." },
        { id: allowed[2], reason: "" },
        { id: allowed[3], reason: "Another fit.", matchScore: -20 },
        { id: allowed[2], reason: "Fourth valid pick should be cut.", matchScore: 50 },
      ],
    });

    const parsed = parseAiRecommendations(content, allowed);
    assert.equal(parsed.summary, "Three good matches.");
    assert.deepEqual(
      parsed.recommendations.map((item) => item.id),
      [allowed[0], allowed[1], allowed[3]],
    );
    assert.equal(parsed.recommendations[0]?.matchScore, 96);
    assert.equal(parsed.recommendations[1]?.matchScore, 100);
    assert.equal(parsed.recommendations[2]?.matchScore, 0);
  });

  it("parses fenced JSON, bare arrays and case-insensitive ids", () => {
    const fenced = "```json\n" + JSON.stringify({
      recommendations: [{ id: allowed[0]!.toUpperCase(), reason: "Fits well." }],
    }) + "\n```";
    assert.equal(parseAiRecommendations(fenced, allowed).recommendations[0]?.id, allowed[0]);

    const bare = JSON.stringify([{ id: allowed[1], reason: "Bare array works." }]);
    assert.equal(parseAiRecommendations(bare, allowed).recommendations[0]?.id, allowed[1]);
  });

  it("bounds reason and summary lengths", () => {
    const parsed = parseAiRecommendations(
      JSON.stringify({
        summary: "s".repeat(600),
        recommendations: [{ id: allowed[0], reason: "r".repeat(600), matchScore: "high" }],
      }),
      allowed,
    );
    assert.ok((parsed.summary?.length ?? 0) <= 280);
    assert.ok((parsed.recommendations[0]?.reason.length ?? 0) <= MAX_REASON_LENGTH);
    assert.equal(parsed.recommendations[0]?.matchScore, null);
  });

  it("rejects malformed or structurally invalid model output", () => {
    assert.throws(() => parseAiRecommendations("not json at all", allowed));
    assert.throws(() => parseAiRecommendations('{"summary":"no list"}', allowed));
    assert.throws(() => parseAiRecommendations("", allowed));
  });

  it("extracts assistant content from OpenAI-compatible payloads", () => {
    assert.equal(
      extractAssistantContent({ choices: [{ message: { content: " hello " } }] }),
      "hello",
    );
    assert.equal(
      extractAssistantContent({
        choices: [{ message: { content: [{ type: "text", text: "part one " }, { type: "text", text: "part two" }] } }],
      }),
      "part one part two",
    );
    assert.equal(extractAssistantContent({ choices: [] }), null);
    assert.equal(extractAssistantContent(null), null);
  });
});
