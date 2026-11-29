import { NextResponse } from 'next/server';
import { ObjectId, Document } from 'mongodb';
import { requireAuth, unauthorizedResponse } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import {
  AGENCIES_COLLECTION,
  AGENCY_NOTES_COLLECTION,
  ensureStarterAgencies,
  loadAgencyStaffAndThreads,
} from '@/lib/agencies/server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse || !auth.user) return auth.errorResponse ?? unauthorizedResponse();
  if (!ObjectId.isValid(auth.user.userId)) return unauthorizedResponse();

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({
        kpis: {
          totalAgencies: 0,
          registeredAgencies: 0,
          cvSubmittedAgencies: 0,
          totalStaff: 0,
          staffWithEmail: 0,
          emailsSent: 0,
          staffContacted: 0,
          repliesCount: 0,
          replyRatePct: 0,
          followUpsDue: 0,
          bouncedCount: 0,
          notesCount: 0,
        },
        agencyBreakdown: [],
        followUpQueue: [],
        dailyActivity: [],
      });
    }

    const userId = new ObjectId(auth.user.userId);
    await ensureStarterAgencies(db, userId);

    const agencies = await db
      .collection(AGENCIES_COLLECTION)
      .find({ userId })
      .sort({ priority: 1, createdAt: 1 })
      .toArray();

    const nowMs = Date.now();
    const followUpCutoffMs = 3 * 24 * 60 * 60 * 1000;

    let totalStaff = 0;
    let staffWithEmail = 0;
    let emailsSent = 0;
    let staffContacted = 0;
    let repliesCount = 0;
    let bouncedCount = 0;
    let notesCount = 0;

    const allThreadsSeen = new Map<string, Document>();
    const followUpQueue: {
      agencyId: string;
      agencyName: string;
      toEmail: string;
      subject: string;
      daysSinceSent: number;
    }[] = [];

    const agencyBreakdown = await Promise.all(
      agencies.map(async (agency) => {
        const { threads, stats } = await loadAgencyStaffAndThreads(db, userId, agency);
        totalStaff += stats.staffCount;
        staffWithEmail += stats.verifiedEmailCount;
        emailsSent += stats.emailsSentCount;
        staffContacted += stats.contactedStaffCount;
        repliesCount += stats.repliesCount;
        notesCount += stats.notesCount;

        for (const t of threads) {
          const tid = String(t._id);
          if (!allThreadsSeen.has(tid)) {
            allThreadsSeen.set(tid, t);
            if (String(t.status) === 'bounced') bouncedCount += 1;

            const noReply =
              !t.lastInboundAt &&
              !['replied', 'interview', 'offer', 'bounced'].includes(String(t.status || ''));
            const lastOut = t.lastOutboundAt ? new Date(t.lastOutboundAt).getTime() : 0;
            if (noReply && lastOut > 0 && nowMs - lastOut >= followUpCutoffMs) {
              followUpQueue.push({
                agencyId: String(agency._id),
                agencyName: String(agency.name || ''),
                toEmail: String(t.toEmail || ''),
                subject: String(t.subject || ''),
                daysSinceSent: Math.max(1, Math.floor((nowMs - lastOut) / (24 * 60 * 60 * 1000))),
              });
            }
          }
        }

        const regStatus = String(agency.registrationStatus || 'NOT_STARTED');
        let nextAction = 'Add or discover IT recruiters';
        if (regStatus === 'NOT_STARTED') {
          nextAction = 'Register profile & submit CV on portal';
        } else if (stats.staffCount === 0) {
          nextAction = 'Discover or add IT Recruitment Consultants';
        } else if (stats.contactedStaffCount === 0) {
          nextAction = `Email ${stats.verifiedEmailCount || stats.staffCount} shortlisted contact(s)`;
        } else if (stats.repliesCount === 0) {
          nextAction = 'Send follow-up / LinkedIn connect note';
        } else {
          nextAction = 'Active conversation — check replies';
        }

        const replyRatePct =
          stats.emailsSentCount > 0
            ? Math.round((stats.repliesCount / stats.emailsSentCount) * 1000) / 10
            : 0;

        return {
          agencyId: String(agency._id),
          name: String(agency.name || ''),
          priority: Number(agency.priority || 5),
          status: String(agency.status || 'target'),
          registrationStatus: regStatus,
          staffCount: stats.staffCount,
          verifiedEmailCount: stats.verifiedEmailCount,
          contactedStaffCount: stats.contactedStaffCount,
          emailsSentCount: stats.emailsSentCount,
          repliesCount: stats.repliesCount,
          replyRatePct,
          notesCount: stats.notesCount,
          lastActivityAt: stats.lastActivityAt,
          nextAction,
        };
      })
    );

    // 14-day daily activity timeline across agency emails & notebook entries
    const dailyMap = new Map<string, { date: string; emails: number; replies: number; notes: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      dailyMap.set(d, { date: d, emails: 0, replies: 0, notes: 0 });
    }

    for (const th of allThreadsSeen.values()) {
      const msgs = Array.isArray(th.messages) ? (th.messages as Document[]) : [];
      for (const m of msgs) {
        if (!m?.at) continue;
        const day = new Date(m.at).toISOString().split('T')[0];
        const bucket = dailyMap.get(day);
        if (!bucket) continue;
        if (m.direction === 'in') bucket.replies += 1;
        else bucket.emails += 1;
      }
    }

    const recentNotes = await db
      .collection(AGENCY_NOTES_COLLECTION)
      .find({ userId, createdAt: { $gte: new Date(nowMs - 14 * 24 * 60 * 60 * 1000) } })
      .project({ createdAt: 1 })
      .toArray();
    for (const n of recentNotes) {
      if (!n?.createdAt) continue;
      const day = new Date(n.createdAt).toISOString().split('T')[0];
      const bucket = dailyMap.get(day);
      if (bucket) bucket.notes += 1;
    }

    const registeredAgencies = agencies.filter(
      (a) => a.registrationStatus === 'REGISTERED' || a.registrationStatus === 'CV_SUBMITTED'
    ).length;
    const cvSubmittedAgencies = agencies.filter((a) => a.registrationStatus === 'CV_SUBMITTED').length;
    const replyRatePct = emailsSent > 0 ? Math.round((repliesCount / emailsSent) * 1000) / 10 : 0;

    return NextResponse.json({
      kpis: {
        totalAgencies: agencies.length,
        registeredAgencies,
        cvSubmittedAgencies,
        totalStaff,
        staffWithEmail,
        emailsSent,
        staffContacted,
        repliesCount,
        replyRatePct,
        followUpsDue: followUpQueue.length,
        bouncedCount,
        notesCount,
      },
      agencyBreakdown,
      followUpQueue: followUpQueue.sort((a, b) => b.daysSinceSent - a.daysSinceSent).slice(0, 15),
      dailyActivity: Array.from(dailyMap.values()),
    });
  } catch (error) {
    console.error('Error computing agency analytics:', error);
    return NextResponse.json({ error: 'Failed to load agency analytics' }, { status: 500 });
  }
}
