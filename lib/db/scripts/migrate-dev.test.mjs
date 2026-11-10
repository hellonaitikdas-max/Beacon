import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { randomUUID } from "node:crypto";

test("alerts migration preserves skills, read state and registrations across repeat runs", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `alerts_migration_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`create schema "${schema}"; set search_path to "${schema}"`);
    await client.query(`
      create table institutions (id integer primary key);
      create table members (id integer primary key, institution_id integer not null, unique(id,institution_id));
      create table registrations (id integer primary key);
      insert into institutions values (1),(2);
      insert into members values (1,1),(2,2);
      insert into registrations values (42);
    `);
    const sql = await readFile(new URL("../dev-migrations/004-alerts-opportunities.sql", import.meta.url), "utf8");
    await client.query(sql);
    assert.equal((await client.query("select skills from members where id=1")).rows[0].skills, "");
    await client.query(`
      update members set skills='React, UI' where id=1;
      insert into notifications (institution_id,recipient_id,kind,source_key,title,body,href,read_at)
        values (1,1,'event_status','event:1:2','Approved','Your event is approved.','/workspace/events/1','2026-01-01T00:00:00Z');
    `);
    await client.query(sql);
    assert.equal((await client.query("select skills from members where id=1")).rows[0].skills, "React, UI");
    assert.equal((await client.query("select read_at from notifications")).rows[0].read_at.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.deepEqual((await client.query("select * from registrations")).rows, [{ id: 42 }]);
    await assert.rejects(client.query("update notifications set recipient_id=2"), /notification_recipient_tenant_fk/);
    await assert.rejects(client.query("update members set skills=repeat('x',1001) where id=1"), /member_skills_length_valid/);
    await assert.rejects(client.query(`
      insert into notifications (institution_id,recipient_id,kind,source_key,title,body,href)
      values (1,1,'event_status','event:1:2','Again','Duplicate','/workspace/events/1')
    `), /notification_source_unique/);
  } finally {
    await client.query(`reset search_path; drop schema if exists "${schema}" cascade`);
    client.release(true);
    await pool.end();
  }
});

test("community migration preserves existing data and enforces tenant constraints on repeat runs", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `community_migration_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`create schema "${schema}"; set search_path to "${schema}"`);
    await client.query(`
      create table institutions (id integer primary key);
      create table members (id integer primary key, institution_id integer not null, unique(id,institution_id));
      create table registrations (id integer primary key);
      insert into institutions values (1),(2);
      insert into members values (1,1),(2,2);
      insert into registrations values (42);
    `);
    const sql = await readFile(new URL("../dev-migrations/003-campus-community.sql", import.meta.url), "utf8");
    await client.query(sql);
    await client.query(`
      insert into chat_messages (institution_id,author_id,body) values (1,1,'Preserve me');
      insert into campus_groups (institution_id,submitted_by,name,category,description,invite_url)
        values (1,1,'Robotics','club','Official','https://chat.whatsapp.com/ABCDEFGHIJKLMNOPQRSTUV');
    `);
    await client.query(sql);
    assert.equal((await client.query("select body from chat_messages")).rows[0].body, "Preserve me");
    assert.equal((await client.query("select status from campus_groups")).rows[0].status, "pending");
    assert.deepEqual((await client.query("select * from registrations")).rows, [{ id: 42 }]);
    await assert.rejects(client.query("update chat_messages set author_id=2"), /chat_author_tenant_fk/);
    await assert.rejects(client.query("update campus_groups set submitted_by=2"), /campus_group_submitter_tenant_fk/);
    await assert.rejects(client.query("update campus_groups set status='approved',reviewed_by=2,reviewed_at=now()"), /campus_group_reviewer_tenant_fk/);
    await assert.rejects(client.query("update campus_groups set status='approved'"), /campus_group_review_valid/);
    await assert.rejects(client.query("update campus_groups set invite_url='javascript:alert(1)'"), /campus_group_link_valid/);
  } finally {
    await client.query(`reset search_path; drop schema if exists "${schema}" cascade`);
    client.release(true);
    await pool.end();
  }
});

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

