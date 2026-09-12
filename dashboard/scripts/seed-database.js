const path = require('path');
const fs = require('fs');
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');

// Load .env from root or dashboard
const rootEnvPath = path.join(__dirname, '..', '..', '.env');
const dashEnvPath = path.join(__dirname, '..', '.env');

if (fs.existsSync(rootEnvPath)) {
  require('dotenv').config({ path: rootEnvPath });
} else if (fs.existsSync(dashEnvPath)) {
  require('dotenv').config({ path: dashEnvPath });
} else {
  require('dotenv').config();
}

// Category keyword rules for company portals
const CATEGORY_RULES = [
  ["IT Services & Consulting", [
    "tcs", "infosys", "wipro", "hcltech", "tech mahindra", "cognizant", "capgemini",
    "accenture", "ibm", "ltimindtree", "mphasis", "persistent", "hexaware", "zensar",
    "birlasoft", "coforge", "mastek", "cyient", "sonata", "kpit", "tata elxsi", "quest global",
    "cybage", "publicis sapient", "epam", "globant", "thoughtworks", "globallogic", "endava",
    "luxoft", "dxc", "ntt data", "fujitsu", "atos", "unisys", "cgi", "infogain", "virtusa",
    "synechron", "ust", "xoriant", "nagarro", "newgen", "ramco", "subex", "intellect design",
    "josh technology"
  ]],
  ["Tech Giants & Big Tech", [
    "amazon", "microsoft", "google", "meta", "adobe", "oracle", "sap", "salesforce",
    "intel", "qualcomm", "nvidia", "cisco", "dell", "hp inc", "samsung r&d", "broadcom",
    "servicenow", "uber", "zoom"
  ]],
  ["FinTech & Banking", [
    "hdfc bank", "icici bank", "axis bank", "kotak", "state bank of india", "sbi", "indusind",
    "bank of baroda", "idfc first", "bajaj finserv", "aditya birla capital", "tata capital",
    "hdfc life", "icici prudential", "sbi life", "lic of india", "goldman sachs", "morgan stanley",
    "jpmorgan", "barclays", "deutsche bank", "hsbc", "citi", "american express", "standard chartered",
    "ubs", "nomura", "bny", "state street", "fidelity", "northern trust", "bnp paribas",
    "wells fargo", "bank of america", "synchrony", "visa", "mastercard", "paypal", "fiserv",
    "fis global", "adp", "payu", "phonepe", "paytm", "razorpay", "cred", "zerodha", "policybazaar"
  ]],
  ["SaaS, Product & Startups", [
    "zoho", "freshworks", "postman", "chargebee", "darwinbox", "browserstack", "druva",
    "moengage", "clevertap", "icertis", "whatfix", "yellow.ai", "haptik", "thoughtspot",
    "swiggy", "zomato", "flipkart", "myntra", "ola cabs", "ola electric", "byju", "unacademy",
    "udaan", "meesho", "delhivery", "nykaa", "bigbasket", "urban company", "dream11", "makemytrip",
    "cars24", "lenskart", "ather energy", "blinkit", "zepto", "shiprocket", "blackbuck",
    "pharmeasy", "tata 1mg", "cult.fit", "licious", "zetwerk", "innovaccer"
  ]],
  ["Consulting & Business Services", [
    "deloitte", "ey india", "kpmg", "pwc", "mckinsey", "boston consulting", "bain & company",
    "grant thornton", "genpact", "wns", "exl service", "concentrix", "teleperformance",
    "247.ai", "firstsource", "sutherland", "justdial", "info edge", "indiamart"
  ]],
  ["EdTech", [
    "upgrad", "vedantu", "physics wallah", "simplilearn", "great learning"
  ]],
  ["Retail, FMCG & Consumer Goods", [
    "walmart", "target", "reliance retail", "reliance jio", "reliance industries",
    "hindustan unilever", "itc limited", "procter & gamble", "nestle", "colgate", "britannia",
    "dabur", "marico", "pepsico", "coca-cola", "asian paints", "berger paints", "pidilite",
    "ultratech", "titan company", "kalyan jewellers", "trent", "shoppers stop", "aditya birla fashion",
    "avenue supermarts", "spencer", "ikea", "decathlon", "h&m", "inditex", "levi", "puma",
    "adidas", "nike", "raymond", "arvind", "bata", "relaxo"
  ]],
  ["Industrial, Automotive & Energy", [
    "tata motors", "mahindra & mahindra", "maruti suzuki", "hyundai", "hero motocorp",
    "bajaj auto", "tvs motor", "ashok leyland", "eicher motors", "jcb", "siemens", "abb",
    "schneider electric", "honeywell", "general electric", "bosch", "continental ag", "zf group",
    "whirlpool", "lg electronics", "samsung electronics", "sony", "panasonic", "havells",
    "voltas", "blue star", "godrej & boyce", "godrej consumer", "jsw steel", "jindal steel",
    "sail", "vedanta", "hindalco", "ntpc", "power grid", "ongc", "indian oil", "bharat petroleum",
    "hindustan petroleum", "gail", "coal india", "adani group", "tata power", "suzlon", "renew",
    "bharti airtel", "vodafone idea", "tata communications", "tata steel"
  ]],
  ["Pharma, Healthcare & Biotech", [
    "dr. reddy", "sun pharma", "cipla", "lupin", "aurobindo", "biocon", "zydus", "torrent pharma",
    "glenmark", "mankind pharma", "piramal", "abbott", "pfizer", "novartis", "gsk", "sanofi",
    "johnson & johnson", "fortis", "apollo hospitals", "max healthcare", "manipal", "medanta", "netmeds"
  ]],
  ["Aviation, Logistics & Travel", [
    "indigo", "air india", "spicejet", "akasa air", "irctc", "gmr group", "dhl", "blue dart",
    "fedex", "xpressbees"
  ]]
];

