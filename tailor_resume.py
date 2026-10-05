"""
Generates a job-tailored resume PDF for a user stored in MongoDB.

CLI (used by the dashboard's tailored-resume API route):
    python tailor_resume.py --user-id <ObjectId> --job-file <path to JSON {"title","company","description"}> --out <path for the output PDF>

Prints exactly ONE final JSON line to stdout:
    {"success": true, "name": "...", "title": "...", "filename": "<Name>_<Company>_Resume.pdf"}
    {"success": false, "error": "<human readable>"}
All logging goes to stderr. Exit code is always 0 (the caller reads the JSON line).
"""
import os
import re
import sys
import json
import argparse
import unicodedata
from datetime import datetime
from bson import ObjectId

from mongo_client import get_db
from cloudinary_utils import download_cloudinary_pdf
from resume_context import extract_text_from_pdf_bytes
from groq_client import generate_tailored_cv
from doc_generator import generate_cv_pdf

CONTACT_KEYS = ["email", "phone", "location", "linkedin", "github"]


def log(msg):
    print(msg, file=sys.stderr)


def resolve_cv_text(user_doc: dict, db) -> str:
    """
    Resolves the CV text to feed the tailoring model, cheapest source first:
    stored resumeText -> download + extract from Cloudinary (saved for next time) -> resumeContext.
    """
    resume_text = (user_doc.get("resumeText") or "").strip()
    if resume_text:
        return resume_text

    resume = user_doc.get("resume") or {}
    public_id = resume.get("publicId")
    if public_id:
        log(f"No stored resumeText for {user_doc.get('email')}; downloading resume from Cloudinary...")
        pdf_bytes = download_cloudinary_pdf(public_id, resume.get("format") or "pdf")
        text = extract_text_from_pdf_bytes(pdf_bytes)
        if text and db is not None:
            db["users"].update_one(
                {"_id": user_doc["_id"]},
                {"$set": {"resumeText": text, "resumeTextUpdatedAt": datetime.utcnow()}}
            )
            log(f"Saved resumeText for {user_doc.get('email')} ({len(text)} characters); future runs will skip Cloudinary.")
            return text

    return (user_doc.get("resumeContext") or "").strip()


def build_profile_config(user_doc: dict) -> dict:
    """Only this user's own contact details, never another candidate's."""
    return {
        "name": user_doc.get("name") or "",
        "email": user_doc.get("email") or "",
        "phone": user_doc.get("phone") or "",
        "location": user_doc.get("location") or "",
        "linkedin": user_doc.get("linkedin") or "",
        "github": user_doc.get("github") or "",
    }


def normalize_cv_data(cv_data: dict, profile: dict) -> dict:
    """
    Forces the user's own contact info (never trust the LLM for this) and fills in any
    missing keys so doc_generator.generate_cv_pdf can't KeyError on a ragged response.
    """
    cv_data = dict(cv_data or {})

    cv_data["name"] = profile.get("name") or (cv_data.get("name") if isinstance(cv_data.get("name"), str) else "") or ""
    cv_data["title"] = cv_data.get("title") if isinstance(cv_data.get("title"), str) else ""
    cv_data["summary"] = cv_data.get("summary") if isinstance(cv_data.get("summary"), str) else ""

    contact = cv_data.get("contact") if isinstance(cv_data.get("contact"), dict) else {}
    cv_data["contact"] = {k: profile.get(k, "") for k in CONTACT_KEYS}

    skills = cv_data.get("skills")
    clean_skills = {}
    if isinstance(skills, dict):
        for cat, items in skills.items():
            if isinstance(items, list):
                clean_skills[str(cat)] = [str(i) for i in items if i]
    cv_data["skills"] = clean_skills

    experience = []
    for job in (cv_data.get("experience") or []):
        if not isinstance(job, dict):
            continue
        experience.append({
            "role": str(job.get("role") or ""),
            "company": str(job.get("company") or ""),
            "duration": str(job.get("duration") or ""),
            "bullets": [str(b) for b in (job.get("bullets") or []) if b],
        })
    cv_data["experience"] = experience

    education = []
    for edu in (cv_data.get("education") or []):
        if not isinstance(edu, dict):
            continue
        education.append({
            "degree": str(edu.get("degree") or ""),
            "institution": str(edu.get("institution") or ""),
            "duration": str(edu.get("duration") or ""),
        })
    cv_data["education"] = education

    projects = []
    for proj in (cv_data.get("projects") or []):
        if not isinstance(proj, dict):
            continue
        projects.append({
            "name": str(proj.get("name") or ""),
            "description": str(proj.get("description") or ""),
        })
    cv_data["projects"] = projects

    return pdf_safe(cv_data)


