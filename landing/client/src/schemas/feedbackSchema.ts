import { z } from 'zod';

export const feedbackSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters' }),
  email: z.string().email({ message: 'Please enter a valid email address' }),
  category: z.enum(['general', 'feature_request', 'contributor_inquiry', 'bug_report'], {
    errorMap: () => ({ message: 'Please select a topic' }),
  }),
  message: z.string().min(10, { message: 'Message must be at least 10 characters long' }),
});

export type FeedbackFormData = z.infer<typeof feedbackSchema>;
