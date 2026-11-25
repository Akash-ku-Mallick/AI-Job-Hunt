import { Db, ObjectId } from 'mongodb';
import {
  CANDIDATE_REJECTION_REASONS,
  CANDIDATE_REJECTION_SUB_REASONS,
  OPERATIONAL_DELETION_REASONS,
} from '@/lib/analytics/classifications';

export async function getAdminOverview(db: Db, days = 30) {
  const now = new Date();
  const d1 = new Date(now.getTime() - 1 * 86400_000);
  const d7 = new Date(now.getTime() - 7 * 86400_000);
  const d30 = new Date(now.getTime() - days * 86400_000);

  const [
    totalUsers,
    activeUsers,
    adminUsers,
    newUsersWindow,
    dauIds,
    wauIds,
    mauIds,
    resumeUsers,
    mailConfigUsers,
    jobUsers,
    outreachUsers,
    replyUsers,
    workerEnabledUsers,
    campaignUsers,
    tailoredUsers,
    referralUsers,
    totalJobs,
    threadAgg,
    recentSignups,
    heartbeat,
  ] = await Promise.all([
    db.collection('users').countDocuments({}),
    db.collection('users').countDocuments({ isActive: true }),
    db.collection('users').countDocuments({ userType: { $in: ['admin', 'superadmin'] } }),
    db.collection('users').countDocuments({ createdAt: { $gte: d30 } }),
    db.collection('activity_logs').distinct('userId', { timestamp: { $gte: d1 }, userId: { $ne: null } }),
    db.collection('activity_logs').distinct('userId', { timestamp: { $gte: d7 }, userId: { $ne: null } }),
    db.collection('activity_logs').distinct('userId', { timestamp: { $gte: d30 }, userId: { $ne: null } }),
    db.collection('users').countDocuments({ 'resume.publicId': { $exists: true, $ne: '' } }),
    db.collection('users').countDocuments({ 'emailConfig.email': { $exists: true, $ne: '' } }),
    db.collection('jobs').distinct('userId', { userId: { $ne: null } }),
    db.collection('email_threads').distinct('userId', { userId: { $ne: null } }),
    db.collection('email_threads').distinct('userId', {
      userId: { $ne: null },
      status: { $in: ['replied', 'interview', 'offer'] },
    }),
    db.collection('automation_settings').countDocuments({ enabled: true }),
    db.collection('outreach_campaigns').distinct('userId', { userId: { $ne: null } }),
    db.collection('tailored_resumes').distinct('userId', { userId: { $ne: null } }),
    db.collection('referrals').distinct('userId', { userId: { $ne: null } }),
    db.collection('jobs').countDocuments({ isDeleted: { $ne: true } }),
    db
      .collection('email_threads')
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            bounced: { $sum: { $cond: [{ $eq: ['$status', 'bounced'] }, 1, 0] } },
            silentFailed: { $sum: { $cond: [{ $eq: ['$status', 'silent_failed'] }, 1, 0] } },
            succeeded: {
              $sum: { $cond: [{ $in: ['$status', ['replied', 'interview', 'offer']] }, 1, 0] },
            },
            avgScore: { $avg: '$aiAnalysis.score' },
          },
        },
      ])
      .toArray(),
    db
      .collection('users')
      .find({}, { projection: { name: 1, email: 1, userType: 1, isActive: 1, createdAt: 1, lastLoginAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(8)
      .toArray(),
    db.collection('automation_heartbeat').findOne({ _id: 'worker' as any }),
  ]);

  const tStats = threadAgg[0] || { total: 0, bounced: 0, silentFailed: 0, succeeded: 0, avgScore: null };
  const delivered = Math.max(0, tStats.total - tStats.bounced);
  const deliveryRate = tStats.total > 0 ? Math.round((delivered / tStats.total) * 1000) / 10 : 100;
  const successRate = tStats.total > 0 ? Math.round((tStats.succeeded / tStats.total) * 1000) / 10 : 0;

  const dau = dauIds.length;
  const wau = wauIds.length;
  const mau = mauIds.length;
  const stickiness = mau > 0 ? Math.round((dau / mau) * 1000) / 10 : 0;

  const workerAlive =
    heartbeat?.updatedAt && Date.now() - new Date(heartbeat.updatedAt).getTime() < 3 * 60_000;

  return {
    days,
    users: {
      totalUsers,
      activeUsers,
      adminUsers,
      newUsersWindow,
      dau,
      wau,
      mau,
      stickiness,
    },
    activationFunnel: [
      { stage: 'Registered', count: totalUsers },
      { stage: 'Resume Uploaded', count: resumeUsers },
      { stage: 'Email Configured', count: mailConfigUsers },
      { stage: 'Ingested >= 1 Job', count: jobUsers.length },
      { stage: 'Sent >= 1 Email', count: outreachUsers.length },
      { stage: 'Received Positive Reply', count: replyUsers.length },
    ],
    featureAdoption: [
      { feature: 'Autonomous Worker', users: workerEnabledUsers, pct: totalUsers ? Math.round((workerEnabledUsers / totalUsers) * 100) : 0 },
      { feature: 'Multi-Step Campaigns', users: campaignUsers.length, pct: totalUsers ? Math.round((campaignUsers.length / totalUsers) * 100) : 0 },
      { feature: 'Tailored Resumes', users: tailoredUsers.length, pct: totalUsers ? Math.round((tailoredUsers.length / totalUsers) * 100) : 0 },
      { feature: 'Referral Analyzer', users: referralUsers.length, pct: totalUsers ? Math.round((referralUsers.length / totalUsers) * 100) : 0 },
      { feature: 'Email Thread Watcher', users: outreachUsers.length, pct: totalUsers ? Math.round((outreachUsers.length / totalUsers) * 100) : 0 },
    ],
    platformHealth: {
      totalJobs,
      trackedThreads: tStats.total,
      bounced: tStats.bounced,
      silentFailed: tStats.silentFailed,
      succeeded: tStats.succeeded,
      deliveryRate,
      successRate,
      avgThreadScore: tStats.avgScore !== null && tStats.avgScore !== undefined ? Math.round(tStats.avgScore * 10) / 10 : null,
      workerOnline: Boolean(workerAlive),
      workerLastSeen: heartbeat?.updatedAt ? new Date(heartbeat.updatedAt).toISOString() : null,
    },
    recentSignups: recentSignups.map((u) => ({
      _id: String(u._id),
      name: u.name,
      email: u.email,
      userType: u.userType || 'user',
      isActive: u.isActive,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt || null,
    })),
  };
}

