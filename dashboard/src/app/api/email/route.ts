import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import path from 'path';
import fs from 'fs';

interface EmailRequestBody {
  jobTitle: string;
  company: string;
  contactEmail: string;
  emailBody: string;
  folderName: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { jobTitle, company, contactEmail, emailBody, folderName } = body as EmailRequestBody;

    const configFilePath = path.join(process.cwd(), '..', 'email_config.json');
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({ error: "Email configuration not found. Please configure it in the dashboard." }, { status: 400 });
    }

    const config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));

    if (!config.email || !config.password) {
      return NextResponse.json({ error: "Email or password not configured in dashboard settings." }, { status: 400 });
    }

    // Configure Nodemailer using saved config
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: parseInt(config.port, 10),
      secure: config.port === '465', // true for 465, false for other ports
      auth: {
        user: config.email,
        pass: config.password
      }
    });

    // Check if tailored CV PDF exists
    const pdfPath = path.join(process.cwd(), '..', 'outputs', folderName, 'tailored_cv.pdf');
    const attachments = [];
    if (fs.existsSync(pdfPath)) {
      attachments.push({
        filename: `${company.replace(/\s+/g, '_')}_Akash_Mallick_CV.pdf`,
        path: pdfPath
      });
    }

    // Send the email
    const info = await transporter.sendMail({
      from: `"AI Job Hunt Agent" <${config.email}>`,
      to: contactEmail,
      subject: `Application for ${jobTitle} - Akash Kumar Mallick`,
      text: emailBody,
      attachments
    });

    return NextResponse.json({ success: true, messageId: info.messageId });
  } catch (error: unknown) {
    console.error("Email error:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
