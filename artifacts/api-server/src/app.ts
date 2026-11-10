import express, { type Express, type ErrorRequestHandler } from "express";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import { CLERK_PROXY_PATH, clerkProxyMiddleware, getClerkProxyHost } from "./middlewares/clerkProxyMiddleware";
import { HttpError } from "./lib/tenant";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
    try {
      if (new URL(origin).host !== host) {
        res.status(403).json({ error: "Cross-origin requests are not permitted." }); return;
      }
    } catch { res.status(403).json({ error: "Invalid origin." }); return; }
  }
  next();
});
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use("/api", router);
app.use("/api", (_req, res) => { res.status(404).json({ error: "API endpoint not found." }); });
const handleError: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) { res.status(err.status).json({ error: err.message }); return; }
  if (err?.type === "entity.parse.failed") { res.status(400).json({ error: "Invalid JSON request." }); return; }
  if (err?.code === "23505" || err?.cause?.code === "23505") { res.status(409).json({ error: "This account or entry already exists. Reload and try again." }); return; }
  req.log.error({ err }, "Request failed");
  res.status(500).json({ error: "Something went wrong. Please try again." });
};
app.use(handleError);

export default app;
