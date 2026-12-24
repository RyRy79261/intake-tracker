/** Request handling shared by the doctor-access routes. */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { parseJsonBody, zodErrorResponse } from "@/app/api/_shared/validation";
import { withAuth } from "@/lib/auth-middleware";
import { APP_ORIGIN } from "@/lib/native-auth-link";
import { CareError } from "@/lib/server/care/doctors";
import { checkSession, type ShareSession } from "@/lib/server/care/sign-in";
import { sessionId } from "@/lib/server/care/secrets";
import { SESSION_HEADER, type SessionRefusal } from "@/lib/care/contract";

/** `__Host-`: this host only, HTTPS only, set by us only. */
export const SESSION_COOKIE = "__Host-shared-record";

/**
 * A browser has one session, but may have two records open: the second sign-in
 * replaces the first one's cookie. The page says which session its record came
 * from, so it never gets, or ends, the other one.
 */
export const isOtherSession = (request: NextRequest, token: string): boolean => {
  const asked = request.headers.get(SESSION_HEADER);
  return asked !== null && asked !== sessionId(token);
};

/** Health data and access answers are never stored by a browser or a proxy. */
export function answer(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Where links in emails point. Never taken from the request on a deployment:
 * a forged Host header would send the doctor's one-time link elsewhere.
 */
export function shareOrigin(request: NextRequest): string {
  if (process.env.VERCEL_ENV === "production") return APP_ORIGIN;
  const preview = process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL;
  return preview ? `https://${preview}` : request.nextUrl.origin;
}

export async function readBody<T extends z.ZodType>(
  request: NextRequest,
  schema: T,
  context: string,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }> {
  // A page on another site can post a form here, but not one of this type.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return { ok: false, response: answer({ error: "Invalid request" }, 415) };
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) return parsed;
  const result = schema.safeParse(parsed.body);
  return result.success ? { ok: true, data: result.data } : { ok: false, response: zodErrorResponse(context, result.error) };
}

type OwnerContext = { request: NextRequest; userId: string };

/** A route of the Care window: the signed-in owner, on their own rows. */
export function withOwner<P = object>(handler: (ctx: OwnerContext, params: P) => Promise<NextResponse>) {
  return async (request: NextRequest, segment: { params: Promise<P> }): Promise<NextResponse> => {
    const response = await withAuth(async ({ auth }) => {
      try {
        return await handler({ request, userId: auth.userId! }, await segment.params);
      } catch (error) {
        if (error instanceof CareError) return answer({ error: error.message }, error.status);
        console.error("[care]", error);
        return answer({ error: "Something went wrong. Please try again." }, 500);
      }
    })(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
}

export const refuse = (reason: SessionRefusal): NextResponse => answer({ refused: reason }, 401);

/**
 * A route of the doctor's pages. The handler gets what this session may read
 * and nothing that could be used as a login. The access is read again on every
 * request, so a revoke counts from the next one.
 */
export function withShareSession(
  handler: (ctx: { request: NextRequest; session: ShareSession; token: string }) => Promise<NextResponse>,
) {
  return async (request: NextRequest): Promise<NextResponse> => {
    try {
      const token = request.cookies.get(SESSION_COOKIE)?.value;
      const checked = await checkSession(token);
      if ("refused" in checked) return refuse(checked.refused);
      if (isOtherSession(request, token!)) return refuse("signed_out");
      return await handler({ request, session: checked.session, token: token! });
    } catch (error) {
      console.error("[shared]", error);
      return answer({ error: "Something went wrong. Please try again." }, 500);
    }
  };
}
