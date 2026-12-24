import type { NextRequest } from "next/server";
import { createRateLimiter, getClientIp } from "@/app/api/_shared/rate-limit";
import { TokenSchema } from "@/lib/care/contract";
import { SESSION_MS } from "@/lib/server/care/access";
import { answer, readBody, SESSION_COOKIE } from "@/app/api/_shared/care-http";
import { endSession, openLink } from "@/lib/server/care/sign-in";

const limiter = createRateLimiter(20);

/**
 * Use up an emailed link and start the session, in the browser that opened
 * the email. A POST from a button: mail scanners open links, and a GET would
 * let them use it up.
 */
export async function POST(request: NextRequest) {
  if (!limiter.check(getClientIp(request))) return answer({ error: "Too many tries. Wait a minute." }, 429);
  const body = await readBody(request, TokenSchema, "shared/open");
  if (!body.ok) return body.response;
  try {
    const { answer: result, session } = await openLink(body.data.token);
    const response = answer(result, session ? 200 : 410);
    if (session) {
      // The new cookie replaces the old one, so nobody could sign that out any more.
      const replaced = request.cookies.get(SESSION_COOKIE)?.value;
      if (replaced) await endSession(replaced);
      response.cookies.set(SESSION_COOKIE, session, {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: SESSION_MS / 1000,
      });
    }
    return response;
  } catch (error) {
    console.error("[shared/open]", error);
    return answer({ error: "Something went wrong. Please try again." }, 500);
  }
}
