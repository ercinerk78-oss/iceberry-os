import { z } from "zod";
import { MAX_EMAIL_LENGTH, MAX_PASSWORD_LENGTH } from "../password-policy";

export const loginSchema = z.object({
  email: z.string().trim().max(MAX_EMAIL_LENGTH).email(),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});
