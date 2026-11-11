import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import pg from "pg";

// This command is called ONLY by the development post-merge hook, never by an
// application workflow, production build or application startup.
if (process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1") {
  throw new Error("Development reconciliation must not run in production.");
}
if (!process.env.DATABASE_URL) throw new Error("Development DATABASE_URL is required.");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const { rows: [state] } = await pool.query(`
    select to_regclass('public.events') is not null as has_events,
      (select count(*)::int from pg_tables where schemaname = 'public') as tables
  `);
  if (!state.has_events) {
    if (state.tables > 0) throw new Error("Incomplete development schema: expected events table. No data was changed.");
    // A completely empty development database has no legacy data to backfill.
    const result = spawnSync("pnpm", ["run", "push"], {
      cwd: new URL("../", import.meta.url), stdio: "inherit",
    });
    if (result.error || result.status !== 0) throw new Error("Could not initialize the empty development schema.");
  } else {
    // Explicit ordered additions avoid the known Drizzle composite-constraint
    // introspection bug on populated databases. Add future feature migrations
    // to this ordered list rather than forcing destructive schema pushes.
    for (const file of [
      "001-minimum-team-size.sql",
      "002-verified-travel.sql",
      "003-campus-community.sql",
      "004-alerts-opportunities.sql",
      "005-team-recruitment.sql",
      "006-event-community-upgrade.sql",
    ]) {
      const sql = await readFile(new URL(`../dev-migrations/${file}`, import.meta.url), "utf8");
      await pool.query(sql);
    }
    console.log("Development event, travel, community, team recruitment and Step 8 reconciliation completed.");
  }
} finally {
  await pool.end();
}
