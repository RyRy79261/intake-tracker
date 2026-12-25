import { InviteSchema, type SavedDoctor } from "@/lib/care/contract";
import { inviteAgain } from "@/lib/server/care/invite";
import { answer, readBody, shareOrigin, withOwner } from "@/app/api/_shared/care-http";

export const maxDuration = 30;

/** Email the doctor their link again. */
export const POST = withOwner<{ id: string }>(async ({ request, userId }, { id }) => {
  const body = await readBody(request, InviteSchema, "care/doctors/[id]/invite");
  if (!body.ok) return body.response;
  return answer({ id, ...(await inviteAgain(userId, id, shareOrigin(request), body.data.code)) } satisfies SavedDoctor);
});
