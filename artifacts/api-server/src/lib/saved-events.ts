import { and, eq, sql } from "drizzle-orm";
import { db, eventsTable, savedEventsTable, type Member } from "@workspace/db";
import { HttpError } from "./tenant";

/** Explicit desired state, not a toggle: retries must never reverse a bookmark. */
export async function setEventSaved(actor: Member, eventId: number, isSaved: boolean) {
  return db.transaction(async (tx) => {
    // Serialize this member's bookmark writes across tabs/sessions.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('beacon-bookmarks'), ${actor.id})`);
    // Hold approval stable until the save commits; moderation/editing takes an
    // incompatible row lock. Unsave remains allowed after approval is withdrawn.
    const [event] = await tx.select({ id: eventsTable.id, status: eventsTable.status })
      .from(eventsTable).where(and(eq(eventsTable.id, eventId), eq(eventsTable.institutionId, actor.institutionId))).for("share");
    if (!event) throw new HttpError(404, "Event not found.");
    if (isSaved) {
      if (event.status !== "approved") throw new HttpError(409, "This event is no longer approved. Refresh the timetable before saving it.");
      await tx.insert(savedEventsTable).values({ institutionId: actor.institutionId, memberId: actor.id, eventId })
        .onConflictDoNothing({ target: [savedEventsTable.institutionId, savedEventsTable.memberId, savedEventsTable.eventId] });
    } else {
      await tx.delete(savedEventsTable).where(and(
        eq(savedEventsTable.institutionId, actor.institutionId),
        eq(savedEventsTable.memberId, actor.id),
        eq(savedEventsTable.eventId, eventId),
      ));
    }
    return { eventId, isSaved };
  });
}
