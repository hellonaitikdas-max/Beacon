import { Router, type IRouter } from "express";
import * as schema from "@workspace/api-zod";
import { HttpError, requireIdentity, requireMembership } from "../lib/tenant";
import { travelOptions } from "../lib/travel-context";
import { listTravelRoutes, getTravelRoute } from "../lib/travel-reads";
import { createTravelRoute, updateTravelRoute, deleteTravelRoute, setTravelTeam, requestTravelLink } from "../lib/travel-writes";

const router: IRouter = Router();
router.use("/travel", requireIdentity, requireMembership);
function parse<T>(validator: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }, input: unknown): T {
  const result = validator.safeParse(input);
  if (!result.success) throw new HttpError(400, "Check the travel fields and identifiers.");
  return result.data;
}
router.get("/travel/options", async (req, res) => {
  res.json(schema.GetTravelOptionsResponse.parse(await travelOptions(req.member)));
});
router.get("/travel/routes", async (req, res) => {
  res.json(schema.ListTravelRoutesResponse.parse(await listTravelRoutes(req.member)));
});
router.post("/travel/routes", async (req, res) => {
  res.status(201).json(schema.CreateTravelRouteResponse.parse(await createTravelRoute(req.member, parse(schema.CreateTravelRouteBody, req.body))));
});
router.get("/travel/routes/:id", async (req, res) => {
  const { id } = parse(schema.GetTravelRouteParams, req.params);
  res.json(schema.GetTravelRouteResponse.parse(await getTravelRoute(req.member, id)));
});
router.post("/travel/routes/:id/matches/:matchId/request", async (req, res) => {
  const { id, matchId } = parse(schema.RequestTravelLinkParams, req.params);
  res.json(schema.RequestTravelLinkResponse.parse(await requestTravelLink(req.member, id, matchId)));
});
router.put("/travel/routes/:id", async (req, res) => {
  const { id } = parse(schema.UpdateTravelRouteParams, req.params);
  const body = parse(schema.UpdateTravelRouteBody, req.body);
  res.json(schema.UpdateTravelRouteResponse.parse(await updateTravelRoute(req.member, id, body, body.expectedVersion)));
});
router.delete("/travel/routes/:id", async (req, res) => {
  const { id } = parse(schema.DeleteTravelRouteParams, req.params);
  const body = parse(schema.DeleteTravelRouteBody, req.body);
  await deleteTravelRoute(req.member, id, body.expectedVersion);
  res.sendStatus(204);
});
router.put("/travel/routes/:id/teams/:teamId", async (req, res) => {
  const { id, teamId } = parse(schema.LinkTravelTeamParams, req.params);
  res.json(schema.LinkTravelTeamResponse.parse(await setTravelTeam(req.member, id, teamId, true)));
});
router.delete("/travel/routes/:id/teams/:teamId", async (req, res) => {
  const { id, teamId } = parse(schema.UnlinkTravelTeamParams, req.params);
  res.json(schema.UnlinkTravelTeamResponse.parse(await setTravelTeam(req.member, id, teamId, false)));
});
export default router;
