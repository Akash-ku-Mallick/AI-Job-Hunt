import sys
import json
import os
import argparse
from pypdf import PdfReader

def extract_pdf_text(pdf_path):
    if not os.path.exists(pdf_path):
        return ""
    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"
        return text
    except Exception as e:
        print(f"Error reading PDF: {e}", file=sys.stderr)
        return ""

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cv-path", default="my_resume.pdf")
    args = parser.parse_args()

    cv_text = extract_pdf_text(args.cv_path)
    if not cv_text:
        print(json.dumps({"error": "Could not read CV"}))
        return

    import requests
    from dotenv import load_dotenv
    load_dotenv()
    
    ollama_base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
    if not ollama_base.startswith("http://") and not ollama_base.startswith("https://"):
        ollama_base = f"http://{ollama_base}"
    OLLAMA_URL = ollama_base if ollama_base.endswith("/api/chat") else f"{ollama_base.rstrip('/')}/api/chat"
    DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")
    
    # Try loading linkedin_config.json to see if a different model is specified
    try:
        with open("linkedin_config.json", "r") as f:
            config = json.load(f)
            if "llmModel" in config:
                DEFAULT_MODEL = config["llmModel"]
    except:
        pass

    system_prompt = (
        "You are an expert data extractor. Given the text of a resume, extract the candidate's personal contact information.\n"
        "You must output ONLY a valid JSON object matching the exact structure below, with no markdown formatting blocks, no leading/trailing text, and no explanations.\n\n"
        "JSON Schema:\n"
        "{\n"
        "  \"name\": \"Full Name\",\n"
        "  \"email\": \"email address\",\n"
        "  \"phone\": \"phone number\",\n"
        "  \"location\": \"City, Country\",\n"
        "  \"linkedin\": \"LinkedIn URL or handle\",\n"
        "  \"github\": \"GitHub URL or handle\"\n"
        "}\n"
        "If any field is missing from the resume, leave it as an empty string \"\"."
    )

    try:
        payload = {
            "model": DEFAULT_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": cv_text}
            ],
            "format": "json",
            "stream": False,
            "options": {
                "temperature": 0.0
            }
        }
        response = requests.post(OLLAMA_URL, json=payload)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        print(content) # output directly as JSON
    except Exception as e:
        print(json.dumps({"error": str(e)}))

if __name__ == "__main__":
    main()
