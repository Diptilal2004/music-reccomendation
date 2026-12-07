import { Router, type NextFunction, type Request, type Response } from "express";

import {
  requireAdmin,
  requireAuth,
} from "../middleware/requireAuth.js";
import {
  getLatestEvaluation,
  type AdminEvaluation,
} from "../services/admin.js";

export const adminRouter: Router = Router();

adminRouter.get(
  "/admin/evaluation",
  requireAuth,
  requireAdmin,
  async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const evaluation: AdminEvaluation | null =
        await getLatestEvaluation();
      response.status(200).json({ evaluation });
    } catch (error: unknown) {
      next(error);
}
  },
);
