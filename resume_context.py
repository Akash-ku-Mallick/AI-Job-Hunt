"""
Builds a single-string "resume context" for a user from their resume PDF.

The context is a dense, AI-written candidate profile used for job matching, so the
scraper never has to download and re-parse the PDF. It is generated once when the
user uploads a resume and stored on the user record (users.resumeContext).

CLI (used by the dashboard's resume upload route):
    python resume_context.py --pdf path/to/resume.pdf
Prints one JSON line: {"success": true, "context": "...", "source": "ai" | "raw_text", "text": "..."}
("text" is the full extracted resume text, capped at MAX_TEXT_CHARS, for storing as users.resumeText)
"""
import io
import re
import sys
import json
import argparse
from pypdf import PdfReader

# Kept under the scorer's CV budget (groq_client.get_match_score uses the first 3500 chars)
MAX_CONTEXT_CHARS = 3500
# Cap for the raw resume text stored on users.resumeText
MAX_TEXT_CHARS = 20000

SYSTEM_PROMPT = (
    "You turn resumes into a compact candidate profile used by an AI to match the candidate to job postings. "
    "Write plain text only (no markdown, no JSON), using exactly these labelled lines/sections:\n"
    "Headline: <current or target role, total years of experience>\n"
    "Target roles: <comma-separated job titles this person fits>\n"
    "Core skills: <comma-separated hard skills, tools, technologies>\n"
    "Domains: <industries / business domains>\n"
    "Experience:\n- <Title, Company, dates: 1 line of key responsibilities and measurable results>\n"
    "Education: <degrees, institutions, years>\n"
    "Certifications: <if any>\n"
    "Location: <city/country and relocation or remote preferences if stated>\n"
    "Rules: use only facts from the resume, never invent anything; omit contact details (email, phone, URLs); "
    f"keep the whole profile under {MAX_CONTEXT_CHARS - 500} characters."
)


def extract_text_from_pdf_bytes(data: bytes) -> str:
    reader = PdfReader(io.BytesIO(data))
    text = "".join((page.extract_text() or "") + "\n" for page in reader.pages)
    return re.sub(r"[ \t]+", " ", text).strip()


def raw_text_context(resume_text: str) -> str:
    """Fallback when the AI is unavailable: the resume text itself, whitespace-collapsed."""
    return re.sub(r"\s*\n\s*", "\n", resume_text).strip()[:MAX_CONTEXT_CHARS]


def build_resume_context(resume_text: str) -> dict:
    """Returns {"context": str, "source": "ai" | "raw_text"} for the given resume text."""
    if not resume_text.strip():
        return {"context": "", "source": "empty"}
    try:
        from groq_client import call_ai_chat
        content = call_ai_chat(
            [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": f"Resume:\n---\n{resume_text[:12000]}\n---"},
            ],
            format_json=False, temperature=0.0, timeout=30,
            max_tokens=1500, reasoning_effort="low",
        )
        context = (content or "").strip()
        if len(context) >= 100:
            return {"context": context[:MAX_CONTEXT_CHARS], "source": "ai"}
    except Exception as e:
        print(f"[resume_context] AI summary failed, using resume text instead: {e}", file=sys.stderr)
    return {"context": raw_text_context(resume_text), "source": "raw_text"}


def main():
    parser = argparse.ArgumentParser(description="Build an AI resume context string from a PDF")
    parser.add_argument("--pdf", required=True, help="Path to the resume PDF")
    args = parser.parse_args()
    try:
        with open(args.pdf, "rb") as f:
            text = extract_text_from_pdf_bytes(f.read())
        if not text:
            print(json.dumps({"success": False, "error": "No text could be extracted from the PDF."}))
            return
        result = build_resume_context(text)
        print(json.dumps({"success": True, **result, "chars": len(result["context"]),
                          "text": text[:MAX_TEXT_CHARS]}, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))


if __name__ == "__main__":
    main()
