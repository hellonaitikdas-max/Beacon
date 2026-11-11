import { Router, type IRouter } from "express";
import * as schema from "@workspace/api-zod";
import { requireIdentity, requireMembership } from "../lib/tenant";
import { HttpError } from "../lib/tenant";
import { listRecruitmentTeams, recruitmentTeam, myTeamApplications } from "../lib/team-reads";
import { createRecruitmentTeam, updateRecruitmentTeam, deleteRecruitmentTeam, saveTeamPosition, deleteTeamPosition } from "../lib/teams";
import { applyToTeam, reviewTeamApplication, withdrawTeamApplication } from "../lib/team-applications";

const router: IRouter = Router();
router.use(["/teams", "/my-team-applications"], requireIdentity, requireMembership);

// Safe-parse all boundary inputs, including nested role/request identifiers.
function parse<T>(validator: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }, input: unknown): T {
  const result = validator.safeParse(input);
  if (!result.success) throw new HttpError(400, "Check the submitted fields and identifiers.");
  return result.data;
}

router.get("/teams", async (req, res): Promise<void> => {
  res.json(schema.ListTeamsResponse.parse(await listRecruitmentTeams(req.member)));
});
router.get("/my-team-applications", async (req, res): Promise<void> => {
  res.json(schema.ListMyTeamApplicationsResponse.parse(await myTeamApplications(req.member)));
});
router.post("/teams", async (req, res): Promise<void> => {
  const body = parse(schema.CreateRecruitmentTeamBody, req.body);
  res.status(201).json(schema.CreateRecruitmentTeamResponse.parse(await createRecruitmentTeam(req.member, body)));
});
router.get("/teams/:id", async (req, res): Promise<void> => {
  const { id } = parse(schema.GetRecruitmentTeamParams, req.params);
  res.json(schema.GetRecruitmentTeamResponse.parse(await recruitmentTeam(req.member, id)));
});
router.patch("/teams/:id", async (req, res): Promise<void> => {
  const { id } = parse(schema.UpdateRecruitmentTeamParams, req.params);
  res.json(schema.UpdateRecruitmentTeamResponse.parse(await updateRecruitmentTeam(req.member, id, parse(schema.UpdateRecruitmentTeamBody, req.body))));
});
router.delete("/teams/:id", async (req, res): Promise<void> => {
  const { id } = parse(schema.DeleteRecruitmentTeamParams, req.params);
  await deleteRecruitmentTeam(req.member, id); res.sendStatus(204);
});
router.post("/teams/:id/positions", async (req, res): Promise<void> => {
  const { id } = parse(schema.CreateTeamPositionParams, req.params);
  res.json(schema.CreateTeamPositionResponse.parse(await saveTeamPosition(req.member, id, parse(schema.CreateTeamPositionBody, req.body))));
});
router.patch("/teams/:id/positions/:positionId", async (req, res): Promise<void> => {
  const { id, positionId } = parse(schema.UpdateTeamPositionParams, req.params);
  res.json(schema.UpdateTeamPositionResponse.parse(await saveTeamPosition(req.member, id, parse(schema.UpdateTeamPositionBody, req.body), positionId)));
});
router.delete("/teams/:id/positions/:positionId", async (req, res): Promise<void> => {
  const { id, positionId } = parse(schema.DeleteTeamPositionParams, req.params);
  await deleteTeamPosition(req.member, id, positionId); res.sendStatus(204);
});
router.post("/teams/:id/applications", async (req, res): Promise<void> => {
  const { id } = parse(schema.ApplyToTeamParams, req.params);
  res.json(schema.ApplyToTeamResponse.parse(await applyToTeam(req.member, id, parse(schema.ApplyToTeamBody, req.body))));
});
router.patch("/teams/:id/applications/:requestId", async (req, res): Promise<void> => {
  const { id, requestId } = parse(schema.ReviewTeamApplicationParams, req.params);
  const { decision } = parse(schema.ReviewTeamApplicationBody, req.body);
  res.json(schema.ReviewTeamApplicationResponse.parse(await reviewTeamApplication(req.member, id, requestId, decision)));
});
router.delete("/teams/:id/applications/:requestId", async (req, res): Promise<void> => {
  const { id, requestId } = parse(schema.WithdrawTeamApplicationParams, req.params);
  await withdrawTeamApplication(req.member, id, requestId); res.sendStatus(204);
});
export default router;
