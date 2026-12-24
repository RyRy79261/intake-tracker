/**
 * Calls from the doctor's pages. Not apiFetch(): that writes failures to the
 * app's own database, and these pages must leave nothing on a doctor's
 * computer. They run on the web origin only, never in the Android app.
 */
import { SESSION_HEADER, type SessionRefusal } from "@/lib/care/contract";

export type Answered<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; body: Partial<T> & { refused?: SessionRefusal; error?: string } };

/** `status` 0: the server could not be reached. `session`: the session the open record came from. */
export async function callShared<T>(path: string, body?: object, session?: string): Promise<Answered<T>> {
  try {
    const response = await fetch(`/api/shared/${path}`, {
      cache: "no-store",
      headers: { ...(body && { "Content-Type": "application/json" }), ...(session && { [SESSION_HEADER]: session }) },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    });
    const data = (await response.json()) as T;
    return response.ok ? { ok: true, data } : { ok: false, status: response.status, body: data as Partial<T> };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

/** The secret after the "#", which browsers never send to a server. */
export const secretInAddress = (): string => window.location.hash.slice(1);

export const FAILED = "That did not work. Check your connection and try again.";
