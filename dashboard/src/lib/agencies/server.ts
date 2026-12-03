import { Db, ObjectId, Document } from 'mongodb';
import {
  AgencyRecord,
  AgencyStaffContact,
  AgencyStats,
  buildDefaultFooter,
  slugifyAgencyName,
  STARTER_AGENCIES,
} from './constants';

export const AGENCIES_COLLECTION = 'agencies';
export const AGENCY_NOTES_COLLECTION = 'agency_notes';

export function normalizeCompanyName(name: string): string {
  if (!name) return '';
  const cleaned = name
    .replace(/[(),.\-_]/g, ' ')
    .replace(
      /\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi,
      ''
    );
  return cleaned.trim().replace(/\s+/g, ' ').toLowerCase();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeDoc<T>(doc: T): T {
  if (doc === null || doc === undefined) return doc;
  if (Array.isArray(doc)) return doc.map(serializeDoc) as unknown as T;
  if (doc instanceof Date) return doc.toISOString() as unknown as T;
  if (doc instanceof ObjectId) return String(doc) as unknown as T;
  if (typeof doc === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc as Record<string, unknown>)) {
      out[k] = serializeDoc(v);
    }
    return out as T;
  }
  return doc;
}

const starterSeedLocks = new Map<string, Promise<void>>();
let agencyIndexEnsured = false;

const REG_PROGRESS_RANK: Record<string, number> = {
  NOT_STARTED: 0,
  REGISTERED: 1,
  CV_SUBMITTED: 2,
};

function scoreAgencyProgress(doc: Document): number {
  const regRank = REG_PROGRESS_RANK[String(doc.registrationStatus || 'NOT_STARTED')] ?? 0;
  const stageBonus = doc.status && doc.status !== 'target' ? 5 : 0;
  return regRank * 10 + stageBonus;
}

/**
 * Collapses any historical duplicate agency records for the same (userId, slug),
 * keeping the copy with the highest workflow progress (e.g. CV_SUBMITTED over NOT_STARTED)
 * and re-pointing linked notes, email threads, and HR contacts onto the winning agency ID.
 */
export async function dedupeUserAgencies(db: Db, userId: ObjectId): Promise<void> {
  const docs = await db
    .collection(AGENCIES_COLLECTION)
    .find({ userId })
    .sort({ createdAt: 1, _id: 1 })
    .toArray();

  const bySlug = new Map<string, Document[]>();
  for (const d of docs) {
    const slug = String(d.slug || slugifyAgencyName(String(d.name || ''))).trim().toLowerCase();
    if (!slug) continue;
    const group = bySlug.get(slug) ?? [];
    group.push(d);
    bySlug.set(slug, group);
  }

  for (const group of bySlug.values()) {
    if (group.length <= 1) continue;

    const sorted = [...group].sort((a, b) => {
      const scoreDiff = scoreAgencyProgress(b) - scoreAgencyProgress(a);
      if (scoreDiff !== 0) return scoreDiff;
      const bUpd = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      const aUpd = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      return bUpd - aUpd;
    });

    const winner = sorted[0];
    const winnerOid = winner._id instanceof ObjectId ? winner._id : new ObjectId(String(winner._id));
    const loserOids = sorted
      .slice(1)
      .map((l) => (l._id instanceof ObjectId ? l._id : new ObjectId(String(l._id))));
    const loserStrings = loserOids.map((id) => String(id));

    await Promise.all([
      db.collection(AGENCY_NOTES_COLLECTION).updateMany(
        { userId, agencyId: { $in: [...loserOids, ...loserStrings] } },
        { $set: { agencyId: winnerOid } }
      ),
      db.collection('email_threads').updateMany(
        { userId, agencyId: { $in: [...loserOids, ...loserStrings] } },
        { $set: { agencyId: winnerOid } }
      ),
      db.collection<{ agencyIds?: ObjectId[] }>('hr_contacts').updateMany(
        { agencyIds: { $in: loserOids } },
        { $addToSet: { agencyIds: winnerOid } }
      ),
    ]);

    await db.collection<{ agencyIds?: ObjectId[] }>('hr_contacts').updateMany(
      { agencyIds: { $in: loserOids } },
      { $pullAll: { agencyIds: loserOids } }
    );

    await db.collection(AGENCIES_COLLECTION).deleteMany({
      _id: { $in: loserOids },
      userId,
    });
  }
}

