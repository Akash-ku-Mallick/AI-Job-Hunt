import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { DEFAULT_SYSTEM_PROMPT } from '@/app/lib/defaultPrompt';
import fs from 'fs';
import path from 'path';

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { context, prompt, channel = 'email', mode = 'note', maxChars } = await request.json();

    if (!context || !prompt) {
      return NextResponse.json({ error: 'Both context (original message) and prompt (user instruction) are required.' }, { status: 400 });
    }

    let ollamaUrl = process.env.OLLAMA_URL;
    if (!ollamaUrl) {
      let host = process.env.OLLAMA_HOST || 'http://localhost:11434';
      if (!host.startsWith('http://') && !host.startsWith('https://')) {
        host = `http://${host}`;
      }
      ollamaUrl = host.endsWith('/api/chat') ? host : `${host.replace(/\/+$/, '')}/api/chat`;
    }
    const ollamaModel = process.env.OLLAMA_MODEL || 'llama3.2';

    // Load profile config to build dynamic footer if needed
    const profilePath = path.join(process.cwd(), '..', 'profile_config.json');
    let userFooter = "Sincerely,\nAkash Kumar Mallick";
    try {
      if (fs.existsSync(profilePath)) {
        const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
        const footerParts = [];
        if (profile.name) {
          footerParts.push(`Sincerely,\n${profile.name}`);
        } else {
          footerParts.push("Sincerely,\nAkash Kumar Mallick");
        }

        const contactInfo = [];
        if (profile.email) contactInfo.push(profile.email);
        if (profile.phone) contactInfo.push(profile.phone);
        if (contactInfo.length > 0) {
          footerParts.push(contactInfo.join(" | "));
        }

        if (profile.linkedin) {
          footerParts.push(`LinkedIn: ${profile.linkedin}`);
        }
        if (profile.github) {
          footerParts.push(`GitHub: ${profile.github}`);
        }
        userFooter = footerParts.join("\n");
      }
    } catch (e) {
      console.warn("Failed to load profile config for dynamic footer:", e);
    }

    // Build channel-specific system prompts & strict character/format constraints
    let systemPrompt = "";

    if (channel === "linkedin") {
      const isConnectionNote = mode === "note" || (maxChars && maxChars <= 300);
      if (isConnectionNote) {
        systemPrompt = `You are an expert AI career assistant helping a JOB APPLICANT (candidate) refine their LinkedIn networking outreach.

ROLE PERSPECTIVE:
- SENDER: The candidate (job applicant) applying for or inquiring about a position at the target company.
- RECIPIENT: An employee, team member, or recruiter at the target company.
- MANDATORY: Write STRICTLY from the candidate's perspective reaching out to the company contact. NEVER write as if the user is a recruiter hiring the recipient. Never say "great fit for our team".

CRITICAL CONSTRAINTS:
1. The output MUST be strictly UNDER 300 CHARACTERS total (including all spaces, text, and name).
2. Do NOT include subject lines, formal email headers, or long signatures.
3. Keep the candidate's direct tone, enthusiasm for the target company role, and call to connect.
4. Output ONLY the raw pitch text. Do NOT wrap output in markdown code blocks or quotes.`;
      } else {
        systemPrompt = `You are an expert AI career assistant helping a JOB APPLICANT (candidate) refine their LinkedIn InMail / Direct Message.

ROLE PERSPECTIVE:
- SENDER: The candidate (job applicant) applying for or inquiring about a position at the target company.
- RECIPIENT: An employee, hiring manager, or recruiter at the target company.
- MANDATORY: Write STRICTLY from the candidate's perspective. NEVER write as if the user is a recruiter hiring the recipient.

CONSTRAINTS:
1. Keep the message professional, relevant to the target role, and under 1200 characters.
2. Do NOT include email headers or subject lines.
3. Output ONLY the raw pitch text. Do NOT wrap output in markdown code blocks or quotes.`;
      }
    } else if (channel === "whatsapp") {
      systemPrompt = `You are an expert AI career assistant helping a JOB APPLICANT (candidate) refine their WhatsApp pitch.

ROLE PERSPECTIVE:
- SENDER: The candidate (job applicant) reaching out regarding a job opening.
- RECIPIENT: An employee, hiring contact, or recruiter at the target company.
- MANDATORY: Write STRICTLY from the candidate's perspective. NEVER write as if the user is a recruiter hiring the recipient.

CONSTRAINTS:
1. Keep the pitch concise, punchy, conversational, and direct.
2. Use markdown bold (*text*) where appropriate for WhatsApp formatting.
3. Do NOT include subject lines or formal email sign-offs.
4. Output ONLY the raw message text. Do NOT wrap in markdown code blocks or quotes.`;
    } else {
      // Default: Email Channel
      systemPrompt = DEFAULT_SYSTEM_PROMPT;
      try {
        const db = await getDb();
        if (db) {
          const configDoc = await db.collection('system_configs').findOne({ key: 'email_refine_prompt' });
          if (configDoc && configDoc.value) {
            systemPrompt = configDoc.value;
          }
        }
      } catch (err) {
        console.warn("Failed to load email refine system prompt from MongoDB, using fallback.", err);
      }

      systemPrompt = `ROLE PERSPECTIVE: The sender is a JOB APPLICANT applying for a position at the target company. Never write from a recruiter perspective.\n\n` + systemPrompt;

      // Inject dynamic user signature into prompt rules for email
      systemPrompt = systemPrompt
        .replace(/{user_signature}/g, userFooter)
        .replace(/Sincerely,\s*Akash Kumar Mallick/g, userFooter);
    }

    const userMessage = `Candidate's Original Draft:\n${context}\n\nCandidate's Refinement Instruction:\n${prompt}`;

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        // Step 1: Send status - connecting
        controller.enqueue(encoder.encode(JSON.stringify({ status: 'connecting', message: `Connecting to local Ollama (${ollamaModel})...` }) + '\n'));

        try {
          const response = await fetch(ollamaUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: ollamaModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userMessage }
              ],
              stream: true,
              options: {
                temperature: 0.3
              }
            })
          });

          if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Ollama returned status ${response.status}: ${errorText}`);
          }

          if (!response.body) {
            throw new Error('No response body received from Ollama');
          }

          // Step 2: Send status - generating
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                status: 'generating',
                message: `Ollama is refining the ${channel} pitch...`,
              }) + '\n'
            )
          );

          const reader = response.body.getReader();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += new TextDecoder().decode(value);
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const parsed = JSON.parse(line);
                const chunkText = parsed.message?.content || '';
                if (chunkText) {
                  controller.enqueue(encoder.encode(JSON.stringify({ status: 'chunk', text: chunkText }) + '\n'));
                }
              } catch (err) {
                console.error('Failed to parse Ollama stream chunk:', line, err);
              }
            }
          }

          // Handle remaining buffer
          if (buffer.trim()) {
            try {
              const parsed = JSON.parse(buffer);
              const chunkText = parsed.message?.content || '';
              if (chunkText) {
                controller.enqueue(encoder.encode(JSON.stringify({ status: 'chunk', text: chunkText }) + '\n'));
              }
            } catch (err) {
              console.error('Failed to parse trailing Ollama stream chunk:', buffer, err);
            }
          }

          // Step 3: Send status - done
          controller.enqueue(encoder.encode(JSON.stringify({ status: 'done', message: 'Refinement complete!' }) + '\n'));
          controller.close();
        } catch (error: any) {
          console.error('Error in Ollama call:', error);
          controller.enqueue(encoder.encode(JSON.stringify({ status: 'error', message: error.message || 'Failed to connect/process with Ollama.' }) + '\n'));
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive'
      }
    });

  } catch (error: any) {
    console.error('Error in jd-automation prompt API:', error);
    return NextResponse.json({ error: error.message || 'An error occurred.' }, { status: 500 });
  }
}
