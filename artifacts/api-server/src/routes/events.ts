import { Router, type IRouter } from "express";
import {
  ListEventsQueryParams, ListEventsResponse, CreateEventBody, CreateEventResponse,
  ListMyEventsResponse, ListReviewEventsQueryParams, ListReviewEventsResponse,
  GetEventSummaryResponse, GetEventParams, GetEventResponse, UpdateEventParams,
  UpdateEventBody, UpdateEventResponse, ReviewEventParams, ReviewEventBody, ReviewEventResponse,
  ListSavedEventsResponse, SaveEventParams, SaveEventResponse, UnsaveEventParams, UnsaveEventResponse,
  DeleteEventParams, DeleteEventBody,
} from "@workspace/api-zod";
import { requireIdentity, requireMembership, HttpError } from "../lib/tenant";
import { discoverEvents, savedEvents, ownEvents, reviewQueue, eventSummary, findEvent, submitEvent, reviseEvent, removeEvent, decideEvent, validCalendarDate } from "../lib/events";
import { setEventSaved } from "../lib/saved-events";

const router: IRouter = Router();
router.use(["/events", "/organiser/events", "/review/events", "/saved-events"], requireIdentity, requireMembership);

function requireTimestamp(body: unknown) {
  const raw = (body as { registrationDeadline?: unknown } | null)?.registrationDeadline;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw) || !validCalendarDate(raw.slice(0, 10))) throw new HttpError(400, "Registration deadline must be a valid ISO timestamp with a timezone.");
}

router.get("/events", async (req, res): Promise<void> => {
  const parsed = ListEventsQueryParams.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, "Check the search text, category and date filters.");
  res.json(ListEventsResponse.parse(await discoverEvents(req.member, parsed.data)));
});
router.get("/saved-events", async (req, res): Promise<void> => {
  res.json(ListSavedEventsResponse.parse(await savedEvents(req.member)));
});
router.put("/events/:id/saved", async (req, res): Promise<void> => {
  const parsed = SaveEventParams.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid event identifier.");
  res.json(SaveEventResponse.parse(await setEventSaved(req.member, parsed.data.id, true)));
});
router.delete("/events/:id/saved", async (req, res): Promise<void> => {
  const parsed = UnsaveEventParams.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid event identifier.");
  res.json(UnsaveEventResponse.parse(await setEventSaved(req.member, parsed.data.id, false)));
});
router.post("/events", async (req, res): Promise<void> => {
  requireTimestamp(req.body);
  const parsed = CreateEventBody.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Check all required event fields and their limits.");
  res.status(201).json(CreateEventResponse.parse(await submitEvent(req.member, parsed.data)));
});
router.get("/organiser/events", async (req, res): Promise<void> => {
  res.json(ListMyEventsResponse.parse(await ownEvents(req.member)));
});
router.get("/review/events", async (req, res): Promise<void> => {
  const parsed = ListReviewEventsQueryParams.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, "Choose a valid review status.");
  res.json(ListReviewEventsResponse.parse(await reviewQueue(req.member, parsed.data.status)));
});
router.get("/events/summary", async (req, res): Promise<void> => {
  res.json(GetEventSummaryResponse.parse(await eventSummary(req.member)));
});
router.get("/events/:id", async (req, res): Promise<void> => {
  const parsed = GetEventParams.safeParse(req.params);
  if (!parsed.success) throw new HttpError(400, "Invalid event identifier.");
  res.json(GetEventResponse.parse(await findEvent(req.member, parsed.data.id)));
});
router.put("/events/:id", async (req, res): Promise<void> => {
  requireTimestamp(req.body);
  const params = UpdateEventParams.safeParse(req.params);
  const parsed = UpdateEventBody.safeParse(req.body);
  if (!params.success || !parsed.success) throw new HttpError(400, "Check all event fields and reload if the event version is missing.");
  res.json(UpdateEventResponse.parse(await reviseEvent(req.member, params.data.id, parsed.data, parsed.data.expectedVersion)));
});
router.post("/events/:id/review", async (req, res): Promise<void> => {
  const params = ReviewEventParams.safeParse(req.params);
  const parsed = ReviewEventBody.safeParse(req.body);
  if (!params.success || !parsed.success) throw new HttpError(400, "Choose a valid decision, feedback and event version.");
  res.json(ReviewEventResponse.parse(await decideEvent(req.member, params.data.id, parsed.data)));
});
router.delete("/events/:id", async (req, res): Promise<void> => {
  const params = DeleteEventParams.safeParse(req.params);
  const parsed = DeleteEventBody.safeParse(req.body);
  if (!params.success || !parsed.success) throw new HttpError(400, "Provide the event version and an optional note of at most 200 characters.");
  await removeEvent(req.member, params.data.id, parsed.data.expectedVersion, parsed.data.note);
  res.sendStatus(204);
});
export default router;
