import os
import json
import requests

DEFAULT_MODEL = "llama3.2"
OLLAMA_URL = "http://localhost:11434/api/chat"

def get_match_score(cv_text, job_title, job_company, job_description, model=DEFAULT_MODEL, custom_instructions=""):
    """
    Calls the Ollama API to evaluate the match quality between the CV and the job description.
    Returns a dict with:
    - 'score': int (0-10)
    - 'match_score_pct': int (0-100)
    - 'acceptance_chance_pct': int (0-100)
    - 'interview_prep_topics': list of strings (concise prep topics)
    - 'reasoning': str
    """
    system_prompt = (
        "You are an expert technical recruiter analyzing job fits. "
        "Your task is to compare the candidate's CV with the job details and evaluate if they are a good match.\n\n"
        "You must output ONLY a valid JSON object with the following keys:\n"
        "- \"score\": an integer between 0 and 10 (inclusive)\n"
        "- \"match_score_pct\": an integer between 0 and 100 representing the match percentage quality (e.g. 90 for 9/10 alignment)\n"
        "- \"acceptance_chance_pct\": an integer between 0 and 100 representing the estimated probability of getting an interview call/offer based on match quality and job requirements\n"
        "- \"interview_prep_topics\": a list of 3-5 concise, specific strings representing technical and behavioral topics the candidate should prepare for (tailored to this specific job and the candidate's profile)\n"
        "- \"reasoning\": a brief (maximum two sentences) explanation of your scoring decision.\n"
        "Do not include any extra text, markdown formatting blocks (like ```json), or explanations outside of the JSON."
    )
    
    if custom_instructions:
        system_prompt += f"\n\nCRITICAL CUSTOM EVALUATION RULES (These take precedence):\n{custom_instructions}"

    user_message = (
        f"Candidate CV:\n---\n{cv_text}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {job_company}\n"
        f"Description:\n{job_description}\n"
    )

    try:
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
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
        return json.loads(content)
    except Exception as e:
        print(f"Error calling Ollama API for '{job_title}' match score: {e}")
        # Fallback values
        return {
            "score": 0,
            "match_score_pct": 0,
            "acceptance_chance_pct": 0,
            "interview_prep_topics": ["React.js", "System Design", "Behavioral Interview Prep"],
            "reasoning": f"Error during evaluation: {str(e)}"
        }

def generate_tailored_cv(cv_text, job_title, job_company, job_description, profile_config=None, model=DEFAULT_MODEL):
    """
    Calls the Ollama API to generate tailored CV content in JSON format.
    Ensures complete factual accuracy without inventing any new details.
    """
    if not profile_config:
        profile_config = {}
    
    p_name = profile_config.get("name", "Akash Kumar Mallick")
    p_email = profile_config.get("email", "akashkumarmallick@outlook.com")
    p_phone = profile_config.get("phone", "+91 7978961978")
    p_location = profile_config.get("location", "Chandigarh, India")
    p_linkedin = profile_config.get("linkedin", "linkedin.com/in/akash-mallick")
    p_github = profile_config.get("github", "github.com/akashkumarmallick")

    system_prompt = (
        "You are an expert CV editor and recruiter specializing in ATS optimization.\n"
        "Your task is to edit and tailor a candidate's CV for a specific job description.\n\n"
        "STRICT RULES:\n"
        "1. NO INVENTING: Do not invent any new experience, skills, projects, certifications, or achievements. If a technology or skill is in the job description but not in the candidate's CV, you MUST NOT add it to the CV.\n"
        "2. NO FABRICATION: Do not add any new responsibilities, companies, durations, degrees, or details. All entries must match the candidate's original CV exactly in terms of factual contents.\n"
        "3. REPHRASE & REORGANIZE: You may rephrase bullets, change their order, and emphasize details that are already present in the candidate's CV, prioritizing keywords and projects that align with the job description.\n"
        "4. FOCUS: Ensure the professional summary, experience bullets, and skills are optimized to match the target job's keywords and requirements as closely as possible, using ONLY the facts from the original CV.\n"
        "5. JSON FORMAT: You must output ONLY a valid JSON object matching the exact structure below, with no markdown formatting blocks (like ```json), no leading/trailing text, and no explanations.\n\n"
        "JSON Schema:\n"
        "{\n"
        f"  \"name\": \"{p_name}\",\n"
        "  \"title\": \"Candidate's professional title, tailored for the target role (e.g. Lead Frontend Engineer or Full Stack Developer)\",\n"
        "  \"contact\": {\n"
        f"    \"email\": \"{p_email}\",\n"
        f"    \"phone\": \"{p_phone}\",\n"
        f"    \"location\": \"{p_location}\",\n"
        f"    \"linkedin\": \"{p_linkedin}\",\n"
        f"    \"github\": \"{p_github}\"\n"
        "  },\n"
        "  \"summary\": \"A short professional summary (2-3 sentences) tailored to the target role, highlighting relevant skills and experience from the CV.\",\n"
        "  \"skills\": {\n"
        "    \"Frontend\": [\"React.js\", \"Next.js\", \"TypeScript\"], (Include only items from this list that are in the original CV and relevant)\n"
        "    \"Backend\": [\"Node.js\", \"NestJS\", \"Express\"], (Include only items from this list that are in the original CV and relevant)\n"
        "    \"Databases & Tools\": [\"MongoDB\", \"PostgreSQL\", \"Redis\"], (Include only items from this list that are in the original CV and relevant)\n"
        "    \"DevOps & Cloud\": [\"AWS\", \"Docker\", \"GitHub Actions\"], (Include only items from this list that are in the original CV and relevant)\n"
        "    \"AI & Others\": [\"OpenAI\", \"RAG\", \"OCR\"] (Include only items from this list that are in the original CV and relevant)\n"
        "  },\n"
        "  \"experience\": [\n"
        "    {\n"
        "      \"role\": \"Lead Frontend Developer\",\n"
        "      \"company\": \"5Bix IT Solutions Inc.\",\n"
        "      \"duration\": \"Jul 2024 – Present\",\n"
        "      \"bullets\": [4 tailored bullet points based ONLY on original CV bullets, rephrased to emphasize keywords and skills relevant to the target job]\n"
        "    }\n"
        "  ],\n"
        "  \"education\": [\n"
        "    {\n"
        "      \"degree\": \"Bachelor's Degree\",\n"
        "      \"institution\": \"Chandigarh University\",\n"
        "      \"duration\": \"Graduated: 2024\"\n"
        "    }\n"
        "  ],\n"
        "  \"projects\": [\n"
        "    {\n"
        "      \"name\": \"Fractional Investment Platform\",\n"
        "      \"description\": \"A description of the project (1-2 sentences) based strictly on original CV facts but optimized for keywords.\"\n"
        "    }\n"
        "  ]\n"
        "}"
    )

    user_message = (
        f"Candidate CV:\n---\n{cv_text}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {job_company}\n"
        f"Description:\n{job_description}\n"
    )

    try:
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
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
        return json.loads(content)
    except Exception as e:
        print(f"Error calling Ollama API for '{job_title}' CV generation: {e}")
        # Return a fallback using the original content structures
        return {
            "name": p_name,
            "title": "Lead Frontend Developer",
            "contact": {
                "email": p_email,
                "phone": p_phone,
                "location": p_location,
                "linkedin": p_linkedin,
                "github": p_github
            },
            "summary": "Lead Frontend Developer with 2+ years of experience in MERN stack, Next.js, and React.js. Experienced in building scalable web apps.",
            "skills": {
                "Frontend": ["React.js", "Next.js", "TypeScript"],
                "Backend": ["Node.js", "Express", "NestJS"],
                "Tools": ["AWS", "Docker", "Git"]
            },
            "experience": [
                {
                    "role": "Lead Frontend Developer",
                    "company": "5Bix IT Solutions Inc.",
                    "duration": "Jul 2024 – Present",
                    "bullets": [
                        "Architected robust frontend systems.",
                        "Led a team of developers.",
                        "Integrated REST APIs."
                    ]
                }
            ],
            "education": [
                {
                    "degree": "Bachelor's",
                    "institution": "University",
                    "duration": "2024"
                }
            ],
            "projects": []
        }

