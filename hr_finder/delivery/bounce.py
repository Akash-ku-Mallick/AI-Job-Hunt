"""Bounce parsing and classification for Delivery Intelligence.

Separates recipient non-existence (5.1.1) from policy blocks (5.7.1)
and sender reputation blocks (5.7.606+).
"""
import email
from email.message import Message
import re
from typing import Any, Dict, Optional

# Classification categories
CATEGORY_UNDELIVERABLE = "undeliverable"            # 5.1.1 / NoSuchUser / Mailbox does not exist
CATEGORY_POLICY_BLOCKED = "policy_blocked"          # 5.7.1 / Tenant transport rule / External restricted
CATEGORY_SENDER_BLOCKED = "sender_blocked"          # 5.7.606-649 / 5.7.708 / Spamhaus / SPF/DKIM fail
CATEGORY_TEMPORARILY_UNAVAILABLE = "temporarily_unavailable" # 4.x.x / Greylisted / Rate limit
CATEGORY_UNKNOWN = "unknown"

# Common patterns for detection
RE_STATUS_CODE = re.compile(r"\b([45]\.\d\.\d+)\b")
RE_ENHANCED_CODE = re.compile(r"\b([45]\d{2}\s+[45]\.\d\.\d+)\b")
RE_STANDARD_CODE = re.compile(r"\b([45]\d{2})\b")
RE_EMAIL = re.compile(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+")

RE_MICROSOFT = re.compile(r"namprd|outlook\.com|Generating server|exchange|office365|protection\.outlook", re.I)
RE_GOOGLE = re.compile(r"google\.com|mx\.google\.com|gmail\.com", re.I)
RE_PROOFPOINT = re.compile(r"pphosted|proofpoint", re.I)
RE_MIMECAST = re.compile(r"mimecast", re.I)


def detect_provider(text: str) -> str:
    """Identify the remote mail system generating or reporting the bounce."""
    if not text:
        return "unknown"
    if RE_MICROSOFT.search(text):
        return "exchange"
    if RE_GOOGLE.search(text):
        return "google"
    if RE_PROOFPOINT.search(text):
        return "proofpoint"
    if RE_MIMECAST.search(text):
        return "mimecast"
    return "unknown"


def classify_bounce(smtp_code: str, diagnostic: str, provider: str = "unknown") -> str:
    """Classify the bounce into one of the canonical delivery intelligence categories."""
    code = (smtp_code or "").strip()
    diag = (diagnostic or "").lower()

    # --- 1. Undeliverable: Mailbox does not exist ---
    if code in ("5.1.1", "5.1.0", "5.1.2", "5.1.3") or code == "550 5.1.1":
        return CATEGORY_UNDELIVERABLE
    if any(k in diag for k in (
        "nosuchuser",
        "user unknown",
        "recipient address rejected",
        "account that you tried to reach does not exist",
        "recipnotfound",
        "user not found",
        "mailbox unavailable",
        "does not exist",
        "invalid recipient",
        "unknown user",
        "no mailbox by that name",
        "recipient not recognized",
        "recipient cannot be reached",
    )):
        return CATEGORY_UNDELIVERABLE

    # --- 2. Policy Blocked: Recipient org / tenant blocks external senders ---
    # 5.7.1 = Delivery not authorized / Sender denied / transport rule
    # 5.7.511 = Access denied, banned sender / restricted group
    if code in ("5.7.1", "5.7.511") or any(k in diag for k in (
        "delivery not authorized",
        "transport rule",
        "tenant policy",
        "external senders are not allowed",
        "restricted to internal senders",
        "blocked by policy",
        "organization policy",
        "recipient transport rule",
        "reject by transport rule",
        "submission rejected by administrator policy",
        "not authorized to send to this recipient",
    )):
        return CATEGORY_POLICY_BLOCKED

    # --- 3. Sender Blocked: Reputation, spam firewall, IP blocklist, SPF/DKIM failure ---
    # Microsoft 365 Defender (5.7.606 to 5.7.649) and Spamhaus (5.7.708)
    if re.search(r"5\.7\.(6\d\d|708|25|26)", code) or any(k in diag for k in (
        "banned sending ip",
        "client host blocked",
        "spamhaus",
        "sender reputation",
        "anti-spam",
        "threat intelligence",
        "blocked by spf",
        "dkim check failed",
        "dmarc policy",
        "access denied, banned sending ip",
        "ip reputation",
        "sender rejected: spam",
    )):
        return CATEGORY_SENDER_BLOCKED

    # --- 4. Temporarily Unavailable: Greylisting, rate limits, mailbox full ---
    if code.startswith("4.") or any(k in diag for k in (
        "greylisted",
        "try again later",
        "rate limit",
        "too many connections",
        "temporary failure",
        "mailbox full",
        "quota exceeded",
        "service unavailable",
        "server busy",
    )):
        return CATEGORY_TEMPORARILY_UNAVAILABLE

    return CATEGORY_UNKNOWN


def extract_recipient_from_text(text: str) -> Optional[str]:
    """Find the failed recipient email mentioned in an NDR text."""
    if not text:
        return None

    # Check for RFC DSN headers first
    m = re.search(r"(?:Final-Recipient|Original-Recipient|X-Failed-Recipients):\s*(?:rfc822;\s*)?([^\s\r\n<>]+@[^\s\r\n<>]+)", text, re.I)
    if m:
        return m.group(1).strip().lower()

    # Check for "Delivery has failed to these recipients or groups:"
    m_recip = re.search(r"(?:failed to these recipients|tried to reach|was sent to)[\s:]*([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)", text, re.I)
    if m_recip:
        return m_recip.group(1).strip().lower()

    # Look for bracketed email addresses in diagnostic lines
    m_diag = re.search(r"<([a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)>", text)
    if m_diag:
        return m_diag.group(1).strip().lower()

    # Generic fallback: first email found that isn't mailer-daemon/postmaster
    for em in RE_EMAIL.findall(text):
        em_lower = em.lower()
        if not any(x in em_lower for x in ("mailer-daemon", "postmaster", "bounce", "google.com", "microsoft.com")):
            return em_lower

    return None


def parse_bounce(raw_input: Any, fallback_recipient: Optional[str] = None) -> Dict[str, Any]:
    """Parse a bounce from a raw MIME message, raw string text, or dict.

    Returns:
        dict with:
            recipient: str
            category: str (undeliverable | policy_blocked | sender_blocked | temporarily_unavailable | unknown)
            smtpCode: str (e.g. "5.1.1", "5.7.1")
            enhancedCode: str (e.g. "550 5.1.1")
            diagnostic: str
            provider: str ("exchange", "google", "proofpoint", "mimecast", "unknown")
            action: str ("failed", "delayed", etc.)
            isMailboxMissing: bool
            isPolicyBlock: bool
            isSenderReputation: bool
    """
    text_content = ""
    recipient = fallback_recipient or ""
    action = "failed"
    smtp_code = ""
    enhanced_code = ""
    diagnostic = ""

    if isinstance(raw_input, Message):
        # RFC 3464 DSN Message handling
        for part in raw_input.walk():
            ctype = part.get_content_type()
            if ctype == "message/delivery-status":
                sub_msg = part.get_payload()
                if isinstance(sub_msg, list):
                    for sub in sub_msg:
                        if isinstance(sub, Message):
                            if "Action" in sub:
                                action = sub["Action"]
                            if "Status" in sub and not smtp_code:
                                smtp_code = sub["Status"]
                            if "Diagnostic-Code" in sub and not diagnostic:
                                diagnostic = sub["Diagnostic-Code"]
                            if "Final-Recipient" in sub and not recipient:
                                m = RE_EMAIL.search(sub["Final-Recipient"])
                                if m:
                                    recipient = m.group(0).lower()
                elif isinstance(sub_msg, str):
                    text_content += "\n" + sub_msg
            elif ctype in ("text/plain", "text/html"):
                payload = part.get_payload(decode=True)
                if payload:
                    try:
                        text_content += "\n" + payload.decode("utf-8", errors="replace")
                    except Exception:
                        pass
    elif isinstance(raw_input, str):
        text_content = raw_input
    elif isinstance(raw_input, dict):
        text_content = str(raw_input.get("bodySnippet") or raw_input.get("body") or "")
        recipient = raw_input.get("recipient") or recipient
        smtp_code = raw_input.get("smtpCode") or raw_input.get("code") or smtp_code
        diagnostic = raw_input.get("diagnostic") or diagnostic

    # Extract recipient if still missing
    if not recipient:
        recipient = extract_recipient_from_text(text_content) or ""

    # Extract status code if missing
    if not smtp_code and text_content:
        # Try enhanced status code first (e.g. 550 5.1.1)
        enh = RE_ENHANCED_CODE.search(text_content)
        if enh:
            enhanced_code = enh.group(1).strip()
            parts = enhanced_code.split()
            if len(parts) > 1:
                smtp_code = parts[1]
        if not smtp_code:
            st = RE_STATUS_CODE.search(text_content)
            if st:
                smtp_code = st.group(1)

    # Extract diagnostic snippet if missing
    if not diagnostic and text_content:
        # Check for "Remote server returned '...'" or "The response from the remote server was: ..."
        m_diag = re.search(r"(?:Remote server returned|response from the remote server was)[\s':]+([^\r\n']+)", text_content, re.I)
        if m_diag:
            diagnostic = m_diag.group(1).strip()
        else:
            # First line containing 5xx error
            for line in text_content.splitlines():
                if any(x in line for x in ("550", "5.1.1", "5.7.1", "5.7.6", "NoSuchUser", "Delivery not authorized")):
                    diagnostic = line.strip()[:300]
                    break

    provider = detect_provider(text_content)
    category = classify_bounce(smtp_code, diagnostic or text_content, provider)

    return {
        "recipient": recipient.lower() if recipient else "",
        "category": category,
        "smtpCode": smtp_code or "5.0.0",
        "enhancedCode": enhanced_code,
        "diagnostic": diagnostic[:500] if diagnostic else "",
        "provider": provider,
        "action": action,
        "isMailboxMissing": category == CATEGORY_UNDELIVERABLE,
        "isPolicyBlock": category == CATEGORY_POLICY_BLOCKED,
        "isSenderReputation": category == CATEGORY_SENDER_BLOCKED,
    }
