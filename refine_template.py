import sys
import json
import argparse
from dotenv import load_dotenv

load_dotenv()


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
        "4. Do not wrap the JSON in markdown formatting blocks or include any extra text.\n"
        "5. Keep every fact truthful: never add numbers, employers, projects or claims that are not in the original text.\n"
        "6. Avoid cliches: no 'I hope this message finds you well', 'reaching out', 'I am writing to', 'passionate', "
        "'synergy', 'kindly', 'I would love the opportunity'. Plain, specific, human wording."
    )

    user_message = (
        f"Original Template Subject:\n{subject}\n\n"
        f"Original Template Body:\n{body}\n\n"
        f"User's Refinement Instruction:\n{prompt}"
    )

    try:
        import groq_client
        content = groq_client.call_ai_chat(
            [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_message}],
            format_json=True, temperature=0.4, timeout=60, max_tokens=1500, reasoning_effort="low",
        )
        parsed = groq_client.safe_parse_json(content)
        if not isinstance(parsed, dict):
            raise ValueError("LLM response was not a JSON object")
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
