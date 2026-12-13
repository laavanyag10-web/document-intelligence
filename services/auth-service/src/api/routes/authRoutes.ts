import { NextFunction, Response, Router } from "express";
import { AuthService } from "../../application/authService";
import { loginSchema, refreshSchema, registerSchema } from "../../application/schemas";
import { TokenService } from "../../infrastructure/security";
import { AuthenticatedRequest, authenticateJwt, requireRoles } from "../middleware/auth";
import { validateBody } from "../middleware/validate";

export function createAuthRouter(authService: AuthService, tokenService: TokenService): Router {
  const router = Router();
  const requireAuth = authenticateJwt(tokenService);

  router.post(
    "/register",
    requireAuth,
    requireRoles("Admin"),
    validateBody(registerSchema),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const user = await authService.register(req.body);
        res.status(201).json({ user });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post("/login", validateBody(loginSchema), async (req, res: Response, next: NextFunction) => {
    try {
      const tokens = await authService.login(req.body);
      res.status(200).json(tokens);
    } catch (err) {
      next(err);
    }
  });

  router.post("/refresh", validateBody(refreshSchema), async (req, res: Response, next: NextFunction) => {
    try {
      const tokens = await authService.refresh(req.body);
      res.status(200).json(tokens);
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const user = await authService.getMe(req.auth!.sub);
      res.status(200).json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/users",
    requireAuth,
    requireRoles("Admin"),
    async (_req, res: Response, next: NextFunction) => {
      try {
        const users = await authService.listUsers();
        res.status(200).json({ users });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
