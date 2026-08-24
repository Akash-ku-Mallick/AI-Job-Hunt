import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json({ error: "Bot token is required" }, { status: 400 });
    }

    console.log("Fetching Telegram updates for bot token:", token.substring(0, 10) + "...");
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
