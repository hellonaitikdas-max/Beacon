import { Router, type IRouter } from "express";
import healthRouter from "./health";
import onboardingRouter from "./onboarding";
import workspaceRouter from "./workspace";
import eventsRouter from "./events";

const router: IRouter = Router();

router.use(healthRouter);
router.use(onboardingRouter);
router.use(eventsRouter);
router.use(workspaceRouter);

export default router;
