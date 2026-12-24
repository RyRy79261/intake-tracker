/**
 * Testcontainers-based Postgres helper for integration tests.
 *
 * Spins up a real Postgres 16 container, creates the neon_auth schema
 * (which Neon provides in production), applies Drizzle migrations, and
 * seeds a test user that satisfies FK constraints.
 *
 * Without Docker, set TEST_PG_URL to a running Postgres whose user may create
 * databases: each test file then gets its own database there.
 *
 * Usage:
 *   const ctx = await setupTestDb();
 *   // ctx.db is a real drizzle instance backed by Postgres
 *   // ctx.testUserId is seeded in neon_auth.users_sync
 *   await ctx.teardown();
 */
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "@intake/db/schema";
import * as fs from "node:fs";
import * as path from "node:path";

const TEST_USER_ID = "test-user-integration";

export interface TestDbContext {
  db: NodePgDatabase<typeof schema>;
  pool: pg.Pool;
  testUserId: string;
  connectionString: string;
  teardown: () => Promise<void>;
}

async function startContainer(): Promise<{ connectionString: string; stop: () => Promise<unknown> }> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer("postgres:16-alpine")
    .withDatabase("testdb")
    .withUsername("test")
    .withPassword("test")
    .start();
  return { connectionString: container.getConnectionUri(), stop: () => container.stop() };
}

async function createDatabase(serverUrl: string): Promise<{ connectionString: string; stop: () => Promise<unknown> }> {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const run = async (statement: string) => {
    const client = new pg.Client({ connectionString: serverUrl });
    await client.connect();
    await client.query(statement).finally(() => client.end());
  };
  await run(`CREATE DATABASE ${name}`);
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return { connectionString: url.href, stop: () => run(`DROP DATABASE ${name}`) };
}

export async function setupTestDb(): Promise<TestDbContext> {
  const server = process.env.TEST_PG_URL;
  const { connectionString, stop } = await (server ? createDatabase(server) : startContainer());

  const pool = new pg.Pool({ connectionString });
  // An idle client that loses its connection emits "error" on the pool, and
  // an unhandled one fails the whole run after every test has passed. That
  // happens at teardown: stopping the container terminates any backend still
  // open (FATAL 57P01, "terminating connection due to administrator
  // command"). Expected then, so only that is ignored. Any other error is
  // rethrown, which leaves it uncaught exactly as with no listener, and
  // vitest fails the run.
  let stopping = false;
  pool.on("error", (err: Error & { code?: string }) => {
    if (stopping && err.code === "57P01") return;
    throw err;
  });

  // Create the neon_auth schema that Neon provides in production.
  // All app tables have FK constraints referencing neon_auth.users_sync(id).
  await pool.query(`CREATE SCHEMA IF NOT EXISTS neon_auth`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS neon_auth.users_sync (
      id text PRIMARY KEY NOT NULL
    )
  `);

  // Apply Drizzle migrations (raw SQL files from the @intake/db package).
  // Integration tests run with cwd = apps/web; migrations live in packages/db.
  const migrationsDir = path.resolve(
    process.cwd(),
    "../../packages/db/migrations",
  );
  const sqlFiles = fs.readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of sqlFiles) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
    // Drizzle migrations use --> statement-breakpoint as separator
    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await pool.query(stmt);
    }
  }

  // Seed the test user so FK constraints are satisfied
  await pool.query(
    `INSERT INTO neon_auth.users_sync (id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [TEST_USER_ID],
  );

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    testUserId: TEST_USER_ID,
    connectionString,
    teardown: async () => {
      stopping = true;
      await pool.end();
      await stop();
    },
  };
}
