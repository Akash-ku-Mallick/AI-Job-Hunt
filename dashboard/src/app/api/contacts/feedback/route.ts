import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser, requireAuth } from '@/app/lib/auth';

const BOUNCE_THRESHOLD_FOR_REVIEW = 2;

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const authUser = await getAuthUser(request);
    const { contactId, email, status, comment } = await request.json();

    if (!contactId || !email || !status) {
      return NextResponse.json(
        { error: "contactId, email, and status are required" },
        { status: 400 }
      );
    }

    if (!['VALID', 'BOUNCED', 'WRONG_PERSON'].includes(status)) {
      return NextResponse.json(
        { error: "status must be one of: 'VALID', 'BOUNCED', 'WRONG_PERSON'" },
        { status: 400 }
      );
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

    const emailClean = email.trim().toLowerCase();
    const now = new Date();

    // 1. Record per-user feedback in hr_user_interactions
    if (authUser) {
      const userObjId = new ObjectId(authUser.userId);
      await db.collection('hr_user_interactions').updateOne(
        { userId: userObjId, contactId: contactObjId },
        {
          $set: {
            [`myEmailFeedback.${emailClean.replace(/\./g, '_')}`]: status,
            updatedAt: now
          },
          $setOnInsert: {
            createdAt: now,
            emailSent: false
          }
        },
        { upsert: true }
      );
    }

    // 2. Prepare feedback history entry
    const feedbackEntry = {
      userId: authUser ? new ObjectId(authUser.userId) : null,
      userEmail: authUser?.email || 'Anonymous',
      email: emailClean,
      status,
      comment: comment || '',
      createdAt: now
    };

    // 3. Update multi-email array and aggregate metrics on hr_contacts
    let emails = Array.isArray(contact.emails) ? [...contact.emails] : [];
    
    // If contact has no emails array yet, build it
    if (emails.length === 0) {
      if (contact.proEmail) {
        emails.push({
          email: contact.proEmail,
          type: 'work',
          source: contact.emailSource || 'SYSTEM_PREDICTED',
          validationStatus: contact.validationStatus || 'deliverable',
          emailConfidence: contact.emailConfidence ?? 75,
          validVotes: 0,
          bounceReports: 0,
          isPrimary: true
        });
      }
      if (contact.linkedinEmail && contact.linkedinEmail !== contact.proEmail) {
        emails.push({
          email: contact.linkedinEmail,
          type: 'linkedin',
          source: 'SYSTEM_PREDICTED',
          validationStatus: 'deliverable',
          emailConfidence: 70,
          validVotes: 0,
          bounceReports: 0
        });
      }
    }

    let targetEmailItem = emails.find((e: any) => e.email.toLowerCase() === emailClean);
    if (!targetEmailItem) {
      targetEmailItem = {
        email: emailClean,
        type: 'other',
        source: 'USER_PROVIDED',
        validationStatus: 'pending_validation',
        emailConfidence: 65,
        validVotes: 0,
        bounceReports: 0
      };
      emails.push(targetEmailItem);
    }

    let statusMessage = "";
    if (status === 'VALID') {
      targetEmailItem.validVotes = (targetEmailItem.validVotes || 0) + 1;
      targetEmailItem.emailConfidence = Math.min(99, (targetEmailItem.emailConfidence || 75) + 10);
      if (targetEmailItem.validationStatus === 'pending_validation' || targetEmailItem.validationStatus === 'user_reported_invalid') {
        targetEmailItem.validationStatus = 'deliverable';
      }
      statusMessage = `Thank you! Marked '${emailClean}' as verified valid.`;
    } else if (status === 'BOUNCED') {
      targetEmailItem.bounceReports = (targetEmailItem.bounceReports || 0) + 1;
      
      // Threshold check: 2 or more bounce reports move it to pending admin review
      if (targetEmailItem.bounceReports >= BOUNCE_THRESHOLD_FOR_REVIEW) {
        targetEmailItem.validationStatus = 'pending_admin_review';
        targetEmailItem.emailConfidence = Math.max(15, (targetEmailItem.emailConfidence || 75) - 40);
        statusMessage = `Bounce reported. Email reached report threshold (${targetEmailItem.bounceReports}) and is placed in Pending Admin Review.`;
      } else {
        targetEmailItem.emailConfidence = Math.max(35, (targetEmailItem.emailConfidence || 75) - 20);
        statusMessage = `Bounce reported for '${emailClean}'. Noted 1 report (threshold for admin review is ${BOUNCE_THRESHOLD_FOR_REVIEW}).`;
      }
    } else if (status === 'WRONG_PERSON') {
      targetEmailItem.bounceReports = (targetEmailItem.bounceReports || 0) + 1;
      targetEmailItem.emailConfidence = Math.max(30, (targetEmailItem.emailConfidence || 75) - 20);
      statusMessage = `Feedback recorded: Recipient is not the right HR/hiring contact.`;
    }

    // Update global contact feedbackMetrics
    const feedbackMetrics = contact.feedbackMetrics || { validVotes: 0, invalidVotes: 0, bounceCount: 0 };
    if (status === 'VALID') {
      feedbackMetrics.validVotes = (feedbackMetrics.validVotes || 0) + 1;
    } else {
      feedbackMetrics.invalidVotes = (feedbackMetrics.invalidVotes || 0) + 1;
      feedbackMetrics.bounceCount = (feedbackMetrics.bounceCount || 0) + 1;
    }
    feedbackMetrics.lastFeedbackAt = now;

    // Update primary email fields if target is primary
    const updatePayload: any = {
      emails,
      feedbackMetrics,
      updated_at: now
    };

    if (contact.proEmail?.toLowerCase() === emailClean) {
      updatePayload.validationStatus = targetEmailItem.validationStatus;
      updatePayload.emailConfidence = targetEmailItem.emailConfidence;
    }

    await db.collection('hr_contacts').updateOne(
      { _id: contactObjId },
      {
        $set: updatePayload,
        $push: {
          feedbackHistory: feedbackEntry
        } as any,
        ...(authUser ? { $addToSet: { contributors: new ObjectId(authUser.userId) } } : {})
      }
    );

    // 4. Log activity
    await db.collection('activity_logs').insertOne({
      type: "EMAIL_FEEDBACK",
      title: `Email Feedback: ${status} for ${contact.firstName} ${contact.lastName}`,
      description: `User reported '${emailClean}' as ${status}. Confidence now ${targetEmailItem.emailConfidence}%.`,
      metadata: {
        contactId,
        email: emailClean,
        status,
        company: contact.company_name,
        newConfidence: targetEmailItem.emailConfidence,
        validationStatus: targetEmailItem.validationStatus
      },
      userId: authUser ? new ObjectId(authUser.userId) : undefined,
      color: status === 'VALID' ? "emerald" : "amber",
      timestamp: now,
      date_str: now.toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: statusMessage,
      emailItem: targetEmailItem,
      feedbackMetrics
    });
  } catch (error: any) {
    console.error("Error submitting email feedback:", error);
    return NextResponse.json({ error: error.message || "Failed to submit feedback" }, { status: 500 });
  }
}
