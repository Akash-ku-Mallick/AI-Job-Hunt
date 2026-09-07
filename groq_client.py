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

def research_company_detail(company_name, job_title, job_description, web_snippets="", web_results=None, ref_url=None, model=DEFAULT_MODEL):
    """
    Uses Ollama to extract/synthesize ONE specific, factual detail about the company's
    product, tech stack, or recent news to fill into outreach emails.
    Returns a dict with:
    - company_detail: str
    - source_type: str ('Scraped Job Description', 'DuckDuckGo Web Search', or 'Combined Context')
    - research_summary: str
    - snippets_used: list of str
    - source_url: str
    - source_links: list of dicts [{'title': str, 'url': str}]
    """
    source_links = []
    source_url = None

    if ref_url and str(ref_url).startswith("http"):
        source_url = ref_url
        source_links.append({"title": f"{company_name} Job Description Source", "url": ref_url})

    if web_results and isinstance(web_results, list):
        for item in web_results:
            u = item.get("url")
            t = item.get("title", f"{company_name} Web Source")
            if u and str(u).startswith("http"):
                if not source_url:
                    source_url = u
                if not any(link["url"] == u for link in source_links):
                    source_links.append({"title": t, "url": u})

    system_prompt = (
        "You are a technical research assistant analyzing company and job data.\n"
        "Your task is to extract ONE specific, real detail about what the company builds, their products, or tech stack from the provided Job Description and Web Research Snippets.\n\n"
        "CRITICAL INSTRUCTIONS:\n"
        "1. You MUST extract real facts ONLY from the user-provided text below. DO NOT make up facts or reuse any example text.\n"
        "2. The 'company_detail' field MUST complete the sentence 'I noticed you're [company_detail]'.\n"
        "3. It MUST start with an action verb ending in '-ing' (e.g., 'building', 'scaling', 'developing', 'architecting', 'connecting').\n"
        "4. Keep it concise (10 to 25 words) and specific to the company's real domain/products/technologies mentioned in the input.\n"
        "5. If the input text does not mention specific products, summarize what the company does based strictly on their name or industry (e.g., 'developing modern web and mobile applications'). NEVER mention tech stack lookup platforms or 600,000+ companies unless the input text explicitly states it.\n\n"
        "Output ONLY a valid JSON object with keys:\n"
        "   - \"company_detail\": string starting with an -ing verb describing real product/tech stack detail strictly from input\n"
        "   - \"source_type\": string (choose ONE: 'Scraped Job Description', 'DuckDuckGo Web Search', or 'Combined Context')\n"
        "   - \"research_summary\": a brief 1-sentence summary explaining where this insight was extracted from.\n"
        "   - \"snippets_used\": a list of 1-3 short text snippets or sentences from the input that prove this fact.\n"
        "Do not include markdown code fences (no ```json) or extra text."
    )

    user_message = (
        f"Company: {company_name}\n"
        f"Role Title: {job_title}\n"
        f"Job Description:\n{job_description[:4000]}\n"
    )
    if web_snippets:
        user_message += f"\nWeb Research Snippets:\n{web_snippets[:3000]}\n"

    source_default = "DuckDuckGo Web Search" if (web_snippets and len(job_description) < 300) else "Scraped Job Description"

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
                "temperature": 0.1
            }
        }
        response = requests.post(OLLAMA_URL, json=payload, timeout=30)
        response.raise_for_status()
        content = response.json().get("message", {}).get("content", "").strip()
        data = json.loads(content)
        detail = data.get("company_detail", "").strip().rstrip(". ,;")
        
        # Safeguard: reject hallucinated legacy prompt example
        if "instantly looks up company tech stacks" in detail.lower() or "600,000+ companies" in detail.lower():
            detail = ""

        if detail:
            snippets = data.get("snippets_used", [])
            if not snippets and web_snippets:
                snippets = [web_snippets[:300]]
            elif not snippets:
                snippets = [job_description[:300]]
            return {
                "company_detail": detail,
                "source_type": data.get("source_type", source_default),
                "research_summary": data.get("research_summary", f"Synthesized from {source_default} context."),
                "snippets_used": snippets,
                "source_url": source_url,
                "source_links": source_links
            }
    except Exception as e:
        print(f"Error extracting company detail via Ollama: {e}")

    # Fallback default if extraction fails
    fallback_detail = f"building innovative full-stack solutions at {company_name}"
    return {
        "company_detail": fallback_detail,
        "source_type": source_default,
        "research_summary": f"Fallback overview generated for {company_name}.",
        "snippets_used": [job_description[:300]] if job_description else [],
        "source_url": source_url,
        "source_links": source_links
    }

