import test from "node:test";
import assert from "node:assert/strict";
// Exercise the browser's pure utility without making it an API-server build
// dependency (the two artifacts deliberately have separate rootDir/lib sets).
const { getGoogleCalendarUrl, istToUtcCompact } = await import(
  new URL("../../../beacon/src/lib/calendar.ts", import.meta.url).href
);

const event = {
  title: "Robotics & AI / भारत + prototypes?",
  description: "Bring a notebook.\nMaterials: copper & sensors #2",
  date: "2028-01-01", startTime: "00:15", endTime: "02:00",
  venue: "Lab #3 / https://meet.example.com/a?x=1&y=2",
  registrationDeadline: "2027-12-31T12:30:00Z",
};

test("calendar draft encodes exact text, venue, deadline and IST times across UTC date/year rollover", () => {
  const url = new URL(getGoogleCalendarUrl(event));
  assert.equal(url.origin + url.pathname, "https://calendar.google.com/calendar/render");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("text"), event.title);
  assert.equal(url.searchParams.get("location"), event.venue);
  assert.equal(url.searchParams.get("dates"), "20271231T184500Z/20271231T203000Z");
  assert.equal(url.searchParams.get("ctz"), "Asia/Kolkata");
  assert.equal(url.searchParams.get("details"), `${event.description}\n\nRegistration deadline: 2027.12.31 18:00 IST (Asia/Kolkata, UTC+05:30)`);
  assert.deepEqual([...url.searchParams.keys()].sort(), ["action", "ctz", "dates", "details", "location", "text"]);
  const extra = { ...event, adminFeedback: "PRIVATE FACULTY NOTE", inviteCode: "PRIVATE INVITE", authId: "PRIVATE ID" };
  assert.ok(!getGoogleCalendarUrl(extra).includes("PRIVATE"));
});

test("calendar timestamps are independent of browser/server timezone and reject invalid schedules", () => {
  assert.equal(istToUtcCompact("2028-02-29", "10:00"), "20280229T043000Z");
  assert.throws(() => istToUtcCompact("2028-02-30", "10:00"));
  assert.throws(() => istToUtcCompact("2027-02-29", "10:00"));
  assert.throws(() => istToUtcCompact("2028-01-01", "24:00"));
  assert.throws(() => getGoogleCalendarUrl({ ...event, endTime: "00:15" }));
  assert.throws(() => getGoogleCalendarUrl({ ...event, registrationDeadline: "not-a-date" }));
});

test("calendar drafts retain event instants in other viewer timezones", () => {
  const originalTimezone = process.env.TZ;
  try {
    const expected = getGoogleCalendarUrl(event);
    for (const timezone of ["UTC", "America/Los_Angeles", "Europe/Zurich", "Asia/Tokyo"]) {
      process.env.TZ = timezone;
      assert.equal(getGoogleCalendarUrl(event), expected, timezone);
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test("equivalent registration deadline offsets yield the same calendar description", () => {
  assert.equal(
    getGoogleCalendarUrl({ ...event, registrationDeadline: "2027-12-31T18:00:00+05:30" }),
    getGoogleCalendarUrl(event),
  );
});
