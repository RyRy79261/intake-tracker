import { revokeDoctor } from "@/lib/server/care/doctors";
import { answer, withOwner } from "@/app/api/_shared/care-http";

export const POST = withOwner<{ id: string }>(async ({ userId }, { id }) => {
  await revokeDoctor(userId, id);
  return answer({ id });
});
