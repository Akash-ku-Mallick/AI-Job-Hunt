import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';

interface EmailRequestBody {
  jobTitle?: string;
  company?: string;
  contactEmail?: string | string[];
  to?: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  emailBody: string;
  subject?: string;
  folderName?: string;
  referenceUrl?: string;
  forceSend?: boolean;
  // 'current' attaches the user's own uploaded resume; 'tailored' attaches a tailored resume they generated
  resumeMode?: 'current' | 'tailored' | 'none';
  tailoredResumePublicId?: string;
  // In-thread reply metadata
  inReplyTo?: string;
  references?: string[];
  threadId?: string;
  agencyId?: string;
  customAttachments?: { filename: string; contentBase64: string; contentType?: string }[];
  archetype?: string;
  opener?: string;
}

const safeFilePart = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

function parseEmailList(input: unknown): string[] {
  if (!input) return [];
  const rawList: string[] = Array.isArray(input) ? input.flat() : [String(input)];
  const result: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    // Split by commas, semicolons, or newlines
    const split = item.split(/[\r\n,;]+/);
    for (const part of split) {
      const trimmed = part.trim();
      if (trimmed.length > 0) {
        result.push(trimmed);
      }
    }
  }
  // Deduplicate while preserving order
  return Array.from(new Set(result));
}

function extractAddress(emailStr: string): string {
  const match = emailStr.match(/<([^>]+)>/);
  if (match && match[1]) {
    return match[1].trim().toLowerCase();
  }
  return emailStr.trim().toLowerCase();
}

