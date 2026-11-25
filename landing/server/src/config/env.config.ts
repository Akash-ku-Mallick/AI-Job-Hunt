import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';

// Load .env file
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.string().transform((val) => parseInt(val, 10)).default('5001'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('*'),
  GITHUB_REPO: z.string().default('Akash-ku-Mallick/AI-Job-Hunt'),
  GITHUB_TOKEN: z.string().optional().default(''),
  MONGODB_URI: z.string().optional().default('mongodb://localhost:27017'),
  MONGODB_DB_NAME: z.string().default('job_hunt_db'),
  ADMIN_SECRET_KEY: z.string().default('ai-job-hunt-secret-2026'),
  RATE_LIMIT_WINDOW_MS: z.string().transform((val) => parseInt(val, 10)).default('900000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().transform((val) => parseInt(val, 10)).default('100'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:', parsedEnv.error.format());
  throw new Error('Environment configuration validation failed.');
}

export const env = parsedEnv.data;
