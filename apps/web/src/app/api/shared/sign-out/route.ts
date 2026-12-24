import type { NextRequest } from "next/server";
import { answer, isOtherSession, SESSION_COOKIE } from "@/app/api/_shared/care-http";
import { endSession } from "@/lib/server/care/sign-in";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  // Another record was opened in this browser since. That one stays open.
  if (token && isOtherSession(request, token)) return answer({ status: "signed_out" });
  try {
    if (token) await endSession(token);
  } catch (error) {
    console.error("[shared/sign-out]", error);
    return answer({ error: "Could not sign out. Please try again." }, 500);
  }
  const response = answer({ status: "signed_out" });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
