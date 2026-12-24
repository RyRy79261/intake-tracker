import { PeriodSchema } from "@/lib/care/contract";
import { METRIC_KEYS } from "@/lib/care/metrics";
import { answer, readBody, withOwner } from "@/app/api/_shared/care-http";
import { countRecords } from "@/lib/server/care/timeline";

/** How many records each metric has in a period: the numbers in the Filter. */
export const POST = withOwner(async ({ request, userId }) => {
  const body = await readBody(request, PeriodSchema, "care/counts");
  if (!body.ok) return body.response;
  return answer({ counts: await countRecords(userId, body.data, METRIC_KEYS) });
});
