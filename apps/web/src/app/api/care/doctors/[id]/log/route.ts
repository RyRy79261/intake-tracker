import { doctorLog } from "@/lib/server/care/doctors";
import { answer, withOwner } from "@/app/api/_shared/care-http";

/** Who looked: newest first. */
export const GET = withOwner<{ id: string }>(async ({ userId }, { id }) => answer({ items: await doctorLog(userId, id) }));
