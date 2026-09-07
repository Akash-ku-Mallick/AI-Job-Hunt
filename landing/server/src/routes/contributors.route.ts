import { Router, Request, Response } from 'express';
import { githubService } from '../services/github.service';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  try {
    const contributors = await githubService.getContributors();
    res.json(contributors);
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve contributors' });
  }
});

export default router;
