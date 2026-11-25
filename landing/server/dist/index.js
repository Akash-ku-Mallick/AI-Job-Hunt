"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const env_config_1 = require("./config/env.config");
const openapi_1 = require("./docs/openapi");
const contributors_route_1 = __importDefault(require("./routes/contributors.route"));
const stats_route_1 = __importDefault(require("./routes/stats.route"));
const feedback_route_1 = __importDefault(require("./routes/feedback.route"));
const app = (0, express_1.default)();
// Middleware
const corsOrigins = env_config_1.env.CORS_ORIGIN === '*' ? '*' : env_config_1.env.CORS_ORIGIN.split(',');
app.use((0, cors_1.default)({ origin: corsOrigins }));
app.use(express_1.default.json());
// OpenAPI & Swagger Documentation (used for RTK Query Codegen)
app.get('/api-docs/json', (_req, res) => {
    res.json(openapi_1.openApiSpec);
});
app.use('/api-docs', swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(openapi_1.openApiSpec));
// API Routes
app.use('/api/contributors', contributors_route_1.default);
app.use('/api/stats', stats_route_1.default);
app.use('/api/feedback', feedback_route_1.default);
// Health Check Endpoint
app.get('/api/health', (_req, res) => {
    res.json({
        status: 'healthy',
        environment: env_config_1.env.NODE_ENV,
        timestamp: new Date().toISOString(),
        service: 'ai-job-hunt-landing-api',
    });
});
app.listen(env_config_1.env.PORT, () => {
    console.log(`🌲 AI-Job-Hunt Landing Server running on http://localhost:${env_config_1.env.PORT}`);
    console.log(`📄 Swagger OpenAPI spec available at http://localhost:${env_config_1.env.PORT}/api-docs`);
    console.log(`🔧 Mode: ${env_config_1.env.NODE_ENV} | GitHub Repo: ${env_config_1.env.GITHUB_REPO}`);
});
