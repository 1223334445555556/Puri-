import { IMAGE_MODELS, RATE_LIMITS, TEXT_MODELS } from "@/lib/config";
import { getApiKey, probeGemini } from "@/lib/gemini";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { jsonResponse } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ip = clientIp(request);
  const healthLimit = rateLimit(
    `health:${ip}`,
    RATE_LIMITS.health.limit,
    RATE_LIMITS.health.windowMs,
  );
  if (!healthLimit.ok) {
    return jsonResponse(
      {
        ok: false,
        aiReachable: false,
        error: `Too many health checks. Try again in ${healthLimit.retryAfterSec} seconds.`,
      },
      429,
      { "Retry-After": String(healthLimit.retryAfterSec) },
    );
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return jsonResponse(
      {
        ok: false,
        service: "PURI AI",
        keyConfigured: false,
        aiReachable: false,
        textModels: TEXT_MODELS,
        imageModels: IMAGE_MODELS,
        error: "GEMINI_API_KEY is not configured on the server.",
      },
      200,
    );
  }

  const probe = await probeGemini(apiKey);
  return jsonResponse({
    ok: probe.reachable,
    service: "PURI AI",
    keyConfigured: true,
    aiReachable: probe.reachable,
    textModels: TEXT_MODELS,
    imageModels: IMAGE_MODELS,
    activeTextModel: probe.model,
    error: probe.error,
  });
}
