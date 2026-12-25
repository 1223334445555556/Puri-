import { RATE_LIMITS } from "@/lib/config";
import { GeminiError, generateImage, getApiKey, redactSecrets } from "@/lib/gemini";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { jsonResponse, parseImagePrompt } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function POST(request: Request) {
  const ip = clientIp(request);
  const imageLimit = rateLimit(
    `image:${ip}`,
    RATE_LIMITS.image.limit,
    RATE_LIMITS.image.windowMs,
  );
  if (!imageLimit.ok) {
    return jsonResponse(
      {
        error: `Too many image requests from this network. Try again in ${imageLimit.retryAfterSec} seconds.`,
      },
      429,
      { "Retry-After": String(imageLimit.retryAfterSec) },
    );
  }
  const burst = rateLimit(`ai:${ip}`, RATE_LIMITS.aiBurst.limit, RATE_LIMITS.aiBurst.windowMs);
  if (!burst.ok) {
    return jsonResponse(
      {
        error: `This demo limits AI use per network. Try again in ${burst.retryAfterSec} seconds.`,
      },
      429,
      { "Retry-After": String(burst.retryAfterSec) },
    );
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          "GEMINI_API_KEY is not configured on the server. Set the GEMINI_API_KEY environment variable, then try again.",
      },
      503,
    );
  }

  let prompt: string;
  try {
    prompt = parseImagePrompt(await request.json());
  } catch (error) {
    const message =
      error instanceof SyntaxError
        ? "Could not read the image request as JSON."
        : error instanceof Error
          ? error.message
          : "Invalid image request.";
    return jsonResponse({ error: message }, 400);
  }

  try {
    const result = await generateImage(apiKey, prompt);
    return jsonResponse({
      mimeType: result.mimeType,
      data: result.data,
      caption: result.caption,
      model: result.model,
    });
  } catch (error) {
    const status = error instanceof GeminiError ? error.status : 502;
    const message =
      error instanceof Error
        ? redactSecrets(error.message)
        : "Image generation failed for an unknown reason.";
    return jsonResponse({ error: message }, status >= 400 && status < 600 ? status : 502);
  }
}
