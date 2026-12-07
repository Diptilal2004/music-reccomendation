import type { PublicUser } from "../services/auth.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by the requireAuth middleware after token verification. */
      authUser?: PublicUser;
    }
  }
}

export {};
