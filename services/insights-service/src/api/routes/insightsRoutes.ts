import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { InsightsService } from "../../application/insightsService";
import { ValidationError } from "../../domain/insights";
import { JwtVerifier } from "../../infrastructure/jwtVerifier";
import { authenticateJwt } from "../middleware/auth";

const daysQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30)
});

const limitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

export function createInsightsRouter(
  insightsService: InsightsService,
  jwtVerifier: JwtVerifier
): Router {
  const router = Router();
  const requireAuth = authenticateJwt(jwtVerifier);

  router.use(requireAuth);

  router.get("/summary", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json(await insightsService.getSummary());
    } catch (err) {
      next(err);
    }
  });

  router.get("/by-type", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ items: await insightsService.getByType() });
    } catch (err) {
      next(err);
    }
  });

  router.get("/daily", async (req: Request, res: Response, next: NextFunction) => {
    const parsed = daysQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(new ValidationError("Invalid days query parameter"));
      return;
    }
    try {
      res.status(200).json({ items: await insightsService.getDaily(parsed.data.days) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/top-vendors", async (req: Request, res: Response, next: NextFunction) => {
    const parsed = limitQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      next(new ValidationError("Invalid limit query parameter"));
      return;
    }
    try {
      res.status(200).json({ items: await insightsService.getTopVendors(parsed.data.limit) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
