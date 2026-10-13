import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { C, oid, ser } from '@/app/lib/outreach';

export const dynamic = 'force-dynamic';

/**
 * view=replies (default): threads where the prospect wrote back · view=all: every campaign thread ·
 * view=approvals: step drafts waiting for review · view=tasks: open LinkedIn tasks. Optional campaignId.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  try {
    const sp = new URL(request.url).searchParams;
    const view = sp.get('view') || 'replies';
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(sp.get('limit') || '30', 10) || 30));
    const db = await getDb();
    if (!db) return NextResponse.json({ items: [], total: 0, counts: {} });
    const userId = new ObjectId(auth.user.userId);
    const campaignId = oid(sp.get('campaignId'));
    const scope: Record<string, unknown> = { userId, ...(campaignId ? { campaignId } : {}) };

    const approvalsQ = { ...scope, status: 'pending', kind: { $in: ['email', 'followup'] } };
    const repliesQ = { ...scope, lastInboundAt: { $exists: true } };
    const tasksQ = { ...scope, status: 'open' };
    const [nApprovals, nUnread, nTasks] = await Promise.all([
      db.collection(C.drafts).countDocuments(approvalsQ),
      db.collection(C.threads).countDocuments({ ...repliesQ, unread: { $gt: 0 } }),
      db.collection(C.tasks).countDocuments(tasksQ),
    ]);
    const counts = { approvals: nApprovals, unread: nUnread, tasks: nTasks };

    let coll, query: Record<string, unknown>, sort: Record<string, 1 | -1>;
    if (view === 'approvals') { coll = C.drafts; query = approvalsQ; sort = { createdAt: 1 }; }
    else if (view === 'tasks') { coll = C.tasks; query = tasksQ; sort = { dueAt: 1 }; }
    else { coll = C.threads; query = view === 'all' ? scope : repliesQ; sort = { lastMessageAt: -1 }; }
    const [total, docs] = await Promise.all([
      db.collection(coll).countDocuments(query),
      db.collection(coll).find(query).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
    ]);

    const campIds = [...new Set(docs.map((d) => String(d.campaignId)))].filter(ObjectId.isValid).map((x) => new ObjectId(x));
    const camps = await db.collection(C.campaigns).find({ _id: { $in: campIds } }, { projection: { name: 1 } }).toArray();
    const name = new Map(camps.map((c) => [String(c._id), c.name]));
    let items: any[] = docs.map((d) => ({ ...d, campaignName: name.get(String(d.campaignId)) || '' }));
    if (view === 'approvals') {
      const enr = await db.collection(C.enrollments).find({ _id: { $in: docs.map((d) => d.enrollmentId) } },
        { projection: { contact: 1, toEmail: 1, state: 1, nextRunAt: 1 } }).toArray();
      const em = new Map(enr.map((e) => [String(e._id), e]));
      items = items.map((d) => ({ ...d, enrollment: em.get(String(d.enrollmentId)) || null }));
    } else if (view !== 'tasks') {
      const last = await db.collection(C.messages).aggregate([
        { $match: { threadId: { $in: docs.map((d) => d._id) } } },
        { $sort: { at: -1 } },
        { $group: { _id: '$threadId', direction: { $first: '$direction' }, text: { $first: { $ifNull: ['$newText', '$bodyText'] } },
          label: { $first: '$classification.label' }, count: { $sum: 1 } } },
      ]).toArray();
      const lm = new Map(last.map((m) => [String(m._id), m]));
      items = items.map((t) => {
        const m = lm.get(String(t._id));
        return { ...t, references: undefined, preview: m ? String(m.text || '').slice(0, 160) : '',
          lastDirection: m?.direction, messageCount: m?.count || 0 };
      });
    }
    return NextResponse.json(ser({ items, total, page, limit, totalPages: Math.ceil(total / limit), counts }));
  } catch (error) {
    console.error('outreach inbox failed:', error);
    return NextResponse.json({ error: 'Failed to load inbox' }, { status: 500 });
  }
}