export async function POST(request: Request) {
  // Emails go out under the logged-in user's own name, mailbox and resume
  const { user: authUser, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const {
      jobTitle = "Software / Engineering Role",
      company = "Company",
      contactEmail,
      cc,
      bcc,
      emailBody,
      subject,
      folderName = "",
      referenceUrl = "",
      forceSend = false,
      resumeMode = 'current',
      tailoredResumePublicId = '',
      inReplyTo,
      references,
      threadId,
      agencyId,
      customAttachments,
      archetype,
      opener
    } = body as EmailRequestBody;

    if (!contactEmail && !(body as any).to) {
      return NextResponse.json({ error: "Recipient contact email is required." }, { status: 400 });
    }

    const rawTo = contactEmail || (body as any).to;
    const toEmails = parseEmailList(rawTo);
    if (toEmails.length === 0) {
      return NextResponse.json({ error: "At least one valid recipient email is required." }, { status: 400 });
    }

    const toEmailsClean = toEmails.map(extractAddress).filter(Boolean);
    if (toEmailsClean.length === 0) {
      return NextResponse.json({ error: "At least one valid recipient email is required." }, { status: 400 });
    }

    const ccEmails = parseEmailList(cc);
    const ccEmailsClean = ccEmails.map(extractAddress).filter(Boolean);

    const bccEmails = parseEmailList(bcc);
    const bccEmailsClean = bccEmails.map(extractAddress).filter(Boolean);

    const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');

    // Duplicate email check
    const userIdObj = new (await import('mongodb')).ObjectId(authUser!.userId);

    if (!forceSend && !inReplyTo && !threadId) {
      // 1. Check MongoDB
      try {
        const { getDb } = await import('@/app/lib/db');
        const db = await getDb();
        if (db) {
          const matchQuery: any = {
            $or: [
              { ReferenceURL: referenceUrl },
              { url: referenceUrl },
              { Title: jobTitle, Company: company }
            ],
            sent_emails: { $in: toEmailsClean }
          };
          if (userIdObj) {
            matchQuery.userId = userIdObj;
          }
          const existingJob = await db.collection('jobs').findOne(matchQuery);
          if (existingJob) {
            const alreadySentList = (existingJob.sent_emails || [])
              .map((e: string) => (typeof e === 'string' ? e.toLowerCase() : ''))
              .filter((e: string) => toEmailsClean.includes(e));
            const alreadySentDisplay = alreadySentList.length > 0 ? alreadySentList.join(', ') : toEmailsClean.join(', ');
            return NextResponse.json({ 
              error: `An email has already been sent to ${alreadySentDisplay} for this position (${jobTitle} at ${company}).`, 
              alreadySent: true 
            }, { status: 400 });
          }
        }
      } catch (dbCheckErr) {
        console.warn("MongoDB pre-send check failed:", dbCheckErr);
      }

      // 2. Check frontend_jobs.json fallback
      if (fs.existsSync(jobsFilePath)) {
        try {
          const jobsData = JSON.parse(fs.readFileSync(jobsFilePath, 'utf8'));
          const targetJob = jobsData.find((j: any) => 
            (referenceUrl && (j.ReferenceURL === referenceUrl || j.url === referenceUrl)) ||
            (j.Title === jobTitle && j.Company === company)
          );
          if (targetJob && Array.isArray(targetJob.sent_emails)) {
            const alreadySentList = targetJob.sent_emails
              .map((e: string) => (typeof e === 'string' ? e.toLowerCase() : ''))
              .filter((e: string) => toEmailsClean.includes(e));
            if (alreadySentList.length > 0) {
              return NextResponse.json({ 
                error: `An email has already been sent to ${alreadySentList.join(', ')} for this position (${jobTitle} at ${company}).`, 
                alreadySent: true 
              }, { status: 400 });
            }
          }
        } catch (jsonErr) {
          console.error("Error checking frontend_jobs.json for duplicates:", jsonErr);
        }
      }
    }

    // Resolve the sender: the user's own DB email config. email_config.json is the primary
    // account's mailbox, so only the primary user may fall back to it.
    const { getDb } = await import('@/app/lib/db');
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database service unavailable." }, { status: 503 });
    }

    // Pre-send Delivery Intelligence: check suppression list
    try {
      const exactSuppressed = await db.collection('outreach_suppressions').findOne({
        email: { $in: toEmailsClean },
        scope: 'exact_email'
      });
      if (exactSuppressed && !forceSend) {
        return NextResponse.json({
          error: `Delivery blocked: ${exactSuppressed.email} is known to be non-existent or permanently bounced (${exactSuppressed.reason || 'undeliverable 5.1.1'}).`,
          suppressed: true,
          email: exactSuppressed.email
        }, { status: 400 });
      }

      if (!forceSend && !inReplyTo && !threadId) {
        const domains = Array.from(new Set(toEmailsClean.map((e: string) => e.split('@')[1]).filter(Boolean)));
        const domainSuppressed = await db.collection('outreach_suppressions').findOne({
          domain: { $in: domains },
          scope: 'domain_policy'
        });
        if (domainSuppressed) {
          return NextResponse.json({
            error: `Notice: ${domainSuppressed.domain} blocks external cold emails by tenant policy (${domainSuppressed.smtpCode || '5.7.1'}). Outreach via LinkedIn is recommended.`,
            policyBlocked: true,
            domain: domainSuppressed.domain
          }, { status: 400 });
        }
      }
    } catch (suppErr) {
      console.warn("Pre-send suppression check failed:", suppErr);
    }
    const userDoc = await db.collection('users').findOne({ _id: userIdObj });
    if (!userDoc) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    const primaryUser = await db.collection('users').findOne({}, { projection: { _id: 1 } });
    const isPrimaryUser = primaryUser?._id?.equals(userIdObj) ?? false;
    const senderName: string = userDoc.name || authUser!.email;

    let config: any = userDoc.emailConfig?.email ? userDoc.emailConfig : null;
    if (!config && isPrimaryUser) {
      const configFilePath = path.join(process.cwd(), '..', 'email_config.json');
      if (fs.existsSync(configFilePath)) {
        config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
      }
    }
    if (!config) {
      return NextResponse.json({ error: "Email configuration not found. Please configure your email in the dashboard settings." }, { status: 400 });
    }

    if (!config.email || !config.password) {
      return NextResponse.json({ error: "Email credentials not configured in dashboard settings." }, { status: 400 });
    }

    // Configure Nodemailer using saved config
    const transporter = nodemailer.createTransport({
      host: config.host || "smtp.gmail.com",
      port: parseInt(config.port || "587", 10),
      secure: config.port === '465',
      auth: {
        user: config.email,
        pass: config.password
      }
    });

    const attachments: any[] = [];
    const { downloadPdfFromCloudinary } = await import('@/app/lib/cloudinary');

    if (resumeMode === 'none') {
      // The user chose to send without any resume attached
    } else if (resumeMode === 'tailored') {
      // A tailored resume the user generated for this JD (stored in Cloudinary, owned by this user)
      if (!tailoredResumePublicId) {
        return NextResponse.json({ error: "No tailored resume selected. Generate one first." }, { status: 400 });
      }
      const tailored = await db.collection('tailored_resumes').findOne({ userId: userIdObj, publicId: tailoredResumePublicId });
      if (!tailored) {
        return NextResponse.json({ error: "Tailored resume not found. Generate it again." }, { status: 404 });
      }
      try {
        attachments.push({
          filename: tailored.filename,
          content: await downloadPdfFromCloudinary(tailored.publicId, tailored.format || 'pdf')
        });
      } catch (dlErr: any) {
        return NextResponse.json({ error: `Could not attach the tailored resume: ${dlErr.message}. Email not sent.` }, { status: 502 });
      }
    } else {
      // Legacy: tailored CV written by the batch pipeline (main.py) for the primary account
      if (isPrimaryUser && folderName) {
        const tailoredPdfPath = path.join(process.cwd(), '..', 'outputs', folderName, 'tailored_cv.pdf');
        if (fs.existsSync(tailoredPdfPath)) {
          attachments.push({ filename: `${safeFilePart(senderName)}_${safeFilePart(company)}_CV.pdf`, path: tailoredPdfPath });
        }
      }
      // The user's own uploaded resume
      if (attachments.length === 0 && userDoc.resume?.publicId) {
        try {
          attachments.push({
            filename: `${safeFilePart(senderName)}_Resume.pdf`,
            content: await downloadPdfFromCloudinary(userDoc.resume.publicId, userDoc.resume.format || 'pdf')
          });
        } catch (dlErr: any) {
          console.warn('Could not download resume from Cloudinary:', dlErr);
        }
      }
      // Primary account only: local master resume
      if (attachments.length === 0 && isPrimaryUser) {
        const masterResumePath = path.join(process.cwd(), '..', 'my_resume.pdf');
        if (fs.existsSync(masterResumePath)) {
          attachments.push({ filename: `${safeFilePart(senderName)}_Resume.pdf`, path: masterResumePath });
        }
      }
      // 'current' promises the user's resume is attached, so never send without one
      if (attachments.length === 0) {
        if (userDoc.resume?.publicId) {
          return NextResponse.json({ error: "Could not attach your resume right now. Email not sent; please try again." }, { status: 502 });
        }
        return NextResponse.json({ error: "You haven't uploaded a resume yet. Upload one on the Profile page first. Email not sent." }, { status: 400 });
      }
    }

    if (Array.isArray(customAttachments) && customAttachments.length > 0) {
      let extraBytes = 0;
      for (const att of customAttachments.slice(0, 5)) {
        if (!att || typeof att.filename !== 'string' || typeof att.contentBase64 !== 'string') continue;
        const rawB64 = att.contentBase64.includes(',') ? att.contentBase64.split(',').pop() || '' : att.contentBase64;
        const buf = Buffer.from(rawB64, 'base64');
        extraBytes += buf.byteLength;
        if (buf.byteLength === 0 || extraBytes > 8 * 1024 * 1024) {
          return NextResponse.json({ error: "Custom attachments exceed the 8 MB limit." }, { status: 400 });
        }
        attachments.push({
          filename: path.basename(att.filename).slice(0, 120) || 'attachment.pdf',
          content: buf,
          ...(typeof att.contentType === 'string' && att.contentType ? { contentType: att.contentType } : {}),
        });
      }
    }

    const finalSubject = subject || `Application for ${jobTitle} - ${senderName}`;

    const toRecipients = toEmails.length === 1 ? toEmails[0] : toEmails;
    const ccRecipients = ccEmails.length > 0 ? (ccEmails.length === 1 ? ccEmails[0] : ccEmails) : undefined;
    const bccRecipients = bccEmails.length > 0 ? (bccEmails.length === 1 ? bccEmails[0] : bccEmails) : undefined;

    // Send the email
    const info = await transporter.sendMail({
      from: `"${senderName.replace(/"/g, '')}" <${config.email}>`,
      to: toRecipients,
      cc: ccRecipients,
      bcc: bccRecipients,
      subject: finalSubject,
      text: emailBody,
      attachments,
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(Array.isArray(references) && references.length > 0 ? { references: references.join(' ') } : {})
    });

    // Record email sent tracking in MongoDB
    let resolvedThreadId: string | undefined = threadId;
    try {
      const { getDb } = await import('@/app/lib/db');
      const db = await getDb();
      if (db) {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const sentTimeStr = now.toISOString();

        const toStr = toEmailsClean.join(', ');
        const ccStr = ccEmailsClean.length > 0 ? ccEmailsClean.join(', ') : undefined;
        const bccStr = bccEmailsClean.length > 0 ? bccEmailsClean.join(', ') : undefined;

        const historyEntry = {
          jobTitle,
          company,
          subject: finalSubject,
          body: emailBody,
          messageId: info.messageId,
          sentAt: sentTimeStr,
          date: dateStr,
          attachmentCount: attachments.length,
          // Which resume went out, so follow-ups can offer the same one
          resume: {
            mode: resumeMode === 'tailored' || resumeMode === 'none' ? resumeMode : 'current',
            filename: attachments[0]?.filename,
            ...(resumeMode === 'tailored' ? { tailoredResumePublicId } : {})
          },
          to: toStr,
          toEmails: toEmailsClean,
          cc: ccStr,
          ccEmails: ccEmailsClean.length > 0 ? ccEmailsClean : undefined,
          bcc: bccStr,
          bccEmails: bccEmailsClean.length > 0 ? bccEmailsClean : undefined,
          channel: "email"
        };

        interface HRContactDocument {
          emailSent?: string;
          lastEmailSentDate?: string;
          lastEmailSentTimestamp?: string;
          sentEmailsHistory?: any[];
        }

        // Helper function to normalize company names
        const normalizeCompanyName = (name: string): string => {
          if (!name) return "";
          let clean = name.replace(/[\(\),\.\-_]/g, ' ');
          clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
          return clean.trim().replace(/\s+/g, ' ').toLowerCase();
        };

        // 1. Update or Insert hr_contacts in shared pool for each recipient
        for (const emailClean of toEmailsClean) {
          const existingHR = await db.collection<any>('hr_contacts').findOne({
            $or: [
              { proEmail: { $regex: `^${emailClean}$`, $options: 'i' } },
              { linkedinEmail: { $regex: `^${emailClean}$`, $options: 'i' } },
              { "emails.email": { $regex: `^${emailClean}$`, $options: 'i' } }
            ]
          });

          let targetContactId: any;

          if (!existingHR) {
            const newHRContact = {
              firstName: "HR",
              lastName: "Recruiter",
              company_name: company,
              normalized_company: normalizeCompanyName(company),
              proEmail: emailClean,
              job_title: "Recruiting / Hiring Team",
              status: "HR_SCANNED",
              tags: ["EXTRACTED_FROM_JD", "AUTO_ADDED_ON_SEND", "SHARED_POOL"],
              emails: [
                {
                  email: emailClean,
                  type: 'work',
                  source: 'USER_PROVIDED',
                  validationStatus: 'deliverable',
                  emailConfidence: 85,
                  isPrimary: true,
                  validVotes: 1,
                  bounceReports: 0,
                  createdAt: now
                }
              ],
              contributedBy: userIdObj ? { userId: userIdObj, userEmail: authUser?.email } : undefined,
              contributors: userIdObj ? [userIdObj] : [],
              updated_at: now,
              created_at: now,
              emailSent: "Yes",
              lastEmailSentDate: dateStr,
              lastEmailSentTimestamp: sentTimeStr,
              sentEmailsHistory: [historyEntry]
            };
            const insertRes = await db.collection('hr_contacts').insertOne(newHRContact);
            targetContactId = insertRes.insertedId;
          } else {
            targetContactId = existingHR._id;
            await db.collection('hr_contacts').updateOne(
              { _id: existingHR._id },
              {
                $set: {
                  updated_at: now,
                  lastEmailSentDate: dateStr,
                  lastEmailSentTimestamp: sentTimeStr
                },
                $push: {
                  sentEmailsHistory: historyEntry
                } as any
              }
            );
          }

          // Record interaction in hr_user_interactions for this user
          if (userIdObj && targetContactId) {
            await db.collection('hr_user_interactions').updateOne(
              { userId: userIdObj, contactId: targetContactId },
              {
                $set: {
                  emailSent: true,
                  lastEmailSentDate: dateStr,
                  lastEmailSentTimestamp: sentTimeStr,
                  updatedAt: now
                },
                $push: {
                  sentEmailsHistory: historyEntry
                } as any,
                $setOnInsert: {
                  createdAt: now
                }
              },
              { upsert: true }
            );
          }
        }

        // 2. Update jobs with sent_emails array and outreach_history in MongoDB
        const jobMatchFilter = {
          $or: [
            ...(referenceUrl ? [{ ReferenceURL: referenceUrl }, { url: referenceUrl }] : []),
            { Title: jobTitle, Company: company }
          ]
        };
        const matchedJobDoc = await db.collection('jobs').findOne(
          userIdObj ? { ...jobMatchFilter, userId: userIdObj } : jobMatchFilter,
          { projection: { _id: 1, ReferenceURL: 1 } }
        );
        await db.collection('jobs').updateMany(
          jobMatchFilter,
          { 
            $addToSet: { 
              sent_emails: { $each: toEmailsClean },
              outreach_history: historyEntry
            },
            $set: { lastOutreachDate: dateStr, Status: "Outreach Sent" } 
          }
        );

        // 2b. Upsert unified email_threads ledger for privacy-scoped watching & AI scoring
        try {
          const normMid = (info.messageId || '').trim().toLowerCase();
          const normReply = (inReplyTo || '').trim().toLowerCase();
          const normRefs = (Array.isArray(references) ? references : []).map((r) => String(r).trim().toLowerCase()).filter(Boolean);
          const allMids = Array.from(new Set([normMid, normReply, ...normRefs].filter(Boolean)));
          const msgEntry = {
            direction: 'out',
            kind: normReply || threadId ? 'reply' : 'initial',
            messageId: normMid,
            inReplyTo: normReply || null,
            from: String(config.email || '').trim().toLowerCase(),
            to: toEmailsClean,
            subject: finalSubject,
            bodyText: emailBody.slice(0, 20000),
            snippet: emailBody.slice(0, 300),
            at: now,
          };

          const { ObjectId: MongoObjectId } = await import('mongodb');
          let existingThread: any = null;
          if (threadId && MongoObjectId.isValid(threadId)) {
            existingThread = await db.collection('email_threads').findOne({ _id: new MongoObjectId(threadId), userId: userIdObj });
          }
          if (!existingThread && normReply) {
            existingThread = await db.collection('email_threads').findOne({ userId: userIdObj, messageIds: normReply });
          }

          if (existingThread) {
            resolvedThreadId = String(existingThread._id);
            await db.collection('email_threads').updateOne(
              { _id: existingThread._id },
              {
                $set: {
                  lastOutboundAt: now,
                  updatedAt: now,
                  status: ['replied', 'interview', 'offer'].includes(existingThread.status) ? existingThread.status : 'sent',
                  ...(agencyId && MongoObjectId.isValid(agencyId) ? { agencyId: new MongoObjectId(agencyId) } : {}),
                },
                $addToSet: {
                  messageIds: { $each: allMids },
                  toEmails: { $each: toEmailsClean },
                },
                $push: { messages: msgEntry } as any,
              }
            );
          } else {
            const insertThreadRes = await db.collection('email_threads').insertOne({
              userId: userIdObj,
              ...(agencyId && MongoObjectId.isValid(agencyId) ? { agencyId: new MongoObjectId(agencyId) } : {}),
              jobId: matchedJobDoc?._id || null,
              jobRef: referenceUrl || matchedJobDoc?.ReferenceURL || '',
              company,
              jobTitle,
              fromEmail: String(config.email || '').trim().toLowerCase(),
              toEmail: toEmailsClean[0] || '',
              toEmails: toEmailsClean,
              rootMessageId: normMid,
              messageIds: allMids,
              gmailThreadId: null,
              source: 'manual',
              archetype: archetype || null,
              opener: opener || null,
              resumeMode: resumeMode === 'tailored' || resumeMode === 'none' ? resumeMode : 'current',
              subject: finalSubject,
              messages: [msgEntry],
              status: 'sent',
              delivery: { status: 'pending', category: null, smtpCode: null, diagnostic: null, provider: null },
              aiAnalysis: {
                outcome: 'PENDING',
                score: null,
                sentiment: 'neutral',
                summary: 'Awaiting recipient response.',
                whatWorkedOrFailed: '',
                recommendedAction: 'wait',
                suggestedReply: '',
                analyzedAt: null,
                model: null,
              },
              sentAt: now,
              lastOutboundAt: now,
              lastInboundAt: null,
              lastCheckedAt: now,
              createdAt: now,
              updatedAt: now,
            });
            resolvedThreadId = String(insertThreadRes.insertedId);
          }
        } catch (threadErr) {
          console.warn('Error updating email_threads:', threadErr);
        }

        // 3. Update frontend_jobs.json
        if (fs.existsSync(jobsFilePath)) {
          try {
            const jobsData = JSON.parse(fs.readFileSync(jobsFilePath, 'utf8'));
            let updated = false;
            for (const j of jobsData) {
              if ((referenceUrl && (j.ReferenceURL === referenceUrl || j.url === referenceUrl)) || (j.Title === jobTitle && j.Company === company)) {
                if (!Array.isArray(j.sent_emails)) j.sent_emails = [];
                if (!Array.isArray(j.outreach_history)) j.outreach_history = [];
                for (const em of toEmailsClean) {
                  if (!j.sent_emails.includes(em)) {
                    j.sent_emails.push(em);
                  }
                }
                j.outreach_history.push(historyEntry);
                j.Status = "Outreach Sent";
                updated = true;
              }
            }
            if (updated) {
              fs.writeFileSync(jobsFilePath, JSON.stringify(jobsData, null, 2), 'utf8');
            }
          } catch (jsonErr) {
            console.error("Error updating frontend_jobs.json sent_emails:", jsonErr);
          }
        }

        // 4. Log into activity_logs
        await db.collection('activity_logs').insertOne({
          userId: userIdObj,
          type: "EMAIL_SENT",
          title: `Email sent to ${toStr}`,
          description: `Sent outreach email for "${jobTitle}" at ${company}. Subject: ${finalSubject}`,
          metadata: {
            recipientEmail: toStr,
            toEmails: toEmailsClean,
            cc: ccStr,
            ccEmails: ccEmailsClean.length > 0 ? ccEmailsClean : undefined,
            bcc: bccStr,
            bccEmails: bccEmailsClean.length > 0 ? bccEmailsClean : undefined,
            company,
            jobTitle,
            subject: finalSubject,
            messageId: info.messageId,
            threadId: resolvedThreadId,
            jobRef: referenceUrl || undefined,
            attachmentsCount: attachments.length
          },
          color: "emerald",
          timestamp: now,
          date_str: dateStr
        });
      }
    } catch (dbErr) {
      console.error("Error logging email activity to MongoDB:", dbErr);
    }

    return NextResponse.json({
      success: true,
      messageId: info.messageId,
      threadId: resolvedThreadId,
      attachmentCount: attachments.length,
      attachmentName: attachments[0]?.filename
    });
  } catch (error: unknown) {
    console.error("Email error:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
