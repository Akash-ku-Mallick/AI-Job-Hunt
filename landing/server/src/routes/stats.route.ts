import { Router, Request, Response } from 'express';
import { githubService } from '../services/github.service';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  try {
    const stats = await githubService.getRepoStats();
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve stats' });
  }
});

export default router;