def generate_cover_letter(cv_text, job_title, job_company, job_description, profile_config=None, model=DEFAULT_MODEL):
    """
    Calls the Ollama API to generate a highly tailored cover letter.
    """
    if not profile_config:
        profile_config = {}
    
    p_name = profile_config.get("name", "Akash Kumar Mallick")

    system_prompt = (
        "You are an expert career coach and copywriter specializing in highly effective cover letters.\n"
        "Your task is to write a compelling, concise cover letter based ONLY on the candidate's CV and the job description.\n\n"
        "STRICT RULES:\n"
        "1. NO INVENTING: Do not invent experiences, skills, metrics, or technologies not present in the CV.\n"
        "2. CONCISE: Write 3-4 impactful paragraphs. Do not write a novel.\n"
        "3. TAILORED: Explicitly connect the candidate's past projects/achievements to the core needs of the target company and role.\n"
        "4. TONE: Confident, professional, enthusiastic, and direct.\n"
        "5. JSON FORMAT: You must output ONLY a valid JSON object matching the exact structure below, with no markdown formatting blocks (like ```json), no leading/trailing text, and no explanations.\n\n"
        "JSON Schema:\n"
        "{\n"
        "  \"salutation\": \"Dear Hiring Manager,\",\n"
        "  \"paragraphs\": [\n"
        f"    \"First paragraph: Hook them with {p_name}'s most relevant achievement and express excitement about {job_company}.\",\n"
        "    \"Second paragraph: Detail specific technical achievements from the CV that map directly to the job requirements.\",\n"
        "    \"Third paragraph: Highlight soft skills, leadership, or another major relevant project.\",\n"
        "    \"Fourth paragraph: Call to action, brief thank you.\"\n"
        "  ],\n"
        f"  \"sign_off\": \"Sincerely,\\n\\n{p_name}\"\n"
        "}"
    )

    user_message = (
        f"Candidate CV:\n---\n{cv_text}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {job_company}\n"
        f"Description:\n{job_description}\n"
    )

    try:
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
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
        return json.loads(content)
    except Exception as e:
        print(f"Error calling Ollama API for '{job_title}' Cover Letter generation: {e}")
        # Fallback
        return {
            "salutation": "Dear Hiring Manager,",
            "paragraphs": [
                "I am writing to express my strong interest in the position.",
                "My technical background and experience make me a strong candidate.",
                "Thank you for considering my application."
            ],
            "sign_off": f"Sincerely,\n\n{p_name}"
        }
