"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const github_service_1 = require("../services/github.service");
const router = (0, express_1.Router)();
router.get('/', async (_req, res) => {
    try {
        const stats = await github_service_1.githubService.getRepoStats();
        res.json(stats);
    }
    catch (err) {
        res.status(500).json({ error: 'Failed to retrieve stats' });
    }
});
exports.default = router;
