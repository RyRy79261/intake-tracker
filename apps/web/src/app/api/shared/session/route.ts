import { answer, withShareSession } from "@/app/api/_shared/care-http";

/** Whether the session still counts. The open page asks this while it is being read. */
export const GET = withShareSession(async ({ session }) => answer({ sessionEndsAt: session.sessionEndsAt }));
