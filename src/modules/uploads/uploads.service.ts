import { env } from "../../config/env.js";
import { ApiError } from "../../lib/apiError.js";

type ImgbbResponse = {
  data?: {
    url?: string;
    display_url?: string;
    thumb?: { url?: string };
  };
  success?: boolean;
  error?: { message?: string };
};

/**
 * Proxy profile-image uploads to imgBB. The API key never reaches the browser.
 * The client sends a small base64 data URL (max ~4 MB before base64 overhead).
 */
export async function uploadProfileImage(imageDataUrl: string): Promise<string> {
  if (!env.IMGBB_API_KEY) {
    throw new ApiError(
      503,
      "Image uploads are not configured. Paste a direct image URL instead.",
    );
  }

  const base64 = imageDataUrl.replace(/^data:image\/[a-z+]+;base64,/i, "").replace(/\s+/g, "");

  let response: Response;
  try {
    response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ image: base64 }).toString(),
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch {
    throw new ApiError(502, "Image host is unreachable. Please try again or paste a direct URL.");
  }

  const payload = (await response.json().catch(() => null)) as ImgbbResponse | null;

  if (!response.ok || !payload?.data?.url) {
    throw new ApiError(
      502,
      payload?.error?.message ?? "Image upload failed. Please try again or paste a direct URL.",
    );
  }

  return payload.data.url;
}
