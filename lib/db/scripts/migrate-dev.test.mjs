import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";

test("ordered minimum-size migration preserves populated legacy events and receipts and is repeatable", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    // Session-private pre-change tables shadow public tables. Nothing in the
    // user's application schema is changed, dropped or restored for this test.
    await client.query(`
      create temporary table events (
        id integer primary key, title text not null,
        participation_type text not null, max_team_size integer
      );
      create temporary table registrations (
        id integer primary key, event_id integer references events(id),
        registered_at timestamptz not null, member_id integer not null
      );
      insert into events values (1, 'Legacy team', 'team', 4), (2, 'Legacy individual', 'individual', null);
      insert into registrations values (11, 1, '2026-01-01T10:00:00Z', 101), (12, 2, '2026-01-02T10:00:00Z', 102);
    `);
    const beforeEvents = (await client.query("select * from events order by id")).rows;
    const beforeReceipts = (await client.query("select * from registrations order by id")).rows;
    const sql = await readFile(new URL("../dev-migrations/001-minimum-team-size.sql", import.meta.url), "utf8");
    await client.query(sql);
    assert.deepEqual((await client.query("select min_team_size from events order by id")).rows, [
      { min_team_size: 1 }, { min_team_size: null },
    ]);
    assert.deepEqual((await client.query("select id, title, participation_type, max_team_size from events order by id")).rows, beforeEvents);
    assert.deepEqual((await client.query("select * from registrations order by id")).rows, beforeReceipts);
    // A second merge must preserve an organiser's subsequently chosen minimum.
    await client.query("update events set min_team_size = 3 where id = 1");
    await client.query(sql);
    assert.equal((await client.query("select min_team_size from events where id = 1")).rows[0].min_team_size, 3);
    assert.deepEqual((await client.query("select * from registrations order by id")).rows, beforeReceipts);
    await assert.rejects(client.query("update events set min_team_size = null where id = 1"), /event_min_team_size_valid/);
    await assert.rejects(client.query("update events set min_team_size = 5 where id = 1"), /event_min_team_size_valid/);
    await assert.rejects(client.query("update events set min_team_size = 1 where id = 2"), /event_min_team_size_valid/);
  } finally {
    client.release(true); // Discard the session and its temporary test tables.
    await pool.end();
  }
});
