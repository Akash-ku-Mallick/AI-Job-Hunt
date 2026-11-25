import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser, requireAuth } from '@/app/lib/auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const authUser = await getAuthUser(request);
    const { contactId, email, type = 'work' } = await request.json();

    if (!contactId || !email) {
      return NextResponse.json({ error: "contactId and email are required" }, { status: 400 });
    }

    const emailClean = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(emailClean)) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    const contactObjId = new ObjectId(contactId);
    const contact = await db.collection('hr_contacts').findOne({ _id: contactObjId });

    if (!contact) {
      return NextResponse.json({ error: "HR contact not found" }, { status: 404 });
    }

    let emails = Array.isArray(contact.emails) ? [...contact.emails] : [];
    
    // Check if email already exists on this contact
    const exists = emails.some((e: any) => e.email.toLowerCase() === emailClean);
    if (exists) {
      return NextResponse.json(
        { error: `Email '${emailClean}' is already associated with this contact.` },
        { status: 400 }
      );
    }

    const now = new Date();
    const newEmailItem = {
      email: emailClean,
      type: type || 'work',
      source: 'USER_PROVIDED',
      validationStatus: 'pending_validation',
      emailConfidence: 65,
      isCatchAll: false,
      isPrimary: emails.length === 0,
      validVotes: 0,
      bounceReports: 0,
      addedBy: authUser ? {
        userId: new ObjectId(authUser.userId),
        userEmail: authUser.email
      } : undefined,
      createdAt: now
    };

    emails.push(newEmailItem);

    // If contact had no proEmail, set this as proEmail
    const updateFields: any = {
      emails,
      updated_at: now
    };
    if (!contact.proEmail) {
      updateFields.proEmail = emailClean;
    }

    await db.collection('hr_contacts').updateOne(
      { _id: contactObjId },
      {
        $set: updateFields,
        ...(authUser ? { $addToSet: { contributors: new ObjectId(authUser.userId) } } : {})
      }
    );

    // Log activity
    await db.collection('activity_logs').insertOne({
      type: "EMAIL_ADDED",
      title: `Email Added for ${contact.firstName} ${contact.lastName}`,
      description: `User added '${emailClean}' (${type}) to recruiter profile. Status: Pending Validation.`,
      metadata: {
        contactId,
        company: contact.company_name,
        email: emailClean,
        type,
        validationStatus: "pending_validation"
      },
      userId: authUser ? new ObjectId(authUser.userId) : undefined,
      color: "indigo",
      timestamp: now,
      date_str: now.toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: `Email '${emailClean}' added successfully! It is pending validation.`,
      emailItem: newEmailItem
    });
  } catch (error: any) {
    console.error("Error adding email to contact:", error);
    return NextResponse.json({ error: error.message || "Failed to add email" }, { status: 500 });
  }
}
