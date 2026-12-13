import rateLimit from "express-rate-limit";
import { ServiceConfig } from "../../infrastructure/config";

export function createApiRateLimiter(config: ServiceConfig) {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please try again later." }
  });
}

export function createAuthRateLimiter(config: ServiceConfig) {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many authentication attempts, please try again later." }
  });
}
