import { EditDoctorSchema, type SavedDoctor } from "@/lib/care/contract";
import { removeDoctor } from "@/lib/server/care/doctors";
import { changeAccess } from "@/lib/server/care/invite";
import { answer, readBody, shareOrigin, withOwner } from "@/app/api/_shared/care-http";

export const maxDuration = 30;

/** PUT: change an access, or give it again, which emails the link. DELETE: take the doctor off the list. */
export const PUT = withOwner<{ id: string }>(async ({ request, userId }, { id }) => {
  const body = await readBody(request, EditDoctorSchema, "care/doctors/[id]");
  if (!body.ok) return body.response;
  return answer({ id, ...(await changeAccess(userId, id, body.data, shareOrigin(request))) } satisfies SavedDoctor);
});

export const DELETE = withOwner<{ id: string }>(async ({ userId }, { id }) => {
  await removeDoctor(userId, id);
  return answer({ id });
});
