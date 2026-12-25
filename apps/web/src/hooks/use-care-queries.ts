"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-fetch";
import type { DoctorList, EditDoctor, LogItem, NewDoctor, Period, SavedDoctor, Timeline } from "@/lib/care/contract";
import type { MetricCounts, MetricKey } from "@/lib/care/metrics";

/**
 * Doctor access lives on the server only (a doctor signs in there), so unlike
 * the app's logs these calls need a connection.
 */
const DOCTORS = ["care", "doctors"] as const;
const FAILED = "That did not work. Check your connection and try again.";

/** What went wrong, in words for the screen. */
export const careError = (error: unknown): string => (error instanceof CareCallError ? error.message : FAILED);
class CareCallError extends Error {}

async function call<T>(path: string, method = "GET", body?: object): Promise<T> {
  const response = await apiFetch(`/api/care/${path}`, {
    method,
    cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (response.ok && data) return data;
  throw new CareCallError(response.status < 500 && typeof data?.error === "string" ? data.error : FAILED);
}

export function useDoctors(enabled: boolean) {
  return useQuery({ queryKey: DOCTORS, queryFn: () => call<DoctorList>("doctors"), enabled, staleTime: 0, retry: 1 });
}

function useDoctorChange<V, T>(change: (input: V) => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    // Also after a failure: the server may have done it before the connection broke.
    onSettled: () => client.invalidateQueries({ queryKey: ["care"] }),
  });
}

/** Adds a doctor, or changes one when there is an id. Says whether the doctor was emailed. */
export function useSaveDoctor() {
  return useDoctorChange(async ({ id, ...input }: EditDoctor & { id?: string | undefined; code?: NewDoctor["code"] | undefined }) => {
    return id ? call<SavedDoctor>(`doctors/${id}`, "PUT", input) : call<SavedDoctor>("doctors", "POST", input);
  });
}
/** Emails the doctor their link again, with the code if it is given. */
export const useInviteDoctor = () =>
  useDoctorChange(({ id, code }: { id: string; code?: string | undefined }) => call<SavedDoctor>(`doctors/${id}/invite`, "POST", { code }));
export const useRevokeDoctor = () => useDoctorChange((id: string) => call(`doctors/${id}/revoke`, "POST"));
export const useRemoveDoctor = () => useDoctorChange((id: string) => call(`doctors/${id}`, "DELETE"));

export function useDoctorLink(id: string) {
  return useQuery({ queryKey: ["care", "link", id], queryFn: () => call<{ link: string }>(`doctors/${id}/link`), staleTime: 0, gcTime: 0, retry: 1 });
}
export function useDoctorLog(id: string) {
  return useQuery({ queryKey: ["care", "log", id], queryFn: () => call<{ items: LogItem[] }>(`doctors/${id}/log`), staleTime: 0, retry: 1 });
}

/** Records per metric in a period, as the server has them. */
export function useCareCounts(period: Period) {
  return useQuery({
    queryKey: ["care", "counts", period.dataFrom, period.dataTo, period.zone],
    queryFn: async () => (await call<{ counts: MetricCounts }>("counts", "POST", { ...period })).counts,
    staleTime: 30_000,
    placeholderData: (was) => was,
    retry: 1,
  });
}

/** One page of what a doctor with this access would see. */
export const previewPage = (period: Period, scope: readonly MetricKey[], before: number | null): Promise<Timeline> =>
  call<Timeline>("preview", "POST", { dataFrom: period.dataFrom, dataTo: period.dataTo, zone: period.zone, scope, before });
