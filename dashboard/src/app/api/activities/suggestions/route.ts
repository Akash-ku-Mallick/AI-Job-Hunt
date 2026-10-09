import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q');

    if (!q || q.trim().length < 2) {
      return NextResponse.json({ suggestions: [] });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ suggestions: [] });
    }

    const term = q.trim();
    const regex = { $regex: term, $options: 'i' };

    const query: any = {
      $or: [
        { title: regex },
        { description: regex },
        { 'metadata.company': regex },
        { 'metadata.recipientEmail': regex },
        { 'metadata.jobTitle': regex },
        { 'metadata.subject': regex },
        { tags: regex }
      ]
    };
    if (authCheck.user?.userId) {
      query.userId = new ObjectId(authCheck.user.userId);
    }

    const activities = await db.collection('activity_logs')
      .find(query)
      .limit(100)
      .toArray();

    const suggestions: { text: string; type: string; label: string }[] = [];
    const seen = new Set<string>();

    const addSuggestion = (text: string, type: string, label: string) => {
      const key = `${type}:${text.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        suggestions.push({ text, type, label });
      }
    };

    for (const act of activities) {
      const meta = act.metadata || {};

      // Match company name
      if (meta.company && meta.company.toLowerCase().includes(term.toLowerCase())) {
        addSuggestion(meta.company, 'company', `Company: ${meta.company}`);
      }

      // Match job title
      if (meta.jobTitle && meta.jobTitle.toLowerCase().includes(term.toLowerCase())) {
        addSuggestion(meta.jobTitle, 'jobTitle', `Job: ${meta.jobTitle}`);
      }

      // Match HR recipient email
      if (meta.recipientEmail && meta.recipientEmail.toLowerCase().includes(term.toLowerCase())) {
        addSuggestion(meta.recipientEmail, 'recipientEmail', `Email: ${meta.recipientEmail}`);
      }

      // Match tags
      if (Array.isArray(act.tags)) {
        for (const tag of act.tags) {
          if (tag.toLowerCase().includes(term.toLowerCase())) {
            addSuggestion(tag, 'tag', `Tag: ${tag.toUpperCase()}`);
          }
        }
      }

      // Match activity title
      if (act.title && act.title.toLowerCase().includes(term.toLowerCase())) {
        addSuggestion(act.title, 'title', act.title);
      }
    }

    // Limit suggestions to top 10 results
    return NextResponse.json({ suggestions: suggestions.slice(0, 10) });
  } catch (error: any) {
    console.error("Error in activity suggestions API:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch suggestions" }, { status: 500 });
  }
}
