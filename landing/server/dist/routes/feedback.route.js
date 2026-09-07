"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const env_config_1 = require("../config/env.config");
const router = (0, express_1.Router)();
const feedbackSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    email: zod_1.z.string().email(),
    category: zod_1.z.enum(['general', 'feature_request', 'contributor_inquiry', 'bug_report']),
    message: zod_1.z.string().min(10),
});
const feedbackStore = [];
// POST /api/feedback - Ingest developer feedback / waitlist submission
router.post('/', (req, res) => {
    const result = feedbackSchema.safeParse(req.body);
    if (!result.success) {
        return res.status(400).json({
            success: false,
            errors: result.error.errors,
        });
    }
    const feedbackRecord = {
        ...result.data,
        id: `fb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        createdAt: new Date().toISOString(),
    };
    feedbackStore.push(feedbackRecord);
    return res.status(201).json({
        success: true,
        message: 'Feedback received successfully',
        id: feedbackRecord.id,
    });
});
// GET /api/feedback - Protected Admin Endpoint to view submitted feedback
router.get('/', (req, res) => {
    const secretHeader = req.headers['x-admin-secret'];
    const secretQuery = req.query.secret;
    if (secretHeader !== env_config_1.env.ADMIN_SECRET_KEY && secretQuery !== env_config_1.env.ADMIN_SECRET_KEY) {
        return res.status(401).json({
            error: 'Unauthorized. Admin secret key required.',
        });
    }
    return res.json({
        count: feedbackStore.length,
        feedback: feedbackStore,
    });
});
exports.default = router;
