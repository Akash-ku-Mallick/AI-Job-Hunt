import { ObjectId } from 'mongodb';
import fs from 'fs';
import path from 'path';
import { getDb } from './db';
import { hashPassword } from './auth';
import { IUser } from './models';

export async function runMigration() {
  const db = await getDb();
  if (!db) {
    console.warn("Migration: MongoDB connection unavailable, skipping migration.");
    return { success: false, reason: "Database unavailable" };
  }

  try {
    const usersColl = db.collection<IUser>('users');
    const refreshTokensColl = db.collection('refresh_tokens');
    const jobsColl = db.collection('jobs');
    const hrContactsColl = db.collection('hr_contacts');
    const activitiesColl = db.collection('activity_logs');
    const integrationsColl = db.collection('user_integrations');
    const receivedEmailsColl = db.collection('received_emails');
    const blacklistColl = db.collection('blacklisted_companies');

    // 1. Ensure indexes
    await usersColl.createIndex({ email: 1 }, { unique: true });
    await refreshTokensColl.createIndex({ token: 1 });
    await refreshTokensColl.createIndex({ userId: 1 });
    await refreshTokensColl.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    
    await jobsColl.createIndex({ userId: 1, ReferenceURL: 1 });
    await jobsColl.createIndex({ userId: 1, updated_at: -1 });

    await hrContactsColl.createIndex({ userId: 1, proEmail: 1 });
    await hrContactsColl.createIndex({ userId: 1, linkedinUrl: 1 });
    await hrContactsColl.createIndex({ userId: 1, updated_at: -1 });

    await activitiesColl.createIndex({ userId: 1, timestamp: -1 });

    // Automation worker collections (see docs/automation.md). The Python worker creates these too;
    // failures (e.g. existing duplicate data) must not block the rest of the migration.
    const automationIndexes: [string, Record<string, 1 | -1>, { unique?: boolean }][] = [
      ['automation_queue', { userId: 1, jobRef: 1 }, { unique: true }],
      ['automation_queue', { userId: 1, status: 1, createdAt: -1 }, {}],
      ['automation_commands', { userId: 1, consumedAt: 1 }, {}],
    ];
    for (const [coll, keys, opts] of automationIndexes) {
      try {
        await db.collection(coll).createIndex(keys, opts);
      } catch (idxErr) {
        console.warn(`Note on ${coll} index:`, idxErr);
      }
    }

    // Sparse/safe index on user_integrations for multi-tenant portal mapping
    try {
      await integrationsColl.createIndex({ userId: 1, portal_id: 1 }, { unique: true });
    } catch (idxErr) {
      console.warn("Note on integrations index:", idxErr);
    }

    // 2. Check for existing primary user
    let defaultUser = await usersColl.findOne({});
    let userCreated = false;

    if (!defaultUser) {
      // Read legacy profile_config.json if available
      const rootDir = path.join(process.cwd(), '..');
      const profilePath = path.join(rootDir, 'profile_config.json');
      let profileData: any = {};
      if (fs.existsSync(profilePath)) {
        try {
          profileData = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
        } catch (e) {}
      }

      // Read legacy email_config.json if available
      const emailConfigPath = path.join(rootDir, 'email_config.json');
      let emailConfigData: any = undefined;
      if (fs.existsSync(emailConfigPath)) {
        try {
          emailConfigData = JSON.parse(fs.readFileSync(emailConfigPath, 'utf8'));
        } catch (e) {}
      }

      const email = (profileData.email || 'akashkumarmallick@outlook.com').toLowerCase().trim();
      const rawPassword = process.env.DEFAULT_MIGRATION_PASSWORD || 'Password@1234';
      const hashedPassword = await hashPassword(rawPassword);

      const newUser: IUser = {
        email,
        password: hashedPassword,
        userType: 'user', // explicitly 'user'
        name: profileData.name || 'Akash Kumar Mallick',
        phone: profileData.phone || '+917978961978',
        location: profileData.location || 'Chandigarh India',
        linkedin: profileData.linkedin || 'https://www.linkedin.com/in/akash-mallick/',
        github: profileData.github || 'https://github.com/Akash-ku-Mallick',
        emailConfig: emailConfigData,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const result = await usersColl.insertOne(newUser as any);
      defaultUser = { ...newUser, _id: result.insertedId };
      userCreated = true;
      console.log(`Migration: Seeded default user '${email}' (userType: user) with ID ${result.insertedId}`);
    }

    const defaultUserId = new ObjectId(defaultUser._id);
    const unassignedFilter = {
      $or: [
        { userId: { $exists: false } },
        { userId: null }
      ]
    };

    // 3. Stamp all legacy unassigned documents
    const jobsRes = await jobsColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });
    const hrRes = await hrContactsColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });
    const actRes = await activitiesColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });
    const intRes = await integrationsColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });
    const recRes = await receivedEmailsColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });
    const blRes = await blacklistColl.updateMany(unassignedFilter, { $set: { userId: defaultUserId } });

    console.log(`Migration Summary:
      - Default User: ${defaultUser.email} (Created: ${userCreated})
      - Jobs Assigned: ${jobsRes.modifiedCount}
      - HR Contacts Assigned: ${hrRes.modifiedCount}
      - Activity Logs Assigned: ${actRes.modifiedCount}
      - Integrations Assigned: ${intRes.modifiedCount}
      - Received Emails Assigned: ${recRes.modifiedCount}
      - Blacklisted Companies Assigned: ${blRes.modifiedCount}
    `);

    return {
      success: true,
      defaultUser: {
        id: defaultUser._id.toString(),
        email: defaultUser.email,
        userType: defaultUser.userType
      },
      stats: {
        jobsAssigned: jobsRes.modifiedCount,
        hrContactsAssigned: hrRes.modifiedCount,
        activitiesAssigned: actRes.modifiedCount,
        integrationsAssigned: intRes.modifiedCount
      }
    };
  } catch (err) {
    console.error("Migration Error:", err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}
