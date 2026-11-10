import { Router, type IRouter } from "express";
import {
  ListNotificationsResponse, SetNotificationReadParams, SetNotificationReadBody,
  SetNotificationReadResponse, MarkAllNotificationsReadResponse,
  ListPersonalizedOpportunitiesResponse,
} from "@workspace/api-zod";
import { requireIdentity, requireMembership, HttpError } from "../lib/tenant";
import { listNotifications, markAllNotificationsRead, setNotificationRead } from "../lib/notifications";
import { personalizedOpportunities } from "../lib/opportunities";

const router: IRouter = Router();
router.use(["/notifications", "/opportunities"], requireIdentity, requireMembership);

router.get("/notifications", async (req, res): Promise<void> => {
  res.json(ListNotificationsResponse.parse(await listNotifications(req.member)));
});

router.patch("/notifications/read-all", async (req, res): Promise<void> => {
  res.json(MarkAllNotificationsReadResponse.parse(await markAllNotificationsRead(req.member)));
});

router.patch("/notifications/:id/read", async (req, res): Promise<void> => {
  const params = SetNotificationReadParams.safeParse(req.params);
  const body = SetNotificationReadBody.safeParse(req.body);
  if (!params.success || !body.success) throw new HttpError(400, "Choose a valid notification and read state.");
  res.json(SetNotificationReadResponse.parse(await setNotificationRead(req.member, params.data.id, body.data.isRead)));
});

router.get("/opportunities", async (req, res): Promise<void> => {
  res.json(ListPersonalizedOpportunitiesResponse.parse(await personalizedOpportunities(req.member)));
});

export default router;
