import { NewDoctorSchema, type DoctorList, type SavedDoctor } from "@/lib/care/contract";
import { listDoctors } from "@/lib/server/care/doctors";
import { isEmailReady } from "@/lib/server/care/email";
import { giveAccess } from "@/lib/server/care/invite";
import { answer, readBody, shareOrigin, withOwner } from "@/app/api/_shared/care-http";

export const maxDuration = 30;

/** GET: the owner's doctors. POST: give a new one access and email them the link. */
export const GET = withOwner(async ({ userId }) => {
  const list: DoctorList = { doctors: await listDoctors(userId), emailReady: isEmailReady() };
  return answer(list);
});

export const POST = withOwner(async ({ request, userId }) => {
  const body = await readBody(request, NewDoctorSchema, "care/doctors");
  if (!body.ok) return body.response;
  return answer((await giveAccess(userId, body.data, shareOrigin(request))) satisfies SavedDoctor, 201);
});
