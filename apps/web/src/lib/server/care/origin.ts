import "server-only";
import { APP_ORIGIN } from "@/lib/native-auth-link";

/**
 * Where a doctor's links point. Never taken from the request on a deployment:
 * a forged Host header would send the doctor's one-time link elsewhere.
 */
export function shareOriginOr(requestOrigin: string): string {
  if (process.env.VERCEL_ENV === "production") return APP_ORIGIN;
  const preview = process.env.VERCEL_BRANCH_URL ?? process.env.VERCEL_URL;
  return preview ? `https://${preview}` : requestOrigin;
}

/** The link the owner gives the doctor. The secret is after the "#", so opening the page does not send it. */
export const doctorUrl = (origin: string, secret: string): string => `${origin}/shared#${secret}`;
