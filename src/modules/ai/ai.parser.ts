/**
 * Pure parsing helpers for the LLM recommendation response. The server never
 * trusts the model: only ids present in the shortlist survive, duplicates and
 * unknown ids are dropped, and text is bounded before it reaches the client.
 */

export const MAX_RECOMMENDATIONS = 3;
export const MAX_REASON_LENGTH = 240;
export const MAX_SUMMARY_LENGTH = 280;

export type ParsedRecommendation = {
  id: string;
  reason: string;
  matchScore: number | null;
};

export type ParsedAiResult = {
  summary: string | null;
  recommendations: ParsedRecommendation[];
};

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Extract a JSON object or array from plain, fenced or chatty model output. */
export function extractModelJson(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) throw new Error("Model response was empty");

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const direct = tryParseJson(unfenced);
  if (direct !== undefined) return direct;

  for (const [open, close] of [
    ["{", "}"],
    ["[", "]"],
  ] as const) {
    const start = unfenced.indexOf(open);
    const end = unfenced.lastIndexOf(close);
    if (start < 0 || end <= start) continue;
    const parsed = tryParseJson(unfenced.slice(start, end + 1));
    if (parsed !== undefined) return parsed;
  }

  throw new Error("Model response did not contain valid JSON");
}

function normalizeMatchScore(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Parse the model's JSON into safe recommendations. Accepts either
 * `{ summary, recommendations: [...] }` or a bare recommendations array.
 */
export function parseAiRecommendations(
  content: string,
  shortlistIds: Iterable<string>,
  max = MAX_RECOMMENDATIONS,
): ParsedAiResult {
  const allowed = new Set(Array.from(shortlistIds, (id) => id.toLowerCase()));
  const parsed = extractModelJson(content);

  let rawSummary: unknown;
  let rawItems: unknown;

  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (parsed && typeof parsed === "object") {
    const record = parsed as Record<string, unknown>;
    rawItems = record.recommendations;
    rawSummary = record.summary;
  }

  if (!Array.isArray(rawItems)) {
    throw new Error("Model response did not include a recommendations list");
  }

  const recommendations: ParsedRecommendation[] = [];
  const seen = new Set<string>();

  for (const entry of rawItems) {
    if (recommendations.length >= max) break;
    if (!entry || typeof entry !== "object") continue;

    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim().toLowerCase() : "";
    if (!id || !allowed.has(id) || seen.has(id)) continue;

    const rawReason = typeof record.reason === "string" ? record.reason.trim() : "";
    if (!rawReason) continue;

    const scoreValue = record.matchScore ?? record.score;
    seen.add(id);
    recommendations.push({
      id,
      reason: truncateText(rawReason, MAX_REASON_LENGTH),
      matchScore: normalizeMatchScore(scoreValue),
    });
  }

  const summary =
    typeof rawSummary === "string" && rawSummary.trim().length > 0
      ? truncateText(rawSummary.trim(), MAX_SUMMARY_LENGTH)
      : null;

  return { summary, recommendations };
}

type ChatCompletionLike = {
  choices?: Array<{ message?: { content?: unknown } }>;
};

/** Read assistant text from an OpenAI-compatible chat completion payload. */
export function extractAssistantContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as ChatCompletionLike).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;

  const content = choices[0]?.message?.content;
  if (typeof content === "string") {
    const trimmed = content.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (!part || typeof part !== "object") return "";
        const record = part as { text?: unknown };
        return typeof record.text === "string" ? record.text : "";
      })
      .join("")
      .trim();
    return text.length > 0 ? text : null;
  }

  return null;
}
