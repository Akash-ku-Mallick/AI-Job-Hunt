import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { isUnchangedSecret } from '@/app/lib/secrets';

async function getStoredBotToken(userId: string): Promise<string | null> {
  const db = await getDb();
  if (db) {
    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) }, { projection: { emailConfig: 1 } });
    const t = user?.emailConfig?.telegram?.botToken;
    if (typeof t === 'string' && t) return t;
  }
  try {
    const file = path.join(process.cwd(), '..', 'email_config.json');
    if (fs.existsSync(file)) {
      const t = JSON.parse(fs.readFileSync(file, 'utf8'))?.telegram?.botToken;
      if (typeof t === 'string' && t) return t;
    }
  } catch {}
  return null;
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    let token = searchParams.get('token');

    // The UI only ever sees a masked bot token; resolve it to the stored one server-side.
    if (isUnchangedSecret(token)) {
      token = await getStoredBotToken(authCheck.user!.userId);
    }

    if (!token) {
      return NextResponse.json({ error: "Bot token is required" }, { status: 400 });
    }

    const response = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
      next: { revalidate: 0 } // Disable caching
    });

    const data = await response.json();

    if (!response.ok || !data.ok) {
      throw new Error(data.description || "Failed to fetch updates from Telegram");
    }

    const uniqueChatsMap = new Map<number, any>();

    if (Array.isArray(data.result)) {
      for (const update of data.result) {
        const msg = update.message || update.edited_message || update.callback_query?.message;
        if (msg && msg.chat) {
          const chat = msg.chat;
          // Only private chats or groups we can identify users in
          const id = chat.id;
          const firstName = chat.first_name || msg.from?.first_name || "Unknown User";
          const username = chat.username || msg.from?.username || "";
          const nameLabel = username ? `${firstName} (@${username})` : firstName;
          
          uniqueChatsMap.set(id, {
            id,
            name: nameLabel,
            username,
            firstName
          });
        }
      }
    }

    const chats = Array.from(uniqueChatsMap.values());
    console.log(`Discovered ${chats.length} unique Telegram chats.`);
    return NextResponse.json({ chats });
  } catch (error: any) {
    console.error("Error fetching telegram chats:", error);
    return NextResponse.json({ error: error.message || "Failed to contact Telegram API" }, { status: 500 });
  }
}
