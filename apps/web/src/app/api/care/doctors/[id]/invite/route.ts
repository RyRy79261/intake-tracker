import type { SavedDoctor } from "@/lib/care/contract";
import { inviteAgain } from "@/lib/server/care/invite";
import { answer, shareOrigin, withOwner } from "@/app/api/_shared/care-http";

export const maxDuration = 30;

/** Email the doctor their link again. */
export const POST = withOwner<{ id: string }>(async ({ request, userId }, { id }) =>
  answer({ id, ...(await inviteAgain(userId, id, shareOrigin(request))) } satisfies SavedDoctor),
);
