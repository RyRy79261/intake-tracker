import type { NextRequest } from "next/server";
import { createRateLimiter, getClientIp } from "@/app/api/_shared/rate-limit";
import { SignInSchema, type SignInAnswer } from "@/lib/care/contract";
import { answer, readBody, shareOrigin } from "@/app/api/_shared/care-http";
import { requestSignIn } from "@/lib/server/care/sign-in";

export const maxDuration = 30;

// Only slows down noise. The limit that matters, ten wrong tries per code, is
// counted in the database (requestSignIn).
const limiter = createRateLimiter(20);

const STATUS: Record<SignInAnswer["status"], number> = {
  sent: 200,
  wrong: 401,
  locked: 423,
  wait: 429,
  ended: 410,
  not_sent: 502,
};

/** Link + email + code: emails a one-time link when all three are right. */
export async function POST(request: NextRequest) {
  if (!limiter.check(getClientIp(request))) return answer({ status: "wait", why: "busy", seconds: 60 } satisfies SignInAnswer, 429);
  const body = await readBody(request, SignInSchema, "shared/sign-in");
  if (!body.ok) return body.response;
  try {
    const result = await requestSignIn(body.data, shareOrigin(request));
    return answer(result, STATUS[result.status]);
  } catch (error) {
    console.error("[shared/sign-in]", error);
    return answer({ error: "Something went wrong. Please try again." }, 500);
  }
}
