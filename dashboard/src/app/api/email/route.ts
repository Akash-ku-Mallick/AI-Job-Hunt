import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';

interface EmailRequestBody {
  jobTitle?: string;
  company?: string;
  contactEmail: string;
  cc?: string;
  bcc?: string;
  emailBody: string;
  subject?: string;
  folderName?: string;
  referenceUrl?: string;
  forceSend?: boolean;
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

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
      forceSend = false 
    } = body as EmailRequestBody;

    if (!contactEmail || !contactEmail.trim()) {
      return NextResponse.json({ error: "Recipient contact email is required." }, { status: 400 });
    }

    const emailClean = contactEmail.trim().toLowerCase();
    const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');

    // Duplicate email check
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const userIdObj = authUser ? new (await import('mongodb')).ObjectId(authUser.userId) : undefined;

    if (!forceSend) {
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
            sent_emails: emailClean
          };
          if (userIdObj) {
            matchQuery.userId = userIdObj;
          }
          const existingJob = await db.collection('jobs').findOne(matchQuery);
          if (existingJob) {
            return NextResponse.json({ 
              error: `An email has already been sent to ${contactEmail} for this position (${jobTitle} at ${company}).`, 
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
          if (targetJob && Array.isArray(targetJob.sent_emails) && targetJob.sent_emails.includes(emailClean)) {
            return NextResponse.json({ 
              error: `An email has already been sent to ${contactEmail} for this position (${jobTitle} at ${company}).`, 
              alreadySent: true 
            }, { status: 400 });
          }
        } catch (jsonErr) {
          console.error("Error checking frontend_jobs.json for duplicates:", jsonErr);
        }
      }
    }

    // Resolve Email Config (User DB config first, then fallback to email_config.json)
    let config: any = null;
    if (authUser) {
      try {
        const { getDb } = await import('@/app/lib/db');
        const db = await getDb();
        if (db) {
          const userDoc = await db.collection('users').findOne({ _id: userIdObj });
          if (userDoc && userDoc.emailConfig && userDoc.emailConfig.email) {
            config = userDoc.emailConfig;
          }
        }
      } catch (e) {}
    }

    if (!config) {
      const configFilePath = path.join(process.cwd(), '..', 'email_config.json');
      if (!fs.existsSync(configFilePath)) {
        return NextResponse.json({ error: "Email configuration not found. Please configure it in the dashboard settings." }, { status: 400 });
      }
      config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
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
    
    // Check if tailored CV PDF exists
    if (folderName) {
      const tailoredPdfPath = path.join(process.cwd(), '..', 'outputs', folderName, 'tailored_cv.pdf');
      if (fs.existsSync(tailoredPdfPath)) {
        attachments.push({
          filename: `${company.replace(/\s+/g, '_')}_Akash_Mallick_CV.pdf`,
          path: tailoredPdfPath
        });
      }
    }

    // Fallback to master resume if no tailored CV was attached
    if (attachments.length === 0) {
      const masterResumePath = path.join(process.cwd(), '..', 'my_resume.pdf');
      const altResumePath = path.join(process.cwd(), '..', 'my-cv.pdf');
      if (fs.existsSync(masterResumePath)) {
        attachments.push({
          filename: `Akash_Kumar_Mallick_Resume.pdf`,
          path: masterResumePath
        });
      } else if (fs.existsSync(altResumePath)) {
        attachments.push({
          filename: `Akash_Kumar_Mallick_Resume.pdf`,
          path: altResumePath
        });
      }
    }

    const finalSubject = subject || `Application for ${jobTitle} - Akash Kumar Mallick`;

    const ccClean = cc && cc.trim() ? cc.trim() : undefined;
    const bccClean = bcc && bcc.trim() ? bcc.trim() : undefined;

    // Send the email
    const info = await transporter.sendMail({
      from: `"Akash Kumar Mallick" <${config.email}>`,
      to: contactEmail,
      cc: ccClean,
      bcc: bccClean,
      subject: finalSubject,
      text: emailBody,
      attachments
    });

    // Record email sent tracking in MongoDB
    try {
      const { getDb } = await import('@/app/lib/db');
      const db = await getDb();
      if (db) {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const sentTimeStr = now.toISOString();

        const historyEntry = {
          jobTitle,
          company,
          subject: finalSubject,
          body: emailBody,
          messageId: info.messageId,
          sentAt: sentTimeStr,
          date: dateStr,
          attachmentCount: attachments.length,
          to: contactEmail,
          cc: ccClean,
          bcc: bccClean,
          channel: "email"
        };

        const emailClean = contactEmail.trim().toLowerCase();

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

        // 1. Update or Insert hr_contacts in shared pool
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

        // 2. Update jobs with sent_emails array and outreach_history in MongoDB
        await db.collection('jobs').updateMany(
          {
            $or: [
              { ReferenceURL: referenceUrl },
              { url: referenceUrl },
              { Title: jobTitle, Company: company }
            ]
          },
          { 
            $addToSet: { 
              sent_emails: emailClean,
              outreach_history: historyEntry
            },
            $set: { lastOutreachDate: dateStr, Status: "Outreach Sent" } 
          }
        );

        // 3. Update frontend_jobs.json
        if (fs.existsSync(jobsFilePath)) {
          try {
            const jobsData = JSON.parse(fs.readFileSync(jobsFilePath, 'utf8'));
            let updated = false;
            for (const j of jobsData) {
              if ((referenceUrl && (j.ReferenceURL === referenceUrl || j.url === referenceUrl)) || (j.Title === jobTitle && j.Company === company)) {
                if (!Array.isArray(j.sent_emails)) j.sent_emails = [];
                if (!Array.isArray(j.outreach_history)) j.outreach_history = [];
                if (!j.sent_emails.includes(emailClean)) {
                  j.sent_emails.push(emailClean);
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
          title: `Email sent to ${contactEmail}`,
          description: `Sent outreach email for "${jobTitle}" at ${company}. Subject: ${finalSubject}`,
          metadata: {
            recipientEmail: contactEmail,
            cc: ccClean,
            bcc: bccClean,
            company,
            jobTitle,
            subject: finalSubject,
            messageId: info.messageId,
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

    return NextResponse.json({ success: true, messageId: info.messageId, attachmentCount: attachments.length });
  } catch (error: unknown) {
    console.error("Email error:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