# Characters LLMs like to emit that the PDF's built-in Helvetica (cp1252) can't draw;
# unmapped ones render as black squares.
PDF_CHAR_MAP = {
    "‐": "-", "‑": "-", "‒": "-", "−": "-",   # hyphen variants, minus
    " ": " ", " ": " ", " ": " ", " ": " ", " ": " ", " ": " ", " ": " ",
    "​": "", "‌": "", "‍": "", "﻿": "",       # zero-width characters
    "→": "->", "←": "<-", "≤": "<=", "≥": ">=", "≈": "~", "✕": "x",
}


def pdf_safe(value):
    """Recursively rewrites strings so every character is drawable by the PDF font."""
    if isinstance(value, dict):
        return {k: pdf_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [pdf_safe(v) for v in value]
    if not isinstance(value, str):
        return value
    out = []
    for ch in value.translate(str.maketrans(PDF_CHAR_MAP)):
        try:
            ch.encode("cp1252")
            out.append(ch)
        except UnicodeEncodeError:
            fallback = unicodedata.normalize("NFKD", ch).encode("ascii", "ignore").decode()
            out.append(fallback)
    return "".join(out)


def safe_filename_part(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "", (text or "").replace(" ", "_"))


def main():
    parser = argparse.ArgumentParser(description="Generate a job-tailored resume PDF for a user")
    parser.add_argument("--user-id", required=True, help="MongoDB ObjectId of the user")
    parser.add_argument("--job-file", required=True, help="Path to a JSON file with title/company/description")
    parser.add_argument("--out", required=True, help="Output path for the generated PDF")
    args = parser.parse_args()

    def fail(msg):
        log(msg)
        print(json.dumps({"success": False, "error": msg}))

    try:
        user_oid = ObjectId(args.user_id)
    except Exception:
        fail(f"Invalid user id '{args.user_id}'.")
        return

    db = get_db()
    if db is None:
        fail("Could not connect to the database.")
        return

    user_doc = db["users"].find_one({"_id": user_oid})
    if not user_doc:
        fail("User not found.")
        return

    if not os.path.exists(args.job_file):
        fail(f"Job file not found: {args.job_file}")
        return
    try:
        with open(args.job_file, "r", encoding="utf-8") as f:
            job = json.load(f)
    except Exception as e:
        fail(f"Could not read job file: {e}")
        return

    title = (job.get("title") or "").strip()
    company = (job.get("company") or "").strip()
    description = job.get("description") or ""

    try:
        cv_text = resolve_cv_text(user_doc, db)
    except Exception as e:
        fail(f"Could not load resume: {e}")
        return

    if not cv_text:
        fail("No resume found. Upload your resume on the Profile page first.")
        return

    profile_config = build_profile_config(user_doc)

    try:
        cv_data = generate_tailored_cv(cv_text, title, company, description,
                                        profile_config=profile_config, raise_on_error=True)
    except Exception as e:
        fail(f"Could not generate tailored resume content: {e}")
        return

    cv_data = normalize_cv_data(cv_data, profile_config)

    if not cv_data["experience"] and not cv_data["skills"]:
        fail("Resume generation failed: the model returned an empty resume.")
        return

    try:
        out_dir = os.path.dirname(os.path.abspath(args.out))
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
        generate_cv_pdf(cv_data, args.out)
    except Exception as e:
        fail(f"Could not render the PDF: {e}")
        return

    name_part = safe_filename_part(cv_data["name"]) or "Candidate"
    company_part = safe_filename_part(company) or "Company"
    filename = f"{name_part}_{company_part}_Resume.pdf"

    print(json.dumps({"success": True, "name": cv_data["name"], "title": cv_data["title"], "filename": filename}))


if __name__ == "__main__":
    main()
