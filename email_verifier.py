import os
import re
import random
import string
import socket
import smtplib
from datetime import datetime
from functools import lru_cache

try:
    import dns.resolver
except ImportError:
    dns = None

_MX_CACHE = {}
_CATCH_ALL_CACHE = {}

VERIFIER_DOMAIN = "jobhunt-agent.ai"
VERIFIER_EMAIL = f"verifier@{VERIFIER_DOMAIN}"

def get_mx_records(domain):
    """
    Queries DNS MX records for a domain, sorted by priority (lowest preference first).
    """
    if not domain or not isinstance(domain, str):
        return []
        
    domain_clean = domain.strip().lower()
    if domain_clean in _MX_CACHE:
        return _MX_CACHE[domain_clean]
        
    mx_hosts = []
    if dns:
        try:
            resolver = dns.resolver.Resolver()
            resolver.lifetime = 1.0
            resolver.timeout = 1.0
            answers = resolver.resolve(domain_clean, 'MX')
            # Sort answers by preference (priority)
            sorted_answers = sorted(answers, key=lambda r: r.preference)
            for rdata in sorted_answers:
                host_str = str(rdata.exchange).rstrip('.')
                if host_str:
                    mx_hosts.append(host_str)
        except Exception as err:
            pass
            
    _MX_CACHE[domain_clean] = mx_hosts
    return mx_hosts

def _text(msg):
    """smtplib replies are bytes: decode them instead of showing b'...'."""
    if isinstance(msg, bytes):
        return msg.decode("utf-8", errors="replace").strip()
    return str(msg or "").strip()


def smtp_tickle(email, mx_host, timeout=2.0):
    """
    Performs silent SMTP handshake ("SMTP Tickling"):
    1. Connects to MX host on port 25 (or port 587 fallback).
    2. HELO -> MAIL FROM -> RCPT TO.
    3. Reads server response (250 OK vs 550 User Unknown vs 451 Greylisted).
    4. SILENT QUIT: Closes connection before sending any message body.
    """
    if not email or not mx_host:
        return 0, "No email or MX host provided"
        
    try:
        # Create SMTP connection
        server = smtplib.SMTP(timeout=timeout)
        code, msg = server.connect(mx_host, 25)
        if code >= 400:
            # Try port 587 if port 25 fails
            try:
                code, msg = server.connect(mx_host, 587)
            except Exception:
                pass
                
        if code >= 400:
            return code, _text(msg)
            
        server.helo(VERIFIER_DOMAIN)
        
        # Initiate MAIL FROM
        code_from, _ = server.mail(VERIFIER_EMAIL)
        if code_from >= 400:
            server.quit()
            return code_from, "MAIL FROM refused"
            
        # Perform RCPT TO tickle
        code_rcpt, resp_msg = server.rcpt(email)
        
        # SILENT QUIT: Never send DATA or message body
        try:
            server.quit()
        except Exception:
            try:
                server.close()
            except Exception:
                pass
                
        resp_str = _text(resp_msg) if isinstance(resp_msg, (str, bytes)) else ""
        return code_rcpt, resp_str
        
    except (socket.timeout, TimeoutError):
        return 451, "Connection timed out"
    except (socket.error, smtplib.SMTPException) as e:
        return 500, f"SMTP Socket Error: {str(e)}"
    except Exception as e:
        return 500, f"Error: {str(e)}"

def is_catch_all_domain(domain, mx_host):
    """
    Determines if domain mail server is Catch-All (Accept-All) by sending a canary ping
    to a randomized non-existent email address (e.g. fakemail_canary_x987y654@domain.com).
    """
    if not domain or not mx_host:
        return False
        
    domain_clean = domain.strip().lower()
    if domain_clean in _CATCH_ALL_CACHE:
        return _CATCH_ALL_CACHE[domain_clean]
        
    random_str = ''.join(random.choices(string.ascii_lowercase + string.digits, k=10))
    canary_email = f"fakemail_canary_{random_str}@{domain_clean}"
    
    code, _ = smtp_tickle(canary_email, mx_host, timeout=2.0)
    # If server replies 250 or 251 to the randomized fake email, it is a Catch-All server
    is_catch_all = (code in (250, 251))
    
    _CATCH_ALL_CACHE[domain_clean] = is_catch_all
    return is_catch_all

def calculate_confidence_score(first_name, last_name, candidate_email, pattern_type, is_catch_all, smtp_code):
    """
    Computes a granular AI Confidence Score (0-100%) based on pattern popularity,
    SMTP response code, and catch-all status.
    """
    score = 0
    
    # 1. Base Score from Pattern Rank
    if pattern_type == "first.last":
        score += 35
    elif pattern_type == "first":
        score += 25
    elif pattern_type == "f.last":
        score += 20
    elif pattern_type == "first.l":
        score += 15
    elif pattern_type == "firstlast":
        score += 10
    else:
        score += 5
        
    # 2. Add MX/Website Base Health
    score += 15
    
    # 3. SMTP Tickle Result Impact
    if smtp_code in (250, 251):
        if is_catch_all:
            # On Catch-All servers, max out confidence around 70-80%
            score += 30
            score = min(score, 78)
        else:
            # Direct 250 OK on non-catch-all is 95-100% verified deliverable
            score += 50
            score = min(score, 98)
    elif smtp_code in (550, 551, 552, 553, 501):
        # Explicit user unknown = 0% confidence
        score = 0
    elif smtp_code in (421, 450, 451, 452):
        # Greylisting / temp error
        score += 10
        score = min(score, 65)
    else:
        # Connection failure or default heuristic
        score += 15
        score = min(score, 60)
        
    return score

