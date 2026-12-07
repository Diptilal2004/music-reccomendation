import { Router } from "express";

import { getHealthStatus } from "../services/health.js";

export const healthRouter: Router = Router();

healthRouter.get("/health", (_request, response) => {
  response.status(200).json(getHealthStatus());
});
