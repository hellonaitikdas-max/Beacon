import { Router, type IRouter } from "express";
import {
  GetEventRegistrationParams, GetEventRegistrationResponse, RegisterForEventParams, RegisterForEventBody, RegisterForEventResponse,
  CreateEventTeamParams, CreateEventTeamBody, CreateEventTeamResponse, GetEventParticipantsParams, GetEventParticipantsResponse, ListMyRegistrationsResponse,
} from "@workspace/api-zod";
import { HttpError, requireIdentity, requireMembership } from "../lib/tenant";
import { registrationContext, registerEvent, createEventTeam, eventParticipants, myRegistrations } from "../lib/registrations";

const router: IRouter = Router();
router.use(["/events/:id/registration", "/events/:id/teams", "/organiser/events/:id/registrations", "/my-registrations"], requireIdentity, requireMembership);
router.get("/events/:id/registration", async (req, res): Promise<void> => {
  const params = GetEventRegistrationParams.safeParse(req.params);
  if (!params.success) throw new HttpError(400, "Invalid event identifier.");
  res.json(GetEventRegistrationResponse.parse(await registrationContext(req.member, params.data.id)));
});
router.post("/events/:id/registration", async (req, res): Promise<void> => {
  const params = RegisterForEventParams.safeParse(req.params);
  const body = RegisterForEventBody.safeParse(req.body);
  if (!params.success || !body.success) throw new HttpError(400, "Choose the correct participation type and reload the current event version.");
  res.status(201).json(RegisterForEventResponse.parse(await registerEvent(req.member, params.data.id, body.data)));
});
router.post("/events/:id/teams", async (req, res): Promise<void> => {
  const params = CreateEventTeamParams.safeParse(req.params);
  const body = CreateEventTeamBody.safeParse(req.body);
  if (!params.success || !body.success) throw new HttpError(400, "Check the team name and description.");
  res.status(201).json(CreateEventTeamResponse.parse(await createEventTeam(req.member, params.data.id, body.data)));
});
router.get("/organiser/events/:id/registrations", async (req, res): Promise<void> => {
  const params = GetEventParticipantsParams.safeParse(req.params);
  if (!params.success) throw new HttpError(400, "Invalid event identifier.");
  res.json(GetEventParticipantsResponse.parse(await eventParticipants(req.member, params.data.id)));
});
router.get("/my-registrations", async (req, res): Promise<void> => {
  res.json(ListMyRegistrationsResponse.parse(await myRegistrations(req.member)));
});
export default router;
