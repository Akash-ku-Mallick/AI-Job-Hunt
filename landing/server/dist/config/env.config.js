"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const zod_1 = require("zod");
const path_1 = __importDefault(require("path"));
// Load .env file
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../.env') });
const envSchema = zod_1.z.object({
    PORT: zod_1.z.string().transform((val) => parseInt(val, 10)).default('5001'),
    NODE_ENV: zod_1.z.enum(['development', 'production', 'test']).default('development'),
    CORS_ORIGIN: zod_1.z.string().default('*'),
    GITHUB_REPO: zod_1.z.string().default('Akash-ku-Mallick/AI-Job-Hunt'),
    GITHUB_TOKEN: zod_1.z.string().optional().default(''),
    MONGODB_URI: zod_1.z.string().optional().default('mongodb://localhost:27017'),
    MONGODB_DB_NAME: zod_1.z.string().default('job_hunt_db'),
    ADMIN_SECRET_KEY: zod_1.z.string().default('ai-job-hunt-secret-2026'),
    RATE_LIMIT_WINDOW_MS: zod_1.z.string().transform((val) => parseInt(val, 10)).default('900000'),
    RATE_LIMIT_MAX_REQUESTS: zod_1.z.string().transform((val) => parseInt(val, 10)).default('100'),
});
const parsedEnv = envSchema.safeParse(process.env);
if (!parsedEnv.success) {
    console.error('❌ Invalid environment variables:', parsedEnv.error.format());
    throw new Error('Environment configuration validation failed.');
}
exports.env = parsedEnv.data;
