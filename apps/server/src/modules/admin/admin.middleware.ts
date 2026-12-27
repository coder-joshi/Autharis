import type { NextFunction, Request, Response } from "express";

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: "unauthenticated" });
    return;
  }
  if (req.auth.user.role !== "admin") {
    res.status(403).json({ error: "forbidden" });
    return;
  }
  next();
}

export const requireRecentAuth =
  (maxAgeSeconds = 900) =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (Date.now() - req.auth!.session.authTime.getTime() > maxAgeSeconds * 1000) {
      res.status(403).json({ error: "reauthentication_required" });
      return;
    }
    next();
  };
