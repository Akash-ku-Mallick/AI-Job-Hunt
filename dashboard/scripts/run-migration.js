const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const fs = require('fs');

async function runTestMigration() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017';
  const dbName = process.env.MONGODB_DB_NAME || 'job_hunt_db';

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);

  const usersColl = db.collection('users');
  const jobsColl = db.collection('jobs');
  const hrColl = db.collection('hr_contacts');
  const actColl = db.collection('activity_logs');
  const intColl = db.collection('user_integrations');

  // Check or create primary user from profile_config.json
  let user = await usersColl.findOne({});
  if (!user) {
    const profilePath = path.join(__dirname, '..', 'profile_config.json');
    let profileData = {};
    if (fs.existsSync(profilePath)) {
      profileData = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    }

    const email = (profileData.email || 'akashkumarmallick@outlook.com').toLowerCase().trim();
    const rawPassword = process.env.DEFAULT_MIGRATION_PASSWORD || 'Password@1234';
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const newUser = {
      email,
      password: hashedPassword,
      userType: 'user',
      name: profileData.name || 'Akash Kumar Mallick',
      phone: profileData.phone || '+917978961978',
      location: profileData.location || 'Chandigarh India',
      linkedin: profileData.linkedin || 'https://www.linkedin.com/in/akash-mallick/',
      github: profileData.github || 'https://github.com/Akash-ku-Mallick',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const res = await usersColl.insertOne(newUser);
    user = { ...newUser, _id: res.insertedId };
    console.log(`Created primary user: ${email} (ID: ${res.insertedId})`);
  } else {
    console.log(`Primary user already exists: ${user.email} (ID: ${user._id})`);
  }

  const unassigned = { $or: [{ userId: { $exists: false } }, { userId: null }] };
  const jobsUpdated = await jobsColl.updateMany(unassigned, { $set: { userId: user._id } });
  const hrUpdated = await hrColl.updateMany(unassigned, { $set: { userId: user._id } });
  const actUpdated = await actColl.updateMany(unassigned, { $set: { userId: user._id } });
  const intUpdated = await intColl.updateMany(unassigned, { $set: { userId: user._id } });

  console.log(`Migration results:
    - Jobs stamped with userId: ${jobsUpdated.modifiedCount}
    - HR contacts stamped with userId: ${hrUpdated.modifiedCount}
    - Activities stamped with userId: ${actUpdated.modifiedCount}
    - Integrations stamped with userId: ${intUpdated.modifiedCount}
  `);

  await client.close();
}

runTestMigration().catch(console.error);
