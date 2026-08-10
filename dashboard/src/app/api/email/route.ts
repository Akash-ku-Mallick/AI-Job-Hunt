import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';

interface EmailRequestBody {
  jobTitle?: string;
  company?: string;
  contactEmail: string;
  emailBody: string;
  subject?: string;
  folderName?: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { jobTitle = "Software / Engineering Role", company = "Company", contactEmail, emailBody, subject, folderName = "" } = body as EmailRequestBody;

    const configFilePath = path.join(process.cwd(), '..', 'email_config.json');
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({ error: "Email configuration not found. Please configure it in the dashboard settings." }, { status: 400 });
    }

    const config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));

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

    // Send the email
    const info = await transporter.sendMail({
      from: `"Akash Kumar Mallick" <${config.email}>`,
      to: contactEmail,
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
          messageId: info.messageId,
          sentAt: sentTimeStr,
          date: dateStr,
          attachmentCount: attachments.length
        };

        const emailClean = contactEmail.trim().toLowerCase();

        interface HRContactDocument {
          emailSent?: string;
          lastEmailSentDate?: string;
          lastEmailSentTimestamp?: string;
          sentEmailsHistory?: any[];
        }

        // 1. Update hr_contacts
        await db.collection<HRContactDocument>('hr_contacts').updateMany(
          {
            $or: [
              { proEmail: { $regex: `^${emailClean}$`, $options: 'i' } },
              { linkedinEmail: { $regex: `^${emailClean}$`, $options: 'i' } }
            ]
          },
          {
            $set: {
              emailSent: "Yes",
              lastEmailSentDate: dateStr,
              lastEmailSentTimestamp: sentTimeStr
            },
            $push: {
              sentEmailsHistory: historyEntry
            }
          }
        );

        // 2. Update jobs if company matches
        if (company && company !== 'Company') {
          const normCompany = company.replace(/[\(\)\,\.\-\_]/g, ' ').replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
          await db.collection('jobs').updateMany(
            { normalized_company: normCompany },
            { $set: { lastOutreachDate: dateStr, status: "Outreach Sent" } }
          );
        }

        // 3. Log into activity_logs
        await db.collection('activity_logs').insertOne({
          type: "EMAIL_SENT",
          title: `Email sent to ${contactEmail}`,
          description: `Sent outreach email for "${jobTitle}" at ${company}. Subject: ${finalSubject}`,
          metadata: {
            recipientEmail: contactEmail,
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