function categorizeCompany(companyName) {
  const nameLower = companyName.toLowerCase();
  for (const [category, keywords] of CATEGORY_RULES) {
    for (const kw of keywords) {
      if (nameLower.includes(kw)) {
        return category;
      }
    }
  }
  return "Other / Miscellaneous";
}

function detectAtsType(url, companyName) {
  const urlLower = url.toLowerCase();
  const compLower = companyName.toLowerCase();

  if (urlLower.includes("myworkdayjobs.com") || urlLower.includes("workday")) {
    return { atsType: "WORKDAY", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("greenhouse.io") || urlLower.includes("boards.greenhouse.io")) {
    return { atsType: "GREENHOUSE", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("lever.co") || urlLower.includes("jobs.lever.co")) {
    return { atsType: "LEVER", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("taleo.net") || urlLower.includes("taleo")) {
    return { atsType: "TALEO", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("icims.com")) {
    return { atsType: "ICIMS", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("successfactors") || (urlLower.includes("sap") && urlLower.includes("jobs"))) {
    return { atsType: "SUCCESSFACTORS", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("smartrecruiters.com")) {
    return { atsType: "SMARTRECRUITERS", automationStatus: "SEMI_AUTOMATED" };
  } else if (urlLower.includes("bamboohr.com")) {
    return { atsType: "BAMBOOHR", automationStatus: "SEMI_AUTOMATED" };
  } else if (["tcs", "infosys", "wipro", "hcltech", "cognizant"].includes(compLower)) {
    return { atsType: "ENTERPRISE_PORTAL", automationStatus: "MANUAL_GUIDED" };
  } else {
    return { atsType: "CUSTOM", automationStatus: "MANUAL_GUIDED" };
  }
}

function extractDomain(urlStr) {
  try {
    const parsed = new URL(urlStr);
    return parsed.hostname.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}

async function seedDatabase() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'job_hunt_db';

  if (!uri) {
    console.error('❌ MONGODB_URI is not set in .env!');
    process.exit(1);
  }

  console.log(`\n======================================================`);
  console.log(`🚀 Starting Database Seeding to MongoDB:`);
  console.log(`   Database Name: ${dbName}`);
  console.log(`======================================================\n`);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });

  try {
    await client.connect();
    console.log('✅ Connected successfully to MongoDB Atlas.');

    const db = client.db(dbName);
    const usersColl = db.collection('users');
    const jobsColl = db.collection('jobs');
    const referralsColl = db.collection('referrals');
    const portalsColl = db.collection('portals');
    const hrColl = db.collection('hr_contacts');
    const actColl = db.collection('activity_logs');
    const intColl = db.collection('user_integrations');

    const workspaceRoot = path.join(__dirname, '..', '..');

    // 1. Create or Find Primary User
    const profilePath = path.join(workspaceRoot, 'profile_config.json');
    let profileData = {};
    if (fs.existsSync(profilePath)) {
      profileData = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    }

    const emailPath = path.join(workspaceRoot, 'email_config.json');
    let emailConfig = {};
    if (fs.existsSync(emailPath)) {
      emailConfig = JSON.parse(fs.readFileSync(emailPath, 'utf8'));
    }

    const userEmail = (profileData.email || 'akashkumarmallick@outlook.com').toLowerCase().trim();
    const defaultPassword = process.env.DEFAULT_SEED_PASSWORD || 'Password@1234';
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);

    let user = await usersColl.findOne({ email: userEmail });

    if (!user) {
      const newUser = {
        email: userEmail,
        password: hashedPassword,
        userType: 'user',
        name: profileData.name || 'Akash Kumar Mallick',
        phone: profileData.phone || '+917978961978',
        location: profileData.location || 'Chandigarh India',
        linkedin: profileData.linkedin || 'https://www.linkedin.com/in/akash-mallick/',
        github: profileData.github || 'https://github.com/Akash-ku-Mallick',
        emailConfig: {
          provider: emailConfig.provider || 'Gmail',
          host: emailConfig.host || 'smtp.gmail.com',
          port: emailConfig.port || '587',
          email: emailConfig.email || '',
          password: emailConfig.password || '',
          template: emailConfig.template || {}
        },
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const res = await usersColl.insertOne(newUser);
      user = { ...newUser, _id: res.insertedId };
      console.log(`👤 Created primary user: ${userEmail}`);
    } else {
      console.log(`👤 Primary user already exists: ${user.email} (ID: ${user._id})`);
    }

    const userId = user._id;

    // 2. Seed Jobs from frontend_jobs.json
    const jobsFilePath = path.join(workspaceRoot, 'frontend_jobs.json');
    let seededJobsCount = 0;

    if (fs.existsSync(jobsFilePath)) {
      const rawJobs = JSON.parse(fs.readFileSync(jobsFilePath, 'utf8'));
      if (Array.isArray(rawJobs) && rawJobs.length > 0) {
        const operations = rawJobs.map((job) => {
          const filter = job.JobId ? { JobId: job.JobId, userId } : { Title: job.Title, Company: job.Company, userId };
          return {
            updateOne: {
              filter,
              update: {
                $setOnInsert: {
                  ...job,
                  userId,
                  createdAt: new Date(),
                  updated_at: new Date()
                }
              },
              upsert: true
            }
          };
        });

        const bulkRes = await jobsColl.bulkWrite(operations);
        seededJobsCount = bulkRes.upsertedCount + bulkRes.insertedCount;
        console.log(`💼 Seeded ${seededJobsCount} new jobs into 'jobs' collection (out of ${rawJobs.length} local records).`);
      }
    }

    // 3. Seed Referrals from frontend_referrals.json
    const referralsFilePath = path.join(workspaceRoot, 'frontend_referrals.json');
    let seededReferralsCount = 0;

    if (fs.existsSync(referralsFilePath)) {
      const rawRefs = JSON.parse(fs.readFileSync(referralsFilePath, 'utf8'));
      if (Array.isArray(rawRefs) && rawRefs.length > 0) {
        const refOps = rawRefs.map((ref) => {
          const filter = ref._id ? { _id: ref._id } : { jobTitle: ref.jobTitle, company: ref.company, userId };
          return {
            updateOne: {
              filter,
              update: {
                $setOnInsert: {
                  ...ref,
                  userId,
                  created_at: new Date()
                }
              },
              upsert: true
            }
          };
        });

        const refBulkRes = await referralsColl.bulkWrite(refOps);
        seededReferralsCount = refBulkRes.upsertedCount;
        console.log(`🤝 Seeded ${seededReferralsCount} referral templates into 'referrals' collection.`);
      }
    }

    // 4. Seed Career Portals from carrer_page_link.md
    const portalsFilePath = path.join(workspaceRoot, 'carrer_page_link.md');
    let seededPortalsCount = 0;

    if (fs.existsSync(portalsFilePath)) {
      const content = fs.readFileSync(portalsFilePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const pattern = /^\s*(\d+)\.\s+(.*?)\s*-\s*(https?:\/\/[^\s]+)/i;
      const portalOps = [];

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const match = pattern.exec(trimmed);
        if (match) {
          const indexNum = parseInt(match[1], 10);
          const companyName = match[2].trim();
          const careerUrl = match[3].trim();
          const domain = extractDomain(careerUrl);
          const category = categorizeCompany(companyName);
          const { atsType, automationStatus } = detectAtsType(careerUrl, companyName);

          const portalDoc = {
            portal_id: `portal_${indexNum}`,
            index_num: indexNum,
            name: companyName,
            url: careerUrl,
            domain,
            category,
            ats_type: atsType,
            automation_status: automationStatus,
            updated_at: new Date()
          };

          portalOps.push({
            updateOne: {
              filter: { portal_id: portalDoc.portal_id },
              update: {
                $set: portalDoc
              },
              upsert: true
            }
          });
        }
      }

      if (portalOps.length > 0) {
        const portalsBulkRes = await portalsColl.bulkWrite(portalOps);
        seededPortalsCount = portalsBulkRes.upsertedCount + portalsBulkRes.modifiedCount;
        console.log(`🌐 Seeded/Updated ${seededPortalsCount} company portals into 'portals' collection (from carrer_page_link.md).`);
      }
    } else {
      console.log(`⚠️ carrer_page_link.md not found at ${portalsFilePath}`);
    }

    // 5. Stamp any existing unassigned records with userId
    const unassignedFilter = { $or: [{ userId: { $exists: false } }, { userId: null }] };
    await jobsColl.updateMany(unassignedFilter, { $set: { userId } });
    await hrColl.updateMany(unassignedFilter, { $set: { userId } });
    await actColl.updateMany(unassignedFilter, { $set: { userId } });
    await intColl.updateMany(unassignedFilter, { $set: { userId } });

    // 6. Create Performance Indexes
    console.log('⚡ Ensuring MongoDB indexes...');
    await usersColl.createIndex({ email: 1 }, { unique: true });
    await jobsColl.createIndex({ userId: 1, JobId: 1 });
    await jobsColl.createIndex({ userId: 1, Status: 1 });
    await portalsColl.createIndex({ portal_id: 1 }, { unique: true });
    await portalsColl.createIndex({ name: 1 });
    await portalsColl.createIndex({ category: 1 });
    await portalsColl.createIndex({ ats_type: 1 });
    await hrColl.createIndex({ userId: 1, email: 1 });
    await actColl.createIndex({ userId: 1, timestamp: -1 });
    await intColl.createIndex({ userId: 1, portal_id: 1 }, { unique: true });

    // 7. Log activity entry
    await actColl.insertOne({
      userId,
      type: 'SYSTEM',
      title: 'Database Initialized & Portals Seeded',
      description: `MongoDB Atlas initialized with user '${userEmail}', ${seededJobsCount} jobs, and ${seededPortalsCount} career portals.`,
      status: 'SUCCESS',
      tags: ['SYSTEM', 'SEED', 'PORTALS'],
      color: 'blue',
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    console.log(`\n======================================================`);
    console.log(`🎉 Database & Portals Seeding Complete!`);
    console.log(`======================================================`);
    console.log(`\n🔑 You can now log in to the Dashboard:`);
    console.log(`   URL:      http://localhost:3000/login`);
    console.log(`   Email:    ${userEmail}`);
    console.log(`   Password: ${defaultPassword}\n`);

  } catch (err) {
    console.error('❌ Error while seeding database:', err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedDatabase();