export async function getAdminUsers(
  db: Db,
  opts: { page?: number; limit?: number; search?: string; role?: string; status?: string }
) {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.min(100, Math.max(1, opts.limit || 20));
  const filter: Record<string, any> = {};

  if (opts.search?.trim()) {
    const esc = opts.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { email: { $regex: esc, $options: 'i' } },
      { name: { $regex: esc, $options: 'i' } },
    ];
  }
  if (opts.role && opts.role !== 'all') {
    filter.userType = opts.role;
  }
  if (opts.status === 'active') filter.isActive = true;
  if (opts.status === 'inactive') filter.isActive = false;

  const [total, users] = await Promise.all([
    db.collection('users').countDocuments(filter),
    db
      .collection('users')
      .find(filter, {
        projection: {
          password: 0,
          resumeText: 0,
          resumeContext: 0,
          'emailConfig.password': 0,
          'emailConfig.oauth2': 0,
          'emailConfig.telegram': 0,
        },
      })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
  ]);

  const userIds = users.map((u) => u._id);
  const [jobCounts, threadCounts, resumeCounts, sessionCounts] = userIds.length
    ? await Promise.all([
        db
          .collection('jobs')
          .aggregate([
            { $match: { userId: { $in: userIds } } },
            {
              $group: {
                _id: '$userId',
                total: { $sum: 1 },
                active: { $sum: { $cond: [{ $ne: ['$isDeleted', true] }, 1, 0] } },
              },
            },
          ])
          .toArray(),
        db
          .collection('email_threads')
          .aggregate([
            { $match: { userId: { $in: userIds } } },
            {
              $group: {
                _id: '$userId',
                total: { $sum: 1 },
                succeeded: {
                  $sum: { $cond: [{ $in: ['$status', ['replied', 'interview', 'offer']] }, 1, 0] },
                },
                failed: {
                  $sum: { $cond: [{ $in: ['$status', ['bounced', 'silent_failed']] }, 1, 0] },
                },
              },
            },
          ])
          .toArray(),
        db
          .collection('tailored_resumes')
          .aggregate([
            { $match: { userId: { $in: userIds } } },
            { $group: { _id: '$userId', n: { $sum: 1 } } },
          ])
          .toArray(),
        db
          .collection('refresh_tokens')
          .aggregate([
            { $match: { userId: { $in: userIds }, revoked: false, expiresAt: { $gt: new Date() } } },
            { $group: { _id: '$userId', n: { $sum: 1 } } },
          ])
          .toArray(),
      ])
    : [[], [], [], []];

  const jMap = new Map(jobCounts.map((r: any) => [String(r._id), r]));
  const tMap = new Map(threadCounts.map((r: any) => [String(r._id), r]));
  const rMap = new Map(resumeCounts.map((r: any) => [String(r._id), r.n]));
  const sMap = new Map(sessionCounts.map((r: any) => [String(r._id), r.n]));

  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    users: users.map((u: any) => {
      const id = String(u._id);
      const jc = jMap.get(id) || { total: 0, active: 0 };
      const tc = tMap.get(id) || { total: 0, succeeded: 0, failed: 0 };
      return {
        _id: id,
        name: u.name,
        email: u.email,
        userType: u.userType || 'user',
        isActive: u.isActive !== false,
        analyticsConsent: u.analyticsConsent !== false,
        hasResume: Boolean(u.resume?.publicId),
        hasEmailConfig: Boolean(u.emailConfig?.email),
        loginCount: u.loginCount || 0,
        lastLoginAt: u.lastLoginAt || null,
        lastActiveAt: u.lastActiveAt || null,
        createdAt: u.createdAt,
        stats: {
          jobsTotal: jc.total,
          jobsActive: jc.active,
          threadsTotal: tc.total,
          threadsSucceeded: tc.succeeded,
          threadsFailed: tc.failed,
          tailoredResumes: rMap.get(id) || 0,
          activeSessions: sMap.get(id) || 0,
        },
      };
    }),
  };
}

