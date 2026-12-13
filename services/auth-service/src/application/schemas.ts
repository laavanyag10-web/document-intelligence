import { z } from "zod";
import { ROLES } from "../domain/auth";

export const registerSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(254),
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  role: z.enum(ROLES)
});

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required")
});

export const refreshSchema = z.object({
  refreshToken: z.string().trim().min(1, "refreshToken is required")
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
