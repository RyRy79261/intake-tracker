/**
 * The owner's name from their account, for a doctor's email when none was
 * given. The sign-in service (Neon Auth) keeps it in its own table, which is
 * not part of our schema: a database without it gives no name.
 */
import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@intake/db/client";
import { NAME_MAX } from "@/lib/care/contract";

export async function accountName(userId: string): Promise<string> {
  try {
    const { rows } = await db.execute<{ name: string | null }>(sql`SELECT name FROM neon_auth."user" WHERE id::text = ${userId}`);
    const name = (rows[0]?.name ?? "").replace(/\s+/g, " ").trim();
    // Signing up without a name saves the email address as one.
    return name.includes("@") ? "" : name.slice(0, NAME_MAX);
  } catch (error) {
    console.error("[care/own-name]", error instanceof Error ? error.name : "failed");
    return "";
  }
}
