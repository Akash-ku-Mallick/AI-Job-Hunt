import os
import sys
import json
import requests
import argparse
from dotenv import load_dotenv

load_dotenv()

ollama_base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
if not ollama_base.startswith("http://") and not ollama_base.startswith("https://"):
    ollama_base = f"http://{ollama_base}"
OLLAMA_URL = ollama_base if ollama_base.endswith("/api/chat") else f"{ollama_base.rstrip('/')}/api/chat"
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")

def refine_template(subject, body, prompt):
    system_prompt = (
        "You are an expert copywriter. Your task is to refine the subject and body of an outreach email template based on a user's instruction prompt.\n\n"
        "CRITICAL RULES:\n"
        "1. You MUST keep the exact variable placeholders as they are. Do not remove, translate, or modify these placeholders:\n"
        "   - {firstName}\n"
        "   - {company}\n"
        "   - {title}\n"
        "   - {jobRoleSentence}\n"
        "2. Ensure the placeholders are correctly integrated into the new refined text naturally.\n"
        "3. Output ONLY a valid JSON object with the keys \"subject\" and \"body\".\n"
        "4. Do not wrap the JSON in markdown formatting blocks or include any extra text."
    )

    user_message = (
        f"Original Template Subject:\n{subject}\n\n"
        f"Original Template Body:\n{body}\n\n"
        f"User's Refinement Instruction:\n{prompt}"
    )

    try:
        payload = {
            "model": DEFAULT_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
            ],
            "format": "json",
            "stream": False,
            "options": {
                "temperature": 0.3
            }
        }
        response = requests.post(OLLAMA_URL, json=payload, timeout=60)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        
        # Parse content to verify it's JSON
        parsed = json.loads(content)
        # Validate that required keys exist
        if "subject" not in parsed or "body" not in parsed:
            raise ValueError("LLM response JSON is missing 'subject' or 'body' keys")
            
        return {
            "success": True,
            "subject": parsed["subject"],
            "body": parsed["body"]
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

def main():
    # Force UTF-8 stdout
    sys.stdout.reconfigure(encoding='utf-8')
    
    parser = argparse.ArgumentParser()
    parser.add_argument("--subject", required=True)
    parser.add_argument("--body", required=True)
    parser.add_argument("--prompt", required=True)
    args = parser.parse_args()
    
    res = refine_template(args.subject, args.body, args.prompt)
    print(json.dumps(res))

if __name__ == "__main__":
    main()
