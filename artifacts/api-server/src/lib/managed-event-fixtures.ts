// Existing lifecycle suites are not booking tests. Give each fixture event a
// real managed room so those suites do not accidentally double-book one hall.
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, venuesTable, type Member } from "@workspace/db";
import type { EventInput } from "@workspace/api-zod";
import { submitEvent, reviseEvent, findEvent } from "./events";
import { venueKey } from "./venues";

const originalNames = new Map<number, string>();
export async function clearFixtureVenues(ids: number[]) {
  await db.delete(venuesTable).where(inArray(venuesTable.institutionId, ids));
}
async function fixtureVenue(actor: Member, label: string) {
  const [existing] = await db.select().from(venuesTable).where(and(eq(venuesTable.institutionId, actor.institutionId), eq(venuesTable.nameKey, venueKey(label))));
  const name = existing ? `${label} fixture ${randomUUID().slice(0, 8)}` : label;
  const [venue] = await db.insert(venuesTable).values({ institutionId: actor.institutionId, name, nameKey: venueKey(name) }).returning();
  return venue!;
}
export async function submitFixtureEvent(actor: Member, input: EventInput) {
  const venue = await fixtureVenue(actor, input.venue);
  const event = await submitEvent(actor, { ...input, venueId: venue.id, venue: venue.name });
  originalNames.set(event.id, input.venue);
  return event;
}
export async function reviseFixtureEvent(actor: Member, id: number, input: EventInput, version: number) {
  const current = await findEvent(actor, id);
  const venue = input.venue === originalNames.get(id) ? { id: current.venueId, name: current.venue } : await fixtureVenue(actor, input.venue);
  return reviseEvent(actor, id, { ...input, venueId: venue.id, venue: venue.name }, version);
}
