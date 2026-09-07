import express, { Request, Response } from 'express';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.config';
import { openApiSpec } from './docs/openapi';
import contributorsRoute from './routes/contributors.route';
import statsRoute from './routes/stats.route';
import feedbackRoute from './routes/feedback.route';

const app = express();

// Middleware
const corsOrigins = env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(',');
app.use(cors({ origin: corsOrigins }));
app.use(express.json());

// OpenAPI & Swagger Documentation (used for RTK Query Codegen)
app.get('/api-docs/json', (_req: Request, res: Response) => {
  res.json(openApiSpec);
});
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

// API Routes
app.use('/api/contributors', contributorsRoute);
app.use('/api/stats', statsRoute);
app.use('/api/feedback', feedbackRoute);

// Health Check Endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    service: 'ai-job-hunt-landing-api',
  });
});

app.listen(env.PORT, () => {
  console.log(`🌲 AI-Job-Hunt Landing Server running on http://localhost:${env.PORT}`);
  console.log(`📄 Swagger OpenAPI spec available at http://localhost:${env.PORT}/api-docs`);
  console.log(`🔧 Mode: ${env.NODE_ENV} | GitHub Repo: ${env.GITHUB_REPO}`);
});