export async function ensureStarterAgencies(db: Db, userId: ObjectId): Promise<void> {
  const lockKey = String(userId);
  const existingPromise = starterSeedLocks.get(lockKey);
  if (existingPromise) {
    await existingPromise;
    return;
  }

  const run = (async () => {
    // Always collapse any historical race duplicates before enforcing unique index / counting.
    await dedupeUserAgencies(db, userId);

    if (!agencyIndexEnsured) {
      try {
        await db.collection(AGENCIES_COLLECTION).createIndex(
          { userId: 1, slug: 1 },
          { unique: true, name: 'uniq_user_agency_slug' }
        );
        agencyIndexEnsured = true;
      } catch {
        // Another user or concurrent process may still have legacy duplicates; leave index creation non-fatal.
      }
    }

    const count = await db.collection(AGENCIES_COLLECTION).countDocuments({ userId });
    if (count > 0) return;

    const user = await db.collection('users').findOne(
      { _id: userId },
      { projection: { name: 1, linkedin: 1, phone: 1 } }
    );
    const footer = buildDefaultFooter({
      name: typeof user?.name === 'string' ? user.name : undefined,
      linkedin: typeof user?.linkedin === 'string' ? user.linkedin : undefined,
      phone: typeof user?.phone === 'string' ? user.phone : undefined,
    });
    const now = new Date();

    const ops = STARTER_AGENCIES.map((seed) => ({
      updateOne: {
        filter: { userId, slug: seed.slug },
        update: {
          $setOnInsert: {
            ...seed,
            userId,
            normalizedCompany: normalizeCompanyName(seed.name),
            status: 'target',
            registrationStatus: 'NOT_STARTED',
            includeDefaultFooter: true,
            defaultFooter: footer,
            createdAt: now,
            updatedAt: now,
          },
        },
        upsert: true,
      },
    }));

    if (ops.length > 0) {
      await db.collection(AGENCIES_COLLECTION).bulkWrite(ops, { ordered: false });
    }
  })();

  starterSeedLocks.set(lockKey, run);
  try {
    await run;
  } finally {
    starterSeedLocks.delete(lockKey);
  }
}

export function buildAgencyContactFilter(agency: Document): Record<string, unknown> {
  const agencyOid = agency._id instanceof ObjectId ? agency._id : new ObjectId(String(agency._id));
  const norm = normalizeCompanyName(String(agency.name || ''));
  const domains = Array.isArray(agency.domains)
    ? (agency.domains as string[]).map((d) => d.trim().toLowerCase()).filter(Boolean)
    : [];
  const generalEmails = Array.isArray(agency.generalEmails)
    ? (agency.generalEmails as string[]).map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];

  const orClauses: Record<string, unknown>[] = [{ agencyIds: agencyOid }];
  if (norm) {
    orClauses.push({ normalized_company: norm });
  }
  if (agency.name) {
    orClauses.push({ company_name: { $regex: escapeRegex(String(agency.name).split(/\s+/)[0]), $options: 'i' } });
  }
  for (const d of domains) {
    const domRe = `@${escapeRegex(d)}$`;
    orClauses.push({ proEmail: { $regex: domRe, $options: 'i' } });
    orClauses.push({ linkedinEmail: { $regex: domRe, $options: 'i' } });
    orClauses.push({ 'emails.email': { $regex: domRe, $options: 'i' } });
  }
  if (generalEmails.length > 0) {
    orClauses.push({ proEmail: { $in: generalEmails } });
  }
  return { $or: orClauses };
}

export function buildAgencyThreadFilter(
  userId: ObjectId,
  agency: Document,
  staffEmails: string[]
): Record<string, unknown> {
  const agencyOid = agency._id instanceof ObjectId ? agency._id : new ObjectId(String(agency._id));
  const domains = Array.isArray(agency.domains)
    ? (agency.domains as string[]).map((d) => d.trim().toLowerCase()).filter(Boolean)
    : [];
  const generalEmails = Array.isArray(agency.generalEmails)
    ? (agency.generalEmails as string[]).map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];

  const allEmails = Array.from(new Set([...staffEmails, ...generalEmails].filter(Boolean)));
  const orClauses: Record<string, unknown>[] = [{ agencyId: agencyOid }, { agencyId: String(agencyOid) }];

  if (allEmails.length > 0) {
    orClauses.push({ toEmail: { $in: allEmails } });
    orClauses.push({ toEmails: { $in: allEmails } });
  }
  for (const d of domains) {
    orClauses.push({ toEmail: { $regex: `@${escapeRegex(d)}$`, $options: 'i' } });
  }
  if (agency.name) {
    orClauses.push({ company: { $regex: `^${escapeRegex(String(agency.name))}$`, $options: 'i' } });
  }

  return { userId, $or: orClauses };
}

