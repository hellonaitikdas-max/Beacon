import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import * as schema from "@workspace/api-zod";
import { HttpError, requireIdentity, requireMembership, requireAdmin } from "../lib/tenant";
import { listChat, postChat, deleteChat, listGroups, submitGroup, reviewGroup, deleteGroup, groupLink } from "../lib/community";

const router: IRouter = Router();
router.use("/community", requireIdentity, requireMembership);
const limitWrites = rateLimit({
  windowMs: 60_000, limit: 30, keyGenerator: (req) => String(req.member.id),
  standardHeaders: "draft-7", legacyHeaders: false,
  message: { error: "Too many community posts. Try again in a minute." },
});
function parse<T>(validator: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }, input: unknown): T {
  const result = validator.safeParse(input);
  if (!result.success) throw new HttpError(400, "Check the community fields and identifiers.");
  return result.data;
}
router.get("/community/messages", async (req, res): Promise<void> => {
  const { beforeId } = parse(schema.ListChatMessagesQueryParams, req.query);
  res.json(schema.ListChatMessagesResponse.parse(await listChat(req.member, beforeId)));
});
router.post("/community/messages", limitWrites, async (req, res): Promise<void> => {
  const { body } = parse(schema.PostChatMessageBody, req.body);
  res.status(201).json(schema.PostChatMessageResponse.parse(await postChat(req.member, body)));
});
router.delete("/community/messages/:id", requireAdmin, async (req, res): Promise<void> => {
  const { id } = parse(schema.DeleteChatMessageParams, req.params);
  await deleteChat(req.member, id);
  res.sendStatus(204);
});
router.get("/community/groups", async (req, res): Promise<void> => {
  const { scope = "directory", q } = parse(schema.ListCampusGroupsQueryParams, req.query);
  res.json(schema.ListCampusGroupsResponse.parse(await listGroups(req.member, scope, q)));
});
router.post("/community/groups", limitWrites, async (req, res): Promise<void> => {
  res.status(201).json(schema.SubmitCampusGroupResponse.parse(await submitGroup(req.member, parse(schema.SubmitCampusGroupBody, req.body))));
});
router.put("/community/groups/:id/review", requireAdmin, async (req, res): Promise<void> => {
  const { id } = parse(schema.ReviewCampusGroupParams, req.params);
  const { decision } = parse(schema.ReviewCampusGroupBody, req.body);
  res.json(schema.ReviewCampusGroupResponse.parse(await reviewGroup(req.member, id, decision)));
});
router.delete("/community/groups/:id", requireAdmin, async (req, res): Promise<void> => {
  const { id } = parse(schema.DeleteCampusGroupParams, req.params);
  await deleteGroup(req.member, id);
  res.sendStatus(204);
});
router.get("/community/groups/:id/link", async (req, res): Promise<void> => {
  const { id } = parse(schema.GetCampusGroupLinkParams, req.params);
  res.json(schema.GetCampusGroupLinkResponse.parse(await groupLink(req.member, id)));
});
export default router;
