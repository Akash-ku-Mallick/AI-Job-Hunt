import { Db, ObjectId } from 'mongodb';

export interface SerializedEmailThread {
  _id: string;
  jobId?: string;
  jobRef?: string;
  company?: string;
  jobTitle?: string;
  fromEmail?: string;
  toEmail?: string;
  toEmails?: string[];
  rootMessageId?: string;
  messageIds?: string[];
  gmailThreadId?: string | null;
  source?: string;
  archetype?: string | null;
  opener?: string | null;
  resumeMode?: string | null;
  subject?: string;
  status: string;
  delivery?: {
    status?: string;
    category?: string | null;
    smtpCode?: string | null;
    diagnostic?: string | null;
    provider?: string | null;
    lastAttemptAt?: string | Date;
  };
  aiAnalysis?: {
    outcome?: string;
    score?: number | null;
    sentiment?: string;
    summary?: string;
    whatWorkedOrFailed?: string;
    recommendedAction?: string;
    suggestedReply?: string;
    analyzedAt?: string | Date | null;
    model?: string | null;
  };
  messages?: Array<{
    direction: 'out' | 'in';
    kind?: string;
    messageId?: string;
    inReplyTo?: string | null;
    from?: string;
    to?: string[];
    subject?: string;
    bodyText?: string;
    snippet?: string;
    at?: string | Date;
  }>;
  sentAt?: string | Date;
  lastOutboundAt?: string | Date;
  lastInboundAt?: string | Date | null;
  updatedAt?: string | Date;
}

export function serializeEmailThread(doc: any): SerializedEmailThread {
  return {
    ...doc,
    _id: String(doc._id),
    userId: undefined,
    jobId: doc.jobId ? String(doc.jobId) : undefined,
    contactId: undefined,
  };
}

function normMid(val: unknown): string {
  return typeof val === 'string' ? val.trim().toLowerCase() : '';
}

/** Batch-attaches matched email_threads to job documents without N+1 queries. */
export async function attachThreadsToJobs(
  db: Db,
  userId: ObjectId | undefined,
  jobs: any[]
): Promise<any[]> {
  if (!jobs.length) return jobs;
  const jobIds: ObjectId[] = [];
  const jobRefs: string[] = [];
  const mids: string[] = [];

  for (const j of jobs) {
    if (j._id && ObjectId.isValid(String(j._id))) {
      jobIds.push(new ObjectId(String(j._id)));
    }
    if (j.ReferenceURL) jobRefs.push(j.ReferenceURL);
    if (j.url) jobRefs.push(j.url);
    for (const h of j.outreach_history || []) {
      const m = normMid(h?.messageId);
      if (m) mids.push(m);
    }
  }

  const orClauses: any[] = [];
  if (jobIds.length) orClauses.push({ jobId: { $in: jobIds } });
  if (jobRefs.length) orClauses.push({ jobRef: { $in: Array.from(new Set(jobRefs)) } });
  if (mids.length) orClauses.push({ messageIds: { $in: Array.from(new Set(mids)) } });
  if (!orClauses.length) return jobs;

  const query: any = { $or: orClauses };
  if (userId) query.userId = userId;

  const rawThreads = await db
    .collection('email_threads')
    .find(query)
    .sort({ updatedAt: -1 })
    .limit(500)
    .toArray();

  const threads = rawThreads.map(serializeEmailThread);

  return jobs.map((j) => {
    const jIdStr = j._id ? String(j._id) : '';
    const jRefs = new Set([j.ReferenceURL, j.url].filter(Boolean));
    const jMids = new Set(
      (j.outreach_history || []).map((h: any) => normMid(h?.messageId)).filter(Boolean)
    );

    const matched = threads.filter(
      (t) =>
        (jIdStr && t.jobId === jIdStr) ||
        (t.jobRef && jRefs.has(t.jobRef)) ||
        (t.messageIds || []).some((m) => jMids.has(normMid(m)))
    );

    return {
      ...j,
      _id: j._id ? String(j._id) : j._id,
      emailThreads: matched,
      latestEmailThread: matched[0] || null,
    };
  });
}

/** Batch-attaches matched email_threads to activity_logs items. */
export async function attachThreadsToActivities(
  db: Db,
  userId: ObjectId | undefined,
  activities: any[]
): Promise<any[]> {
  const emailActs = activities.filter((a) =>
    ['EMAIL_SENT', 'EMAIL_RECEIVED', 'EMAIL_REPLY'].includes(a.type)
  );
  if (!emailActs.length) return activities;

  const tIds: ObjectId[] = [];
  const mids: string[] = [];
  const refs: string[] = [];

  for (const a of emailActs) {
    const meta = a.metadata || {};
    if (meta.threadId && ObjectId.isValid(String(meta.threadId))) {
      tIds.push(new ObjectId(String(meta.threadId)));
    }
    const m = normMid(meta.messageId);
    if (m) mids.push(m);
    if (meta.jobRef) refs.push(meta.jobRef);
  }

  const orClauses: any[] = [];
  if (tIds.length) orClauses.push({ _id: { $in: tIds } });
  if (mids.length) orClauses.push({ messageIds: { $in: Array.from(new Set(mids)) } });
  if (refs.length) orClauses.push({ jobRef: { $in: Array.from(new Set(refs)) } });
  if (!orClauses.length) return activities;

  const query: any = { $or: orClauses };
  if (userId) query.userId = userId;

  const rawThreads = await db
    .collection('email_threads')
    .find(query)
    .sort({ updatedAt: -1 })
    .limit(500)
    .toArray();
  const threads = rawThreads.map(serializeEmailThread);

  return activities.map((a) => {
    if (!['EMAIL_SENT', 'EMAIL_RECEIVED', 'EMAIL_REPLY'].includes(a.type)) return a;
    const meta = a.metadata || {};
    const tid = meta.threadId ? String(meta.threadId) : '';
    const mid = normMid(meta.messageId);
    const ref = meta.jobRef || '';

    const hit =
      threads.find((t) => tid && t._id === tid) ||
      threads.find((t) => mid && (t.messageIds || []).some((m) => normMid(m) === mid)) ||
      threads.find((t) => ref && t.jobRef === ref) ||
      null;

    return hit ? { ...a, emailThread: hit } : a;
  });
}
