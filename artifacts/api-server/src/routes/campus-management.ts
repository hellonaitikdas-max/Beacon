import { Router, type IRouter } from "express";
import * as v from "@workspace/api-zod";
import { requireIdentity, requireMembership, HttpError } from "../lib/tenant";
import { addVenues, editVenue, listVenues, venueConflicts } from "../lib/venues";
import { listSections, saveSection, deleteSection } from "../lib/directory-sections";
import { contactCandidates, respondContact } from "../lib/event-contacts";
import { externalBoard } from "../lib/external-board";
import { withdrawVolunteer } from "../lib/registrations";
import { createSamples, removeSamples, sampleStatus } from "../lib/development-samples";

const router: IRouter = Router();
router.use(["/venues", "/venue-conflicts", "/directory-sections", "/external-board", "/event-contacts", "/development/samples"], requireIdentity, requireMembership);
router.get("/venues", async (req, res): Promise<void> => { res.json(v.ListVenuesResponse.parse(await listVenues(req.member))); });
router.post("/venues", async (req, res): Promise<void> => {
  const input = v.AddVenuesBody.safeParse(req.body);
  if (!input.success) throw new HttpError(400, "Provide a list of valid venue names.");
  res.json(v.AddVenuesResponse.parse(await addVenues(req.member, input.data.names)));
});
router.patch("/venues/:id", async (req, res): Promise<void> => {
  const p = v.UpdateVenueParams.safeParse(req.params), b = v.UpdateVenueBody.safeParse(req.body);
  if (!p.success || !b.success) throw new HttpError(400, "Check the venue and its name.");
  res.json(v.UpdateVenueResponse.parse(await editVenue(req.member, p.data.id, b.data)));
});
router.get("/venue-conflicts", async (req, res): Promise<void> => { res.json(v.ListVenueConflictsResponse.parse(await venueConflicts(req.member))); });
router.get("/directory-sections", async (req, res): Promise<void> => { res.json(v.ListDirectorySectionsResponse.parse(await listSections(req.member))); });
router.post("/directory-sections", async (req, res): Promise<void> => {
  const b = v.CreateDirectorySectionBody.safeParse(req.body);
  if (!b.success) throw new HttpError(400, "Choose a name and parent section.");
  res.status(201).json(v.CreateDirectorySectionResponse.parse(await saveSection(req.member, b.data)));
});
router.patch("/directory-sections/:id", async (req, res): Promise<void> => {
  const p = v.UpdateDirectorySectionParams.safeParse(req.params), b = v.UpdateDirectorySectionBody.safeParse(req.body);
  if (!p.success || !b.success) throw new HttpError(400, "Check the section details.");
  res.json(v.UpdateDirectorySectionResponse.parse(await saveSection(req.member, b.data, p.data.id)));
});
router.delete("/directory-sections/:id", async (req, res): Promise<void> => {
  const p = v.DeleteDirectorySectionParams.safeParse(req.params);
  if (!p.success) throw new HttpError(400, "Invalid section.");
  await deleteSection(req.member, p.data.id); res.sendStatus(204);
});
router.get("/external-board", async (req, res): Promise<void> => { res.json(v.ListExternalBoardResponse.parse(await externalBoard(req.member))); });
router.get("/event-contacts/members", async (req, res): Promise<void> => {
  const p = v.ListContactCandidatesQueryParams.safeParse(req.query);
  if (!p.success) throw new HttpError(400, "Search must be 100 characters or fewer.");
  res.json(v.ListContactCandidatesResponse.parse(await contactCandidates(req.member, p.data.q)));
});
router.put("/event-contacts/:id/response", async (req, res): Promise<void> => {
  const p = v.RespondContactInvitationParams.safeParse(req.params), b = v.RespondContactInvitationBody.safeParse(req.body);
  if (!p.success || !b.success) throw new HttpError(400, "Choose accept or decline.");
  res.json(v.RespondContactInvitationResponse.parse(await respondContact(req.member, p.data.id, b.data.decision)));
});
router.post("/events/:id/registration/withdraw", requireIdentity, requireMembership, async (req, res): Promise<void> => {
  const p = v.WithdrawVolunteerRegistrationParams.safeParse(req.params);
  if (!p.success) throw new HttpError(400, "Invalid event.");
  await withdrawVolunteer(req.member, p.data.id); res.sendStatus(204);
});
router.get("/development/samples", async (req, res): Promise<void> => { res.json(v.GetSampleStatusResponse.parse(await sampleStatus(req.member))); });
router.post("/development/samples", async (req, res): Promise<void> => { res.json(v.CreateSamplesResponse.parse(await createSamples(req.member))); });
router.delete("/development/samples", async (req, res): Promise<void> => { res.json(v.RemoveSamplesResponse.parse(await removeSamples(req.member))); });
export default router;
