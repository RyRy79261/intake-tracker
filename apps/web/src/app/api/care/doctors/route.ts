import { NewDoctorSchema, type DoctorList } from "@/lib/care/contract";
import { addDoctor, listDoctors } from "@/lib/server/care/doctors";
import { isEmailReady } from "@/lib/server/care/email";
import { answer, readBody, withOwner } from "@/app/api/_shared/care-http";

/** GET: the owner's doctors. POST: give a new one access, returns its id. */
export const GET = withOwner(async ({ userId }) => {
  const list: DoctorList = { doctors: await listDoctors(userId), emailReady: isEmailReady() };
  return answer(list);
});

export const POST = withOwner(async ({ request, userId }) => {
  const body = await readBody(request, NewDoctorSchema, "care/doctors");
  if (!body.ok) return body.response;
  return answer({ id: await addDoctor(userId, body.data) }, 201);
});