export async function getAdminUserDetail(db: Db, targetId: ObjectId) {
  const user = await db.collection('users').findOne(
    { _id: targetId },
    {
      projection: {
        password: 0,
        resumeText: 0,
        resumeContext: 0,
        'emailConfig.password': 0,
        'emailConfig.oauth2': 0,
        'emailConfig.telegram': 0,
      },
    }
  );
  if (!user) return null;

  const [jobsAgg, threadsAgg, sessions, recentActivity, autoSettings] = await Promise.all([
    db
      .collection('jobs')
      .aggregate([
        { $match: { userId: targetId } },
        {
          $group: {
            _id: '$Status',
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection('email_threads')
      .aggregate([
        { $match: { userId: targetId } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            avgScore: { $avg: '$aiAnalysis.score' },
          },
        },
      ])
      .toArray(),
    db
      .collection('refresh_tokens')
      .find(
        { userId: targetId, revoked: false, expiresAt: { $gt: new Date() } },
        { projection: { sid: 1, userAgent: 1, ipAddress: 1, createdAt: 1, expiresAt: 1 } }
      )
      .sort({ createdAt: -1 })
      .limit(10)
      .toArray(),
    db
      .collection('activity_logs')
      .find(
        { userId: targetId },
        { projection: { type: 1, title: 1, status: 1, timestamp: 1 } }
      )
      .sort({ timestamp: -1 })
      .limit(20)
      .toArray(),
    db.collection('automation_settings').findOne({ userId: targetId }),
  ]);

  return {
    user: {
      _id: String(user._id),
      name: user.name,
      email: user.email,
      userType: user.userType || 'user',
      adminPermissions: user.adminPermissions || [],
      isActive: user.isActive !== false,
      analyticsConsent: user.analyticsConsent !== false,
      location: user.location || '',
      hasResume: Boolean(user.resume?.publicId),
      hasEmailConfig: Boolean(user.emailConfig?.email),
      loginCount: user.loginCount || 0,
      lastLoginAt: user.lastLoginAt || null,
      lastActiveAt: user.lastActiveAt || null,
      createdAt: user.createdAt,
      automationEnabled: Boolean(autoSettings?.enabled),
    },
    jobsByStatus: jobsAgg.map((r: any) => ({ status: r._id || 'Unknown', count: r.count })),
    threadsByStatus: threadsAgg.map((r: any) => ({
      status: r._id || 'sent',
      count: r.count,
      avgScore: r.avgScore !== null && r.avgScore !== undefined ? Math.round(r.avgScore * 10) / 10 : null,
    })),
    activeSessions: sessions.map((s: any) => ({ ...s, _id: String(s._id) })),
    recentActivity: recentActivity.map((a: any) => ({ ...a, _id: String(a._id) })),
  };
}

export async function getAdminBehavior(db: Db, days = 30) {
  const since = new Date(Date.now() - days * 86400_000);

  const [
    eventCounts,
    routeStats,
    frictionEvents,
    draftStats,
    rejectionReasons,
    automationRunStats,
    bounceRecoveryAgg,
  ] = await Promise.all([
    db
      .collection('user_behavior_events')
      .aggregate([
        { $match: { at: { $gte: since } } },
        { $group: { _id: '$event', count: { $sum: 1 }, users: { $addToSet: '$userId' } } },
        { $sort: { count: -1 } },
        { $limit: 15 },
      ])
      .toArray(),
    db
      .collection('user_behavior_events')
      .aggregate([
        { $match: { at: { $gte: since }, event: 'page_view', route: { $exists: true, $ne: '' } } },
        {
          $group: {
            _id: '$route',
            views: { $sum: 1 },
            uniqueUsers: { $addToSet: '$userId' },
            avgDwellMs: { $avg: '$durationMs' },
          },
        },
        { $sort: { views: -1 } },
        { $limit: 15 },
      ])
      .toArray(),
    db
      .collection('user_behavior_events')
      .aggregate([
        {
          $match: {
            at: { $gte: since },
            $or: [{ event: /error|fail|friction/i }, { 'meta.errorCode': { $exists: true } }],
          },
        },
        {
          $group: {
            _id: { event: '$event', route: '$route', code: '$meta.errorCode' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ])
      .toArray(),
    db
      .collection('outreach_drafts')
      .aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { source: '$source', edited: '$editedByUser' },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection('jobs')
      .aggregate([
        { $match: { isDeleted: true, updated_at: { $gte: since } } },
        {
          $project: {
            reason: { $ifNull: ['$subReason', { $ifNull: ['$deletionReason', 'unspecified'] }] },
          },
        },
        { $group: { _id: '$reason', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 12 },
      ])
      .toArray(),
    db
      .collection('automation_runs')
      .aggregate([
        { $match: { startedAt: { $gte: since } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .toArray(),
    db
      .collection('email_threads')
      .aggregate([
        { $match: { status: { $in: ['bounced', 'silent_failed'] }, updatedAt: { $gte: since } } },
        {
          $project: {
            status: 1,
            outboundCount: {
              $size: {
                $filter: { input: { $ifNull: ['$messages', []] }, as: 'm', cond: { $eq: ['$$m.direction', 'out'] } },
              },
            },
          },
        },
        {
          $group: {
            _id: '$status',
            total: { $sum: 1 },
            followedUp: { $sum: { $cond: [{ $gt: ['$outboundCount', 1] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
  ]);

  let totalDrafts = 0;
  let editedDrafts = 0;
  const draftSources: Record<string, number> = {};
  for (const d of draftStats) {
    totalDrafts += d.count;
    if (d._id?.edited) editedDrafts += d.count;
    const src = d._id?.source || 'unknown';
    draftSources[src] = (draftSources[src] || 0) + d.count;
  }

  return {
    days,
    telemetryEvents: eventCounts.map((e: any) => ({
      event: e._id,
      count: e.count,
      uniqueUsers: (e.users || []).length,
    })),
    routeEngagement: routeStats.map((r: any) => ({
      route: r._id,
      views: r.views,
      uniqueUsers: (r.uniqueUsers || []).length,
      avgDwellSec: r.avgDwellMs ? Math.round(r.avgDwellMs / 100) / 10 : null,
    })),
    frictionSignals: frictionEvents.map((f: any) => ({
      event: f._id?.event || 'error',
      route: f._id?.route || 'unknown',
      errorCode: f._id?.code || 'unknown',
      count: f.count,
    })),
    aiDraftBehavior: {
      totalDrafts,
      editedDrafts,
      verbatimAcceptanceRate:
        totalDrafts > 0 ? Math.round(((totalDrafts - editedDrafts) / totalDrafts) * 1000) / 10 : null,
      bySource: Object.entries(draftSources).map(([source, count]) => ({ source, count })),
    },
    rejectionReasons: rejectionReasons.map((r: any) => {
      const key = String(r._id || 'unspecified').toLowerCase();
      const kind = (OPERATIONAL_DELETION_REASONS as readonly string[]).includes(key)
        ? 'operational'
        : (CANDIDATE_REJECTION_REASONS as readonly string[]).includes(key) ||
          (CANDIDATE_REJECTION_SUB_REASONS as readonly string[]).includes(key)
        ? 'candidate_rejection'
        : 'other';
      return { reason: key, kind, count: r.count };
    }),
    automationRunHealth: automationRunStats.map((r: any) => ({ status: r._id || 'unknown', count: r.count })),
    failureRecovery: bounceRecoveryAgg.map((b: any) => ({
      status: b._id,
      total: b.total,
      followedUp: b.followedUp,
      recoveryRate: b.total > 0 ? Math.round((b.followedUp / b.total) * 1000) / 10 : 0,
    })),
  };
}

export async function getAdminSystem(db: Db) {
  const [heartbeat, recentRuns, suppressionCounts, recentAudits] = await Promise.all([
    db.collection('automation_heartbeat').findOne({ _id: 'worker' as any }),
    db
      .collection('automation_runs')
      .find({}, { projection: { userId: 1, status: 1, trigger: 1, phase: 1, summary: 1, startedAt: 1, finishedAt: 1 } })
      .sort({ startedAt: -1 })
      .limit(15)
      .toArray(),
    db
      .collection('outreach_suppressions')
      .aggregate([{ $group: { _id: { scope: '$scope', category: '$category' }, count: { $sum: 1 } } }])
      .toArray(),
    db.collection('admin_audit_logs').find({}).sort({ timestamp: -1 }).limit(30).toArray(),
  ]);

  return {
    worker: heartbeat
      ? {
          online: Boolean(heartbeat.updatedAt && Date.now() - new Date(heartbeat.updatedAt).getTime() < 3 * 60_000),
          pid: heartbeat.pid,
          version: heartbeat.version,
          updatedAt: heartbeat.updatedAt,
          running: Boolean(heartbeat.running),
          activeUsersCount: Array.isArray(heartbeat.users) ? heartbeat.users.length : 0,
        }
      : null,
    recentRuns: recentRuns.map((r: any) => ({
      _id: String(r._id),
      userId: r.userId ? String(r.userId) : undefined,
      status: r.status,
      trigger: r.trigger,
      phase: r.phase,
      summary: r.summary,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
    })),
    suppressions: suppressionCounts.map((s: any) => ({
      scope: s._id?.scope || 'exact_email',
      category: s._id?.category || 'manual',
      count: s.count,
    })),
    auditLogs: recentAudits.map((a: any) => ({
      _id: String(a._id),
      actorEmail: a.actorEmail,
      action: a.action,
      targetUserId: a.targetUserId ? String(a.targetUserId) : null,
      details: a.details,
      ipAddress: a.ipAddress,
      timestamp: a.timestamp,
    })),
  };
}
