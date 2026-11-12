import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";

test("ordered legacy reconciliation preserves events, receipts and travel notifications across repeat runs", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const schema = `campus_upgrade_${randomUUID().replaceAll("-", "")}`;
  try {
    await client.query(`create schema "${schema}"; set search_path to "${schema}"`);
    await client.query(`
      create table institutions(id integer primary key);
      create table members(id integer primary key,institution_id integer not null,unique(id,institution_id));
      create table events(id integer primary key,institution_id integer not null,title text not null,
        participation_type text not null,max_team_size integer,venue text not null,date date not null,
        start_time text not null,end_time text not null,status text not null,unique(id,institution_id));
      create table teams(id integer primary key,institution_id integer not null,event_id integer not null);
      create table registrations(id integer primary key,event_id integer,member_id integer);
      insert into institutions values(1),(2);
      insert into members values(1,1),(2,2);
      insert into events values
        (1,1,'Original team event','team',4,'Legacy Hall','2099-01-10','10:00','12:00','approved'),
        (2,1,'Original overlapping event','individual',null,'Legacy Hall','2099-01-10','11:00','13:00','pending');
      insert into teams values(1,1,1);
      insert into registrations values(42,1,1);
    `);
    const files = ["001-minimum-team-size.sql", "002-verified-travel.sql", "003-campus-community.sql",
      "004-alerts-opportunities.sql", "005-team-recruitment.sql", "006-event-community-upgrade.sql"];
    for (let pass = 0; pass < 2; pass++) {
      for (const file of files) await client.query(await readFile(new URL(`../dev-migrations/${file}`, import.meta.url), "utf8"));
      if (pass === 0) {
        await client.query(`
          insert into notifications(institution_id,recipient_id,kind,source_key,title,body,href,read_at) values
            (1,1,'travel_match','travel:match:1:2','Trip match','Contact shared.','/workspace/travel/2','2026-01-01T00:00:00Z'),
            (1,1,'travel_link_request','travel:link-request:2:1','Ride request','Please coordinate.','/workspace/travel/2',null);
        `);
      }
    }
    const notices = (await client.query("select kind,read_at from notifications order by id")).rows;
    assert.deepEqual(notices.map((n) => n.kind), ["travel_match", "travel_link_request"]);
    assert.equal(notices[0].read_at.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(notices[1].read_at, null);
    await assert.rejects(client.query(`
      insert into notifications(institution_id,recipient_id,kind,source_key,title,body,href)
      values(1,1,'unsupported_kind','invalid','Invalid','Rejected.','/workspace/travel/2')
    `), /notification_kind_supported/);
    assert.deepEqual((await client.query("select * from registrations")).rows, [{ id: 42, event_id: 1, member_id: 1 }]);
    const events = (await client.query("select title,venue,venue_id,min_team_size from events order by id")).rows;
    assert.equal(events[0].title, "Original team event");
    assert.equal(events[1].title, "Original overlapping event");
    assert.equal(events[0].venue_id, events[1].venue_id);
    assert.equal(events[0].venue, "Legacy Hall");
    assert.equal(events[0].min_team_size, 1);
    assert.ok((await client.query("select count(*)::int as n from venues where institution_id=1")).rows[0].n >= 80);
    await client.query("insert into directory_sections(id,institution_id,name) values(1,1,'Courses'),(2,2,'Other campus')");
    await assert.rejects(client.query("insert into directory_sections(id,institution_id,name,parent_id) values(3,1,'Invalid',2)"), /section_parent_tenant_fk/);
    await assert.rejects(client.query("insert into event_contacts(institution_id,event_id,member_id) values(1,1,2)"), /contact_member_tenant_fk/);
    const foreignVenue = (await client.query("select id from venues where institution_id=2 limit 1")).rows[0].id;
    await assert.rejects(client.query("update events set venue_id=$1 where id=1", [foreignVenue]), /event_venue_tenant_fk/);
    await client.query("insert into events(id,institution_id,title,participation_type,venue,date,start_time,end_time,status) values(3,1,'Volunteer drive','volunteer','Legacy Hall','2099-01-11','10:00','11:00','pending')");
    await client.query("insert into event_contacts(institution_id,event_id,member_id) values(1,3,1)");
    assert.equal((await client.query("select status from event_contacts")).rows[0].status, "pending");
  } finally {
    await client.query(`reset search_path; drop schema if exists "${schema}" cascade`);
    client.release(true);
    await pool.end();
  }
});
