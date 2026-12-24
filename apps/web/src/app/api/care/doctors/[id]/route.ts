import { EditDoctorSchema } from "@/lib/care/contract";
import { editDoctor, removeDoctor } from "@/lib/server/care/doctors";
import { answer, readBody, withOwner } from "@/app/api/_shared/care-http";

/** PUT: change an access, or give it again. DELETE: take the doctor off the list. */
export const PUT = withOwner<{ id: string }>(async ({ request, userId }, { id }) => {
  const body = await readBody(request, EditDoctorSchema, "care/doctors/[id]");
  if (!body.ok) return body.response;
  await editDoctor(userId, id, body.data);
  return answer({ id });
});

export const DELETE = withOwner<{ id: string }>(async ({ userId }, { id }) => {
  await removeDoctor(userId, id);
  return answer({ id });
});
