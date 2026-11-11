import { Router, type IRouter } from "express";
import teamsRouter from "./teams";
import healthRouter from "./health";
import onboardingRouter from "./onboarding";
import workspaceRouter from "./workspace";
import eventsRouter from "./events";
import registrationsRouter from "./registrations";
import travelRouter from "./travel";
import communityRouter from "./community";
import notificationsRouter from "./notifications";
import campusManagementRouter from "./campus-management";

const router: IRouter = Router();
router.use(campusManagementRouter);
router.use(communityRouter);
router.use(notificationsRouter);
router.use(teamsRouter);
router.use(travelRouter);

router.use(healthRouter);
router.use(onboardingRouter);
router.use(eventsRouter);
router.use(registrationsRouter);
router.use(workspaceRouter);

export default router;