test("travel migration is additive, tenant-constrained and repeatable with populated routes and receipts", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `travel_migration_${randomUUID().replaceAll("-", "")}`;
  try {
    // This generated fixture-only namespace isolates every DDL operation from
    // the app. No public tables or application records are changed.
    await client.query(`create schema "${schema}"; set search_path to "${schema}"`);
    await client.query(`
      create table institutions (id integer primary key);
      create table members (id integer primary key, institution_id integer not null, unique(id,institution_id));
      create table events (id integer primary key, institution_id integer not null, unique(id,institution_id));
      create table teams (id integer primary key, institution_id integer not null);
      create table registrations (id integer primary key, event_id integer, member_id integer);
      insert into institutions values (1),(2);
      insert into members values (1,1),(2,2);
      insert into events values (1,1),(2,2);
      insert into teams values (1,1),(2,2);
      insert into registrations values (1,1,1);
    `);
    const sql = await readFile(new URL("../dev-migrations/002-verified-travel.sql", import.meta.url), "utf8");
    await client.query(sql);
    await client.query(`
      insert into travel_routes (id,institution_id,creator_id,origin,destination,destination_key,travel_date,travel_time,type,seats_available,budget_paise,event_id)
      values (1,1,1,'Campus gate','Station','station','2099-01-01','10:00','ride_offered',4,12345,1);
      insert into travel_team_links (institution_id,route_id,team_id) values (1,1,1);
    `);
    await client.query(sql);
    assert.deepEqual((await client.query("select budget_paise,version from travel_routes")).rows, [{ budget_paise: 12345, version: 1 }]);
    assert.equal((await client.query("select * from travel_team_links")).rowCount, 1);
    assert.deepEqual((await client.query("select * from registrations")).rows, [{ id: 1, event_id: 1, member_id: 1 }]);
    await assert.rejects(client.query("update travel_routes set creator_id=2 where id=1"), /travel_route_creator_tenant_fk/);
    await assert.rejects(client.query("update travel_routes set event_id=2 where id=1"), /travel_route_event_tenant_fk/);
    await assert.rejects(client.query("insert into travel_team_links (institution_id,route_id,team_id) values (1,1,2)"), /travel_link_team_tenant_fk/);
    await assert.rejects(client.query("update travel_routes set seats_available=0 where id=1"), /travel_route_seats_valid/);
    await client.query("delete from travel_routes where id=1");
    assert.equal((await client.query("select * from travel_team_links")).rowCount, 0);
    assert.equal((await client.query("select * from teams")).rowCount, 2);
    assert.equal((await client.query("select * from registrations")).rowCount, 1);
  } finally {
    await client.query(`reset search_path; drop schema if exists "${schema}" cascade`);
    client.release(true);
    await pool.end();
  }
});

test("team recruitment migration preserves existing data and isolates teams, positions, applicants and external events", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `team_recruitment_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`create schema "${schema}"; set search_path to "${schema}"`);
    await client.query(`
      create table institutions (id integer primary key);
      create table members (id integer primary key, institution_id integer not null, unique(id,institution_id));
      create table teams (id integer primary key, institution_id integer not null, event_id integer not null default 1, unique(id,institution_id));
      create table registrations (id integer primary key);
      insert into institutions values (1),(2);
      insert into members values (1,1),(2,2);
      insert into teams (id,institution_id) values (10,1),(20,2);
      insert into registrations values (42);
    `);
    const sql = await readFile(new URL("../dev-migrations/005-team-recruitment.sql", import.meta.url), "utf8");
    await client.query(sql);
    await client.query("insert into teams (id,institution_id,event_id) values (30,1,null)");
    assert.equal((await client.query("select event_id from teams where id=10")).rows[0].event_id, 1);
    await client.query(`
      insert into team_positions (id,institution_id,team_id,role_title,spots_total)
        values (100,1,10,'Frontend developer',2);
      insert into team_join_requests (institution_id,team_id,position_id,applicant_id,message)
        values (1,10,100,1,'I can help');
      insert into external_events (institution_id,posted_by_team_id,event_name,event_date,external_link)
        values (1,10,'Regional hackathon','2099-05-10','https://example.com/event');
    `);
    await client.query(sql);
    assert.equal((await client.query("select role_title from team_positions")).rows[0].role_title, "Frontend developer");
    assert.equal((await client.query("select status from team_join_requests")).rows[0].status, "pending");
    assert.equal((await client.query("select event_name from external_events")).rows[0].event_name, "Regional hackathon");
    assert.deepEqual((await client.query("select * from registrations")).rows, [{ id: 42 }]);
    await assert.rejects(
      client.query("insert into team_join_requests (institution_id,team_id,position_id,applicant_id) values (1,10,100,2)"),
      /team_request_applicant_tenant_fk/,
    );
    await assert.rejects(
      client.query("update team_positions set spots_total=0 where id=100"),
      /position_capacity_valid/,
    );
    await assert.rejects(
      client.query("update external_events set is_external=false where posted_by_team_id=10"),
      /external_event_label_required/,
    );
    await client.query("delete from teams where id=10");
    assert.equal((await client.query("select * from team_positions")).rowCount, 0);
    assert.equal((await client.query("select * from team_join_requests")).rowCount, 0);
    assert.equal((await client.query("select * from external_events")).rowCount, 0);
    assert.equal((await client.query("select * from registrations")).rowCount, 1);
  } finally {
    await client.query(`reset search_path; drop schema if exists "${schema}" cascade`);
    client.release(true);
    await pool.end();
  }
});
