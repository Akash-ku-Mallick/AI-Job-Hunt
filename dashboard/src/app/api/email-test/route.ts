import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'email_config.json');

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({ error: "Email configuration not found" }, { status: 400 });
    }

    const config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));

    if (!config.email || !config.password) {
      return NextResponse.json({ error: "Email or password not configured" }, { status: 400 });
    }

    const transporter = nodemailer.createTransport({
      host: config.host,
      port: parseInt(config.port, 10),
      secure: config.port === '465', // true for 465, false for other ports
      auth: {
        user: config.email,
        pass: config.password,
      },
    });

    const info = await transporter.sendMail({
      from: `"AI Job Hunt Agent" <${config.email}>`,
      to: config.email, // send to self
      subject: "Test Email from AI Job Hunt Agent",
      text: "Success! Your AI Job Hunt Agent is successfully connected to your email account and ready to send automated job applications.",
    });

    // Also update a flag in config to say test passed
    const updatedConfig = { ...config, testPassed: true };
    fs.writeFileSync(configFilePath, JSON.stringify(updatedConfig, null, 2), 'utf8');

    return NextResponse.json({ success: true, messageId: info.messageId });
  } catch (error: any) {
    console.error("Test email error:", error);
    
    // Update config to say test failed
    if (fs.existsSync(configFilePath)) {
      const config = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
      const updatedConfig = { ...config, testPassed: false };
      fs.writeFileSync(configFilePath, JSON.stringify(updatedConfig, null, 2), 'utf8');
    }

    return NextResponse.json({ error: error.message || "Failed to send test email" }, { status: 500 });
  }
}