def generate_outreach_email(cv_text, job_title, job_company, job_description, company_detail=None, hiring_manager_name=None, profile_config=None, model=DEFAULT_MODEL):
    """
    Generates a structured outreach email following the exact requested format:
    Subject: [exact role title] — [Candidate Name]
    Hi [Hiring Manager Name / Team],
    Para 1: I'm applying for... noticed you're [company_detail]...
    Para 2: Quick context...
    Para 3: Attached my resume...
    Sign-off: Best, [Name] | [Phone] | [LinkedIn] | [GitHub]
    """
    if not profile_config:
        profile_config = {}

    p_name = profile_config.get("name", "Akash Kumar Mallick")
    p_phone = profile_config.get("phone", "+91 7978961978")
    p_linkedin = profile_config.get("linkedin", "https://www.linkedin.com/in/akash-mallick/")
    p_github = profile_config.get("github", "https://github.com/Akash-ku-Mallick")

    company_research_obj = None
    if isinstance(company_detail, dict):
        company_research_obj = company_detail
        company_detail_str = company_detail.get("company_detail", "")
    elif isinstance(company_detail, str) and company_detail:
        company_detail_str = company_detail
    else:
        company_research_obj = research_company_detail(job_company, job_title, job_description, model=model)
        company_detail_str = company_research_obj.get("company_detail", "")

    # Clean up company_detail to prevent double "building/noticed you're" prefix & double punctuation
    clean_detail = company_detail_str.strip().rstrip(". ,;")
    if clean_detail.lower().startswith("i noticed you're "):
        clean_detail = clean_detail[17:].strip().rstrip(". ,;")
    if clean_detail.lower().startswith("noticed you're "):
        clean_detail = clean_detail[15:].strip().rstrip(". ,;")

    if company_research_obj:
        company_research_obj["company_detail"] = clean_detail

    salutation_target = hiring_manager_name if hiring_manager_name else f"{job_company} Team"
    salutation = f"Hi {salutation_target},"

    # Determine subject title
    subject_title = job_title.strip()
    if not subject_title or subject_title.lower() == "unknown role":
        subject_title = "Full Stack Developer (React/Next.js/MERN)"
    subject = f"{subject_title} — {p_name}"

    para1 = f"I'm applying for the {job_title} at {job_company} — I noticed you're {clean_detail}, which lines up closely with the kind of full-stack work I've been doing."

    para2 = "Quick context: I joined 5Bix IT Solutions as an intern and was promoted to Lead Frontend Developer within 4 months, and I now lead a team of 3–5 engineers while building full-stack products (React/Next.js frontends, NestJS/Node.js backends, MongoDB/PostgreSQL) across healthtech, fintech, and edtech. Recent work includes a DICOM-based medical imaging platform and a KYC/payments-integrated fintech product."

    para3 = "I've attached my resume — happy to share more detail or walk through any of the projects on a quick call."

    contact_parts = []
    if p_phone:
        contact_parts.append(p_phone)
    if p_linkedin:
        contact_parts.append(p_linkedin)
    if p_github:
        contact_parts.append(p_github)
    
    contact_line = " | ".join(contact_parts)
    sign_off = f"Best, {p_name}\n{contact_line}"

    body = f"{salutation}\n\n{para1}\n\n{para2}\n\n{para3}\n\n{sign_off}"

    return {
        "subject": subject,
        "body": body,
        "company_detail": clean_detail,
        "company_research": company_research_obj
    }