def generate_ranked_permutations(first_name, last_name, domain):
    """
    Generates structured email candidate permutations ranked by corporate schema popularity.
    """
    if not first_name or not domain:
        return []
        
    fn = re.sub(r'[^a-zA-Z]', '', first_name.lower())
    ln = re.sub(r'[^a-zA-Z]', '', last_name.lower()) if last_name else ""
    dom = domain.strip().lower()
    
    candidates = []
    if fn and ln:
        candidates.append({"email": f"{fn}.{ln}@{dom}", "pattern": "first.last"})
        candidates.append({"email": f"{fn}@{dom}", "pattern": "first"})
        candidates.append({"email": f"{fn[0]}{ln}@{dom}", "pattern": "f.last"})
        candidates.append({"email": f"{fn}.{ln[0]}@{dom}", "pattern": "first.l"})
        candidates.append({"email": f"{fn}{ln}@{dom}", "pattern": "firstlast"})
    elif fn:
        candidates.append({"email": f"{fn}@{dom}", "pattern": "first"})
        
    return candidates

def verify_and_rank_hr_emails(first_name, last_name, company_name, domain):
    """
    Full Apollo-Grade Email Verification Pipeline:
    1. Resolves DNS MX records.
    2. Runs Canary Ping to check for Catch-All server.
    3. Runs SMTP Tickling against candidates.
    4. Computes AI Confidence Score & Returns top verified email with metadata.
    """
    if not domain or not first_name:
        return {
            "proEmail": "",
            "emailConfidence": 0,
            "verificationStatus": "undeliverable",
            "isCatchAll": False,
            "smtpStatus": "No domain or first name provided",
            "mxHost": "",
            "verifiedAt": datetime.utcnow().isoformat()
        }
        
    mx_hosts = get_mx_records(domain)
    if not mx_hosts:
        return {
            "proEmail": f"{re.sub(r'[^a-zA-Z]', '', first_name.lower())}@{domain}",
            "emailConfidence": 20,
            "verificationStatus": "undeliverable",
            "isCatchAll": False,
            "smtpStatus": "No MX records found for domain",
            "mxHost": "",
            "verifiedAt": datetime.utcnow().isoformat()
        }
        
    primary_mx = mx_hosts[0]
    is_catch_all = is_catch_all_domain(domain, primary_mx)
    candidates = generate_ranked_permutations(first_name, last_name, domain)
    
    if not candidates:
        return {
            "proEmail": f"{first_name}@{domain}",
            "emailConfidence": 40,
            "verificationStatus": "risky",
            "isCatchAll": is_catch_all,
            "smtpStatus": "No candidate patterns generated",
            "mxHost": primary_mx,
            "verifiedAt": datetime.utcnow().isoformat()
        }

    # Catch-All Fast Shortcut: Server accepts all emails, so pick top pattern instantly!
    if is_catch_all:
        top_cand = candidates[0]
        score = calculate_confidence_score(first_name, last_name, top_cand["email"], top_cand["pattern"], True, 250)
        return {
            "proEmail": top_cand["email"],
            "emailConfidence": score,
            "verificationStatus": "catch_all",
            "isCatchAll": True,
            "smtpStatus": "250 Catch-All Server",
            "mxHost": primary_mx,
            "verifiedAt": datetime.utcnow().isoformat()
        }

    best_candidate = None
    highest_score = -1
    
    for cand in candidates:
        email_cand = cand["email"]
        pattern = cand["pattern"]
        
        smtp_code, response_msg = smtp_tickle(email_cand, primary_mx, timeout=2.0)
        score = calculate_confidence_score(first_name, last_name, email_cand, pattern, is_catch_all, smtp_code)
        
        status_label = "undeliverable"
        if smtp_code in (250, 251):
            status_label = "deliverable"
        elif smtp_code in (421, 450, 451, 452):
            status_label = "risky"
            
        cand_meta = {
            "proEmail": email_cand,
            "emailConfidence": score,
            "verificationStatus": status_label,
            "isCatchAll": is_catch_all,
            "smtpStatus": f"{smtp_code} {response_msg}".strip(),
            "mxHost": primary_mx,
            "verifiedAt": datetime.utcnow().isoformat()
        }
        
        if score > highest_score:
            highest_score = score
            best_candidate = cand_meta
            
        # If we got a 250 OK on a non-catch-all server, we found an exact match!
        if smtp_code in (250, 251):
            break
            
    if best_candidate:
        return best_candidate
        
    first_cand = candidates[0]["email"]
    return {
        "proEmail": first_cand,
        "emailConfidence": 40,
        "verificationStatus": "risky",
        "isCatchAll": is_catch_all,
        "smtpStatus": "Default prediction",
        "mxHost": primary_mx,
        "verifiedAt": datetime.utcnow().isoformat()
    }

if __name__ == "__main__":
    test_domain = "stripe.com"
    print(f"Testing DNS MX Lookup for {test_domain}...")
    mx_list = get_mx_records(test_domain)
    print(f"MX Hosts: {mx_list}")
    
    if mx_list:
        print(f"Testing Catch-All Canary Ping for {test_domain}...")
        catch_all = is_catch_all_domain(test_domain, mx_list[0])
        print(f"Is Catch-All: {catch_all}")
        
        print("\nTesting Full HR Email Verification...")
        result = verify_and_rank_hr_emails("Jane", "Doe", "Stripe", test_domain)
        print(f"Verification Result:\n{result}")
