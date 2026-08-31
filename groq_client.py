import os
import json
import requests
from dotenv import load_dotenv

load_dotenv()

DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")

def get_ollama_url():
    base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
    if not base.startswith("http://") and not base.startswith("https://"):
        base = f"http://{base}"
    return base if base.endswith("/api/chat") else f"{base.rstrip('/')}/api/chat"

OLLAMA_URL = get_ollama_url()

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
        "CRITICAL RULES FOR PRESERVING CONTENT:\n"
        "1. PRESERVE ALL EXPERIENCES: You MUST include EVERY work experience position from the original CV in the 'experience' array. Do NOT drop, omit, or combine any job position or company (e.g., Lead Frontend Developer, Frontend Developer Intern, Web Developer Intern, etc.).\n"
        "2. PRESERVE ALL PROJECTS: You MUST include ALL key projects listed in the original CV in the 'projects' array. Do NOT drop or omit any projects.\n"
        "3. PRESERVE ALL TECHNICAL SKILLS: You MUST include ALL skill categories and skill items present in the candidate's original CV in the 'skills' object. Organize them neatly into categories (e.g., Frontend, Mobile, Backend & Databases, Real-Time & AI, DevOps & Tools, AI Tools).\n"
        "4. PRESERVE ALL EDUCATION: You MUST include ALL degrees and institutions from the candidate's original CV in the 'education' array with exact degree title, institution name, and dates.\n"
        "5. NO INVENTING / FABRICATION: Do not invent any new experience, skills, projects, certifications, companies, or degrees. All facts must come directly from the candidate's original CV.\n"
        "6. TAILOR & OPTIMIZE: Rephrase bullet points, project descriptions, and the professional summary to highlight matching keywords, technologies, and achievements relevant to the target job description, but DO NOT reduce the quantity of items or delete sections.\n"
        "7. JSON FORMAT: You must output ONLY a valid JSON object matching the exact structure below, with no markdown code fence blocks (no ```json), no leading/trailing text, and no explanations.\n\n"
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
        "  \"summary\": \"A compelling 2-3 sentence professional summary tailored to the target role using keywords from the job description and candidate CV.\",\n"
        "  \"skills\": {\n"
        "    \"Category Name\": [\"Skill1\", \"Skill2\", ...] (Include ALL skill categories and items from candidate's original CV)\n"
        "  },\n"
        "  \"experience\": [\n"
        "    {\n"
        "      \"role\": \"Role Title from original CV\",\n"
        "      \"company\": \"Company Name from original CV\",\n"
        "      \"duration\": \"Duration from original CV\",\n"
        "      \"bullets\": [\"Tailored bullet point 1...\", \"Tailored bullet point 2...\"]\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY SINGLE JOB/INTERNSHIP POSITION LISTED IN THE CANDIDATE'S CV\n"
        "  ],\n"
        "  \"education\": [\n"
        "    {\n"
        "      \"degree\": \"Exact degree title from CV\",\n"
        "      \"institution\": \"Exact institution from CV\",\n"
        "      \"duration\": \"Exact dates from CV\"\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY DEGREE LISTED IN THE CANDIDATE'S CV\n"
        "  ],\n"
        "  \"projects\": [\n"
        "    {\n"
        "      \"name\": \"Exact Project Name from CV\",\n"
        "      \"description\": \"Tailored 1-2 sentence description emphasizing relevant technologies and outcomes strictly based on original CV facts.\"\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY KEY PROJECT LISTED IN THE CANDIDATE'S CV\n"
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
            "title": "Lead Frontend Developer | Technical Architect | MERN & Next.js Expert",
            "contact": {
                "email": p_email,
                "phone": p_phone,
                "location": p_location,
                "linkedin": p_linkedin,
                "github": p_github
            },
            "summary": "Results-driven Lead Frontend Developer with 2+ years of experience architecting and scaling production-grade web applications across HealthTech, FinTech, and EdTech domains. Specialized in React.js, Next.js, TypeScript, and the MERN stack with hands-on experience in AI/LLM integrations, real-time systems, and DevOps workflows.",
            "skills": {
                "Frontend": ["React.js", "Next.js", "TypeScript", "Redux Toolkit (RTK)", "Tailwind CSS", "Progressive Web Apps (PWA)", "HTML5", "CSS3"],
                "Mobile": ["React Native (Android)"],
                "Backend & Databases": ["Node.js", "Express.js", "MongoDB", "PostgreSQL", "RESTful APIs"],
                "Real-Time & AI": ["Socket.io", "AI/LLM Integration (RAG)", "OCR", "Python", "Django"],
                "DevOps & Tools": ["Git", "GitHub", "CI/CD Pipelines", "AWS", "GCP", "Docker", "Agile/Scrum"],
                "AI Tools": ["Claude CLI", "Antigravity"]
            },
            "experience": [
                {
                    "role": "Lead Frontend Developer",
                    "company": "5Bix IT Solutions Inc.",
                    "duration": "Jul 2024 – Present",
                    "bullets": [
                        "Promoted from Intern to Lead in 4 months due to exceptional technical ownership, delivering 8+ production applications from ideation to deployment across HealthTech, FinTech, and community platforms.",
                        "Led cross-functional engineering teams of 3–5 developers and interns, establishing code review standards, sprint planning processes, and mentorship programs that improved team velocity by an estimated 30%.",
                        "Architected full-stack solutions spanning frontend (React, Next.js), backend (NestJS, Node.js), and database design (MongoDB, PostgreSQL), ensuring scalable and maintainable codebases.",
                        "Streamlined CI/CD pipelines and DevOps workflows using Git, GitHub Actions, and cloud deployments (AWS/GCP), reducing deployment errors and accelerating release cycles.",
                        "Served as Technical Translator between business stakeholders and engineering, converting product requirements into actionable technical specifications.",
                        "Recognized as Employee of the Month for consistent high-impact delivery and leadership across multiple concurrent projects."
                    ]
                },
                {
                    "role": "Frontend Developer Intern",
                    "company": "5Bix IT Solutions Inc.",
                    "duration": "Mar 2024 – Jun 2024",
                    "bullets": [
                        "Built reusable, component-based UI architectures using React.js and Redux Toolkit, reducing development time for subsequent projects by 40%.",
                        "Implemented complex state management patterns with Redux for enterprise-grade applications, optimizing data flow and application performance.",
                        "Conducted rigorous debugging and performance optimization, improving page load times and UI responsiveness across multiple client projects."
                    ]
                },
                {
                    "role": "Web Developer Intern",
                    "company": "Codesoft",
                    "duration": "Feb 2024 – Apr 2024",
                    "bullets": [
                        "Developed responsive web interfaces using modern JavaScript frameworks, gaining foundational experience in frontend development and client collaboration."
                    ]
                }
            ],
            "education": [
                {
                    "degree": "Master of Computer Applications (MCA) – Computer Science",
                    "institution": "College of IT & Management Education (CIME), Odisha",
                    "duration": "Dec 2021 – Jun 2023"
                },
                {
                    "degree": "Bachelor of Computer Science (B.Sc.)",
                    "institution": "MPC Autonomous College, Odisha",
                    "duration": "2018 – 2021"
                }
            ],
            "projects": [
                {
                    "name": "AI-Driven Patient Record & Clinical Management System (HealthTech)",
                    "description": "Architected a dual-sided mobile ecosystem with QR-based deep linking for instant clinician access and AI-powered OCR for automated doctor handwriting recognition and medical record summarization. Enabled real-time patient data synchronization via Socket.io."
                },
                {
                    "name": "Radiological Study & DICOM Workflow Platform (HealthTech B2B)",
                    "description": "Engineered an end-to-end B2B platform connecting hospitals with radiologists, featuring a custom internal DICOM viewer for medical imaging, automated billing workflows, and role-based access control."
                },
                {
                    "name": "Fractional Real-Estate Investment Platform (FinTech)",
                    "description": "Designed and built a secure investment platform enabling fractional property ownership with real-time stakeholder equity dashboards, automated valuation metrics, and compliance-ready transaction workflows."
                },
                {
                    "name": "Vedic Community Management PWA",
                    "description": "Developed a high-performance Progressive Web App with real-time messaging via Socket.io, offline-first capabilities using service workers, and community engagement features."
                },
                {
                    "name": "AI-Powered SaaS Lead Management System",
                    "description": "Engineered a scalable B2B CRM platform automating client interactions via AI-driven SMS and chat workflows. Integrated real-time analytics dashboards to visualize pipeline health."
                },
                {
                    "name": "Intelligent Document Retrieval & AI Chatbot (Enterprise AI)",
                    "description": "Architected a custom RAG (Retrieval-Augmented Generation) solution allowing users to query proprietary documents using Python and AWS for secure file processing."
                }
            ]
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
