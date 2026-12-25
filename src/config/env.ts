import "dotenv/config";
import { z } from "zod";

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined));

// Vercel exposes the deployment host at runtime. Derive safe defaults when
// local values (localhost) are not copied into the project environment.
const vercelEnv = process.env.VERCEL_ENV;
const vercelHost =
  vercelEnv === "production"
    ? (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL)
    : (process.env.VERCEL_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL);
const defaultNodeEnv = process.env.VERCEL ? "production" : "development";
const defaultServerUrl = vercelHost ? `https://${vercelHost}` : "http://localhost:5000";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default(defaultNodeEnv),
  PORT: z.coerce.number().int().positive().default(5000),
  SERVER_URL: z.string().url().default(defaultServerUrl),
  CLIENT_URL: z.string().url().default("http://localhost:3000"),

  MONGODB_URI: optionalString,
  MONGODB_DB_NAME: z.string().default("pixelmart"),

  BETTER_AUTH_SECRET: optionalString,
  BETTER_AUTH_URL: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,

  // Transactional email for password recovery links.
  // Preferred: SMTP (e.g. Gmail with an app password). Fallback: Resend HTTP API.
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  MAIL_FROM: optionalString,
  RESEND_API_KEY: optionalString,

  ADMIN_NAME: z.string().default("PixelMart Admin"),
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,

  SUPABASE_URL: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  SUPABASE_BUCKET: z.string().default("pixelmart-private"),

  IMGBB_API_KEY: optionalString,

  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,

  AI_API_KEY: optionalString,
  AI_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  AI_MODEL: z.string().default("gpt-4o-mini"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) {
    console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;

export const isProduction = env.NODE_ENV === "production";
