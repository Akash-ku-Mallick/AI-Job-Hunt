import os
import re
import json
from urllib.parse import urlparse
from datetime import datetime
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "dashboard", ".env"))
load_dotenv(os.path.join(os.path.dirname(__file__), "dashboard", ".env.local"))

MONGO_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
DB_NAME = os.getenv("MONGODB_DB_NAME", "job_hunt_db")

# Keyword matching rules for automatic industry categorization
CATEGORY_RULES = [
    ("IT Services & Consulting", [
        "tcs", "infosys", "wipro", "hcltech", "tech mahindra", "cognizant", "capgemini",
        "accenture", "ibm", "ltimindtree", "mphasis", "persistent", "hexaware", "zensar",
        "birlasoft", "coforge", "mastek", "cyient", "sonata", "kpit", "tata elxsi", "quest global",
        "cybage", "publicis sapient", "epam", "globant", "thoughtworks", "globallogic", "endava",
        "luxoft", "dxc", "ntt data", "fujitsu", "atos", "unisys", "cgi", "infogain", "virtusa",
        "synechron", "ust", "xoriant", "nagarro", "newgen", "ramco", "subex", "intellect design",
        "josh technology"
    ]),
    ("Tech Giants & Big Tech", [
        "amazon", "microsoft", "google", "meta", "adobe", "oracle", "sap", "salesforce",
        "intel", "qualcomm", "nvidia", "cisco", "dell", "hp inc", "samsung r&d", "broadcom",
        "servicenow", "uber", "zoom"
    ]),
    ("FinTech & Banking", [
        "hdfc bank", "icici bank", "axis bank", "kotak", "state bank of india", "sbi", "indusind",
        "bank of baroda", "idfc first", "bajaj finserv", "aditya birla capital", "tata capital",
        "hdfc life", "icici prudential", "sbi life", "lic of india", "goldman sachs", "morgan stanley",
        "jpmorgan", "barclays", "deutsche bank", "hsbc", "citi", "american express", "standard chartered",
        "ubs", "nomura", "bny", "state street", "fidelity", "northern trust", "bnp paribas",
        "wells fargo", "bank of america", "synchrony", "visa", "mastercard", "paypal", "fiserv",
        "fis global", "adp", "payu", "phonepe", "paytm", "razorpay", "cred", "zerodha", "policybazaar"
    ]),
    ("SaaS, Product & Startups", [
        "zoho", "freshworks", "postman", "chargebee", "darwinbox", "browserstack", "druva",
        "moengage", "clevertap", "icertis", "whatfix", "yellow.ai", "haptik", "thoughtspot",
        "swiggy", "zomato", "flipkart", "myntra", "ola cabs", "ola electric", "byju", "unacademy",
        "udaan", "meesho", "delhivery", "nykaa", "bigbasket", "urban company", "dream11", "makemytrip",
        "cars24", "lenskart", "ather energy", "blinkit", "zepto", "shiprocket", "blackbuck",
        "pharmeasy", "tata 1mg", "cult.fit", "licious", "zetwerk", "innovaccer"
    ]),
    ("Consulting & Business Services", [
        "deloitte", "ey india", "kpmg", "pwc", "mckinsey", "boston consulting", "bain & company",
        "grant thornton", "genpact", "wns", "exl service", "concentrix", "teleperformance",
        "247.ai", "firstsource", "sutherland", "justdial", "info edge", "indiamart"
    ]),
    ("EdTech", [
        "upgrad", "vedantu", "physics wallah", "simplilearn", "great learning"
    ]),
    ("Retail, FMCG & Consumer Goods", [
        "walmart", "target", "reliance retail", "reliance jio", "reliance industries",
        "hindustan unilever", "itc limited", "procter & gamble", "nestle", "colgate", "britannia",
        "dabur", "marico", "pepsico", "coca-cola", "asian paints", "berger paints", "pidilite",
        "ultratech", "titan company", "kalyan jewellers", "trent", "shoppers stop", "aditya birla fashion",
        "avenue supermarts", "spencer", "ikea", "decathlon", "h&m", "inditex", "levi", "puma",
        "adidas", "nike", "raymond", "arvind", "bata", "relaxo"
    ]),
    ("Industrial, Automotive & Energy", [
        "tata motors", "mahindra & mahindra", "maruti suzuki", "hyundai", "hero motocorp",
        "bajaj auto", "tvs motor", "ashok leyland", "eicher motors", "jcb", "siemens", "abb",
        "schneider electric", "honeywell", "general electric", "bosch", "continental ag", "zf group",
        "whirlpool", "lg electronics", "samsung electronics", "sony", "panasonic", "havells",
        "voltas", "blue star", "godrej & boyce", "godrej consumer", "jsw steel", "jindal steel",
        "sail", "vedanta", "hindalco", "ntpc", "power grid", "ongc", "indian oil", "bharat petroleum",
        "hindustan petroleum", "gail", "coal india", "adani group", "tata power", "suzlon", "renew",
        "bharti airtel", "vodafone idea", "tata communications", "tata steel"
    ]),
    ("Pharma, Healthcare & Biotech", [
        "dr. reddy", "sun pharma", "cipla", "lupin", "aurobindo", "biocon", "zydus", "torrent pharma",
        "glenmark", "mankind pharma", "piramal", "abbott", "pfizer", "novartis", "gsk", "sanofi",
        "johnson & johnson", "fortis", "apollo hospitals", "max healthcare", "manipal", "medanta", "netmeds"
    ]),
    ("Aviation, Logistics & Travel", [
        "indigo", "air india", "spicejet", "akasa air", "irctc", "gmr group", "dhl", "blue dart",
        "fedex", "xpressbees"
    ])
]

