import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';

interface PhoneOutreachRequestBody {
  jobTitle?: string;
  company?: string;
  contactPhone: string;
  messageText: string;
  referenceUrl?: string;
  channel?: 'whatsapp' | 'sms' | 'call';
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const body = await request.json();
    const {
      jobTitle = "Role",
      company = "Company",
      contactPhone,
      messageText,
      referenceUrl = "",
      channel = "whatsapp"
    } = body as PhoneOutreachRequestBody;

    if (!contactPhone || !contactPhone.trim()) {
      return NextResponse.json({ error: "Contact phone number is required." }, { status: 400 });
    }

    const cleanPhone = contactPhone.trim().replace(/[^\d+]/g, '');
    const phoneDigits = cleanPhone.replace(/\D/g, '');

    // Format WhatsApp direct link URL
    const encodedMessage = encodeURIComponent(messageText || "");
    const waUrl = `https://wa.me/${phoneDigits}?text=${encodedMessage}`;
    const telUrl = `tel:${cleanPhone}`;

    // Update MongoDB & frontend_jobs.json to log phone outreach activity
    const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');

    try {
      const { getDb } = await import('@/app/lib/db');
      const db = await getDb();
      if (db) {
        await db.collection('jobs').updateOne(
          {
            $or: [
              { ReferenceURL: referenceUrl },
              { url: referenceUrl },
              { Title: jobTitle, Company: company }
            ]
          },
          {
            $set: {
              Status: "Outreach Sent (WhatsApp)",
              updated_at: new Date()
            },
            $addToSet: {
              sent_phone_outreaches: {
                phone: cleanPhone,
                channel,
                messageText,
                sent_at: new Date()
              },
              outreach_history: {
                jobTitle,
                company,
                to: cleanPhone,
                body: messageText,
                channel,
                sentAt: new Date().toISOString()
              }
            }
          }
        );
      }
    } catch (e: any) {
      console.error("MongoDB phone outreach log error:", e);
    }

    // Also update frontend_jobs.json if exists
    if (fs.existsSync(jobsFilePath)) {
      try {
        const content = fs.readFileSync(jobsFilePath, 'utf-8');
        const jobs = JSON.parse(content);
        let updated = false;
        for (const j of jobs) {
          const jRef = j.ReferenceURL || j.url || "";
          if (jRef === referenceUrl || (j.Title === jobTitle && j.Company === company)) {
            j.Status = "Outreach Sent (WhatsApp)";
            if (!j.sent_phone_outreaches) j.sent_phone_outreaches = [];
            if (!j.outreach_history) j.outreach_history = [];
            j.sent_phone_outreaches.push({
              phone: cleanPhone,
              channel,
              messageText,
              sent_at: new Date().toISOString()
            });
            j.outreach_history.push({
              jobTitle,
              company,
              to: cleanPhone,
              body: messageText,
              channel,
              sentAt: new Date().toISOString()
            });
            updated = true;
            break;
          }
        }
        if (updated) {
          fs.writeFileSync(jobsFilePath, JSON.stringify(jobs, null, 2), 'utf-8');
        }
      } catch (e) {
        console.error("frontend_jobs.json phone log error:", e);
      }
    }

    return NextResponse.json({
      success: true,
      waUrl,
      telUrl,
      phone: cleanPhone,
      messageText
    });
  } catch (error: any) {
    console.error("Error in phone outreach API:", error);
    return NextResponse.json({ error: error.message || "An error occurred." }, { status: 500 });
  }
}
