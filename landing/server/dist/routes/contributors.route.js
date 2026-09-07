"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const github_service_1 = require("../services/github.service");
const router = (0, express_1.Router)();
router.get('/', async (_req, res) => {
    try {
        const contributors = await github_service_1.githubService.getContributors();
        res.json(contributors);
    }
    catch (err) {
        res.status(500).json({ error: 'Failed to retrieve contributors' });
    }
});
exports.default = router;