# Rule mapping for ATS detection by URL / domain patterns
def detect_ats_type(url, company_name):
    url_lower = url.lower()
    comp_lower = company_name.lower()
    
    if "myworkdayjobs.com" in url_lower or "workday" in url_lower:
        return "WORKDAY", "SEMI_AUTOMATED"
    elif "greenhouse.io" in url_lower or "boards.greenhouse.io" in url_lower:
        return "GREENHOUSE", "SEMI_AUTOMATED"
    elif "lever.co" in url_lower or "jobs.lever.co" in url_lower:
        return "LEVER", "SEMI_AUTOMATED"
    elif "taleo.net" in url_lower or "taleo" in url_lower:
        return "TALEO", "SEMI_AUTOMATED"
    elif "icims.com" in url_lower:
        return "ICIMS", "SEMI_AUTOMATED"
    elif "successfactors" in url_lower or "sap" in url_lower and "jobs" in url_lower:
        return "SUCCESSFACTORS", "SEMI_AUTOMATED"
    elif "smartrecruiters.com" in url_lower:
        return "SMARTRECRUITERS", "SEMI_AUTOMATED"
    elif "bamboohr.com" in url_lower:
        return "BAMBOOHR", "SEMI_AUTOMATED"
    elif comp_lower in ["tcs", "infosys", "wipro", "hcltech", "cognizant"]:
        return "ENTERPRISE_PORTAL", "MANUAL_GUIDED"
    else:
        return "CUSTOM", "MANUAL_GUIDED"

def categorize_company(company_name):
    name_lower = company_name.lower()
    for cat_name, keywords in CATEGORY_RULES:
        for kw in keywords:
            if kw in name_lower:
                return cat_name
    return "Other / Miscellaneous"

def parse_markdown_portals(filepath="carrer_page_link.md"):
    if not os.path.exists(filepath):
        print(f"Error: File {filepath} not found.")
        return []
    
    with open(filepath, "r", encoding="utf-8") as f:
        lines = f.readlines()
        
    portals = []
    # Pattern: 123. Company Name - https://...
    pattern = re.compile(r"^\s*(\d+)\.\s+(.*?)\s*-\s*(https?://[^\s]+)", re.IGNORECASE)
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
        match = pattern.match(line)
        if match:
            index_num = int(match.group(1))
            company_name = match.group(2).strip()
            career_url = match.group(3).strip()
            
            # Domain extraction
            parsed = urlparse(career_url)
            domain = parsed.netloc.replace("www.", "")
            
            category = categorize_company(company_name)
            ats_type, default_automation = detect_ats_type(career_url, company_name)
            
            portal_doc = {
                "portal_id": f"portal_{index_num}",
                "index_num": index_num,
                "name": company_name,
                "url": career_url,
                "domain": domain,
                "category": category,
                "ats_type": ats_type,
                "automation_status": default_automation, # FULLY_AUTOMATED, SEMI_AUTOMATED, MANUAL_GUIDED
                "updated_at": datetime.utcnow()
            }
            portals.append(portal_doc)
            
    return portals

def seed_mongodb(portals):
    try:
        client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=3000)
        db = client[DB_NAME]
        portals_coll = db["portals"]
        
        # Ensure indexes
        portals_coll.create_index("portal_id", unique=True)
        portals_coll.create_index("name")
        portals_coll.create_index("category")
        
        upsert_count = 0
        for p in portals:
            portals_coll.update_one(
                {"portal_id": p["portal_id"]},
                {"$set": p},
                upsert=True
            )
            upsert_count += 1
            
        print(f"Successfully seeded/updated {upsert_count} portals in MongoDB database '{DB_NAME}', collection 'portals'.")
        return upsert_count
    except Exception as e:
        print(f"Failed to seed MongoDB: {e}")
        return 0

if __name__ == "__main__":
    print("Parsing carrer_page_link.md...")
    parsed_portals = parse_markdown_portals()
    print(f"Parsed {len(parsed_portals)} company career portals.")
    if parsed_portals:
        seed_mongodb(parsed_portals)
