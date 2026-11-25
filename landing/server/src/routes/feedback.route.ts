import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.config';

const router = Router();

const feedbackSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  category: z.enum(['general', 'feature_request', 'contributor_inquiry', 'bug_report']),
  message: z.string().min(10),
});

export type FeedbackRecord = z.infer<typeof feedbackSchema> & { id: string; createdAt: string };
const feedbackStore: FeedbackRecord[] = [];

// POST /api/feedback - Ingest developer feedback / waitlist submission
router.post('/', (req: Request, res: Response): any => {
  const result = feedbackSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      errors: result.error.errors,
    });
  }

  const feedbackRecord: FeedbackRecord = {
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
router.get('/', (req: Request, res: Response): any => {
  const secretHeader = req.headers['x-admin-secret'];
  const secretQuery = req.query.secret;

  if (secretHeader !== env.ADMIN_SECRET_KEY && secretQuery !== env.ADMIN_SECRET_KEY) {
    return res.status(401).json({
      error: 'Unauthorized. Admin secret key required.',
    });
  }

  return res.json({
    count: feedbackStore.length,
    feedback: feedbackStore,
  });
});

export default router;
