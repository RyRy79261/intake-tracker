import { PreviewSchema } from "@/lib/care/contract";
import { answer, readBody, withOwner } from "@/app/api/_shared/care-http";
import { readTimeline } from "@/lib/server/care/timeline";

export const maxDuration = 30;

/** Exactly what a doctor with this period and filter would get. */
export const POST = withOwner(async ({ request, userId }) => {
  const body = await readBody(request, PreviewSchema, "care/preview");
  if (!body.ok) return body.response;
  const { scope, before, ...period } = body.data;
  return answer(await readTimeline(userId, period, scope, { before }));
});
