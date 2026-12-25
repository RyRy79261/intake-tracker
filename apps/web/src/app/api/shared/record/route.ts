import type { SharedRecord } from "@/lib/care/contract";
import { answer, withShareSession } from "@/app/api/_shared/care-http";
import { noteView } from "@/lib/server/care/sign-in";
import { readTimeline } from "@/lib/server/care/timeline";

export const maxDuration = 30;

/** The timeline. `?before=` asks for rows older than the last answer's. */
export const GET = withShareSession(async ({ request, session, token }) => {
  const asked = request.nextUrl.searchParams.get("before");
  const before = asked && /^\d{1,16}$/.test(asked) ? Number(asked) : null;
  const { ownerId, scope, dataFrom, dataTo, zone, sessionEndsAt } = session;
  const timeline = await readTimeline(ownerId, { dataFrom, dataTo, zone }, scope, { before });
  await noteView(token);
  return answer({ ...timeline, sessionId: session.id, scope, dataFrom, dataTo, zone, sessionEndsAt } satisfies SharedRecord);
});
