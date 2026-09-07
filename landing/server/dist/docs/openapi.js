"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openApiSpec = void 0;
exports.openApiSpec = {
    openapi: "3.0.3",
    info: {
        title: "AI-Job-Hunt-Agent API",
        version: "1.0.0",
        description: "Lightweight API powering the AI-Job-Hunt-Agent landing page, contributors directory, and telemetry."
    },
    servers: [
        {
            url: "http://localhost:5001",
            description: "Local development server"
        }
    ],
    paths: {
        "/api/contributors": {
            get: {
                summary: "List all repository maintainers and community contributors",
                operationId: "getContributors",
                responses: {
                    "200": {
                        description: "List of contributors",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "array",
                                    items: {
                                        $ref: "#/components/schemas/Contributor"
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        "/api/stats": {
            get: {
                summary: "Get live repository and operational statistics",
                operationId: "getStats",
                responses: {
                    "200": {
                        description: "System stats",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/StatsResponse"
                                }
                            }
                        }
                    }
                }
            }
        },
        "/api/feedback": {
            post: {
                summary: "Submit developer feedback or join early waitlist",
                operationId: "submitFeedback",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                $ref: "#/components/schemas/FeedbackRequest"
                            }
                        }
                    }
                },
                responses: {
                    "201": {
                        description: "Feedback recorded successfully",
                        content: {
                            "application/json": {
                                schema: {
                                    $ref: "#/components/schemas/FeedbackResponse"
                                }
                            }
                        }
                    },
                    "400": {
                        description: "Validation error"
                    }
                }
            }
        },
        "/api/health": {
            get: {
                summary: "Server health check",
                operationId: "getHealth",
                responses: {
                    "200": {
                        description: "Healthy",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        status: { type: "string" },
                                        timestamp: { type: "string" }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    },
    components: {
        schemas: {
            Contributor: {
                type: "object",
                required: ["id", "name", "role", "avatar", "github", "contributions", "badges"],
                properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    role: { type: "string" },
                    avatar: { type: "string" },
                    github: { type: "string" },
                    contributions: {
                        type: "array",
                        items: { type: "string" }
                    },
                    badges: {
                        type: "array",
                        items: { type: "string" }
                    },
                    commits: { type: "number" }
                }
            },
            StatsResponse: {
                type: "object",
                required: ["jobsAnalyzed", "tailoredDocuments", "contributorsCount", "starsCount", "successRate"],
                properties: {
                    jobsAnalyzed: { type: "number" },
                    tailoredDocuments: { type: "number" },
                    contributorsCount: { type: "number" },
                    starsCount: { type: "number" },
                    successRate: { type: "string" }
                }
            },
            FeedbackRequest: {
                type: "object",
                required: ["name", "email", "category", "message"],
                properties: {
                    name: { type: "string" },
                    email: { type: "string" },
                    category: {
                        type: "string",
                        enum: ["general", "feature_request", "contributor_inquiry", "bug_report"]
                    },
                    message: { type: "string" }
                }
            },
            FeedbackResponse: {
                type: "object",
                required: ["success", "message", "id"],
                properties: {
                    success: { type: "boolean" },
                    message: { type: "string" },
                    id: { type: "string" }
                }
            }
        }
    }
};
