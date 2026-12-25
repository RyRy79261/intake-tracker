import { doctorLink } from "@/lib/server/care/doctors";
import { doctorUrl } from "@/lib/server/care/origin";
import { answer, shareOrigin, withOwner } from "@/app/api/_shared/care-http";

/** The doctor's link, for the owner to copy again. */
export const GET = withOwner<{ id: string }>(async ({ request, userId }, { id }) =>
  answer({ link: doctorUrl(shareOrigin(request), await doctorLink(userId, id)) }),
);