export function pickContactEmail(doc: Document): { email: string; label: string } {
  const emailsArr = Array.isArray(doc.emails) ? (doc.emails as Document[]) : [];
  for (const item of emailsArr) {
    const val = typeof item?.email === 'string' ? item.email.trim().toLowerCase() : '';
    const status = String(item?.validationStatus || '').toLowerCase();
    if (val && status !== 'invalid') {
      return { email: val, label: status || String(doc.emailLabel || 'untested') };
    }
  }
  const direct = String(doc.proEmail || doc.linkedinEmail || '').trim().toLowerCase();
  return { email: direct, label: direct ? String(doc.emailLabel || 'untested') : '' };
}

export async function loadAgencyStaffAndThreads(
  db: Db,
  userId: ObjectId,
  agency: Document
): Promise<{
  staff: AgencyStaffContact[];
  threads: Document[];
  stats: AgencyStats;
}> {
  const contactDocs = await db
    .collection('hr_contacts')
    .find(buildAgencyContactFilter(agency))
    .sort({ isGenericMailbox: 1, updated_at: -1, _id: -1 })
    .limit(200)
    .toArray();

  const contactIds = contactDocs.map((c) => c._id);
  const staffEmails = contactDocs.map((c) => pickContactEmail(c).email).filter(Boolean);

  const [interactions, threads, notesCount] = await Promise.all([
    contactIds.length
      ? db
        .collection('hr_user_interactions')
        .find({ userId, contactId: { $in: contactIds } })
        .toArray()
      : Promise.resolve([]),
    db
      .collection('email_threads')
      .find(buildAgencyThreadFilter(userId, agency, staffEmails))
      .sort({ updatedAt: -1 })
      .limit(200)
      .toArray(),
    db.collection(AGENCY_NOTES_COLLECTION).countDocuments({ userId, agencyId: agency._id }),
  ]);

  const interMap = new Map<string, Document>();
  for (const it of interactions) {
    interMap.set(String(it.contactId), it);
  }

  const threadsByEmail = new Map<string, Document[]>();
  for (const th of threads) {
    const targets = new Set<string>([
      String(th.toEmail || '').trim().toLowerCase(),
      ...(Array.isArray(th.toEmails) ? th.toEmails.map((x: unknown) => String(x || '').trim().toLowerCase()) : []),
    ]);
    for (const em of targets) {
      if (!em) continue;
      const list = threadsByEmail.get(em) || [];
      list.push(th);
      threadsByEmail.set(em, list);
    }
  }

  const staff: AgencyStaffContact[] = contactDocs.map((d) => {
    const best = pickContactEmail(d);
    const inter = interMap.get(String(d._id));
    const personThreads = best.email ? threadsByEmail.get(best.email) || [] : [];
    const latestThread = personThreads[0];
    const hasReply =
      Boolean(inter?.emailReplied) ||
      personThreads.some((t) => Boolean(t.lastInboundAt) || ['replied', 'interview', 'offer'].includes(String(t.status)));
    const contacted =
      Boolean(inter?.emailSent === true || inter?.emailSent === 'Yes') || personThreads.length > 0;
    const firstName = String(d.firstName || '').trim();
    const lastName = String(d.lastName || '').trim();

    return {
      id: String(d._id),
      firstName,
      lastName,
      name: [firstName, lastName].filter(Boolean).join(' ') || 'Hiring Consultant',
      title: String(d.job_title || d.occupation || ''),
      company: String(d.company_name || agency.name || ''),
      email: best.email,
      emailLabel: best.label,
      phone: String(d.phone || d.mobile || ''),
      linkedinUrl: String(d.linkedinUrl || ''),
      location: String(d.location || '').replace(/\s{2,}/g, ', '),
      isGenericMailbox: Boolean(d.isGenericMailbox),
      tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
      contacted,
      lastContactedAt: inter?.lastEmailSentDate
        ? String(inter.lastEmailSentDate)
        : latestThread?.lastOutboundAt
          ? new Date(latestThread.lastOutboundAt).toISOString().split('T')[0]
          : null,
      replied: hasReply,
      threadCount: personThreads.length,
      latestThreadStatus: latestThread ? String(latestThread.status || 'sent') : null,
    };
  });

  const emailsSentCount = threads.reduce((acc, t) => {
    const msgs = Array.isArray(t.messages) ? t.messages : [];
    const outCount = msgs.filter((m: Document) => m?.direction === 'out').length;
    return acc + Math.max(1, outCount);
  }, 0);

  const repliesCount = threads.filter(
    (t) => Boolean(t.lastInboundAt) || ['replied', 'interview', 'offer'].includes(String(t.status))
  ).length;

  const latestThreadTs = threads[0]?.updatedAt ? new Date(threads[0].updatedAt).toISOString() : null;
  const stats: AgencyStats = {
    staffCount: staff.length,
    verifiedEmailCount: staff.filter((s) => Boolean(s.email)).length,
    emailsSentCount,
    contactedStaffCount: staff.filter((s) => s.contacted).length,
    repliesCount,
    notesCount,
    lastActivityAt: latestThreadTs || (agency.updatedAt ? new Date(agency.updatedAt).toISOString() : null),
  };

  return { staff, threads, stats };
}

export function buildNewAgencyDocument(
  userId: ObjectId,
  body: Record<string, unknown>,
  defaultFooter: string
): Omit<AgencyRecord, '_id' | 'userId' | 'createdAt' | 'updatedAt'> & {
  userId: ObjectId;
  normalizedCompany: string;
  createdAt: Date;
  updatedAt: Date;
} {
  const name = String(body.name || '').trim().slice(0, 120);
  const toList = (val: unknown) =>
    Array.isArray(val)
      ? val.map((x) => String(x || '').trim()).filter(Boolean)
      : String(val || '')
        .split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean);

  const website = String(body.website || '').trim().slice(0, 400);
  const inferredDomain = (() => {
    try {
      return website ? new URL(website.startsWith('http') ? website : `https://${website}`).hostname.replace(/^www\./, '') : '';
    } catch {
      return '';
    }
  })();
  const domains = Array.from(new Set([...toList(body.domains).map((d) => d.toLowerCase()), ...(inferredDomain ? [inferredDomain] : [])]));

  const now = new Date();
  return {
    userId,
    slug: slugifyAgencyName(name) || `agency-${Date.now()}`,
    name,
    normalizedCompany: normalizeCompanyName(name),
    priority: Math.max(1, Math.min(99, Number(body.priority) || 5)),
    status: 'target',
    registrationStatus: 'NOT_STARTED',
    website: website || (domains[0] ? `https://${domains[0]}` : ''),
    domains,
    registerUrl: String(body.registerUrl || website || '').trim().slice(0, 500),
    applyUrl: String(body.applyUrl || body.registerUrl || website || '').trim().slice(0, 500),
    jobsUrl: String(body.jobsUrl || website || '').trim().slice(0, 500),
    linkedinSearchUrl:
      String(body.linkedinSearchUrl || '').trim().slice(0, 500) ||
      `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${name} IT Recruiter India`)}`,
    generalEmails: toList(body.generalEmails).map((e) => e.toLowerCase()),
    whatsapp: String(body.whatsapp || '').trim().slice(0, 60),
    locations: toList(body.locations).length ? toList(body.locations) : ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Remote'],
    targetRoles: toList(body.targetRoles).length ? toList(body.targetRoles) : ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: String(body.expectedCtc || '₹11–12 LPA (negotiable)').trim().slice(0, 120),
    strategyNote: String(body.strategyNote || '').trim().slice(0, 1000),
    includeDefaultFooter: body.includeDefaultFooter !== false,
    defaultFooter: typeof body.defaultFooter === 'string' ? body.defaultFooter.slice(0, 2000) : defaultFooter,
    createdAt: now,
    updatedAt: now,
  };
}
