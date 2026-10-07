"""Email transport: builds threaded MIME messages, sends them by SMTP and reads mail by IMAP.

Threading: every message gets a Message-ID we generate (stored before sending, so a crash can be reconciled by
searching the Sent folder for it). Follow-ups and replies carry In-Reply-To / References and a "Re:" subject,
which is what Gmail, Outlook and most clients use to keep one conversation.
"""
import email
import imaplib
import logging
import re
import smtplib
from datetime import datetime, timedelta, timezone
from email.header import decode_header, make_header
from email.message import EmailMessage
from email.utils import getaddresses, make_msgid, parsedate_to_datetime

log = logging.getLogger("campaigns")

MSGID_RE = re.compile(r"<[^<>\s]+@[^<>\s]+>")


def new_message_id(sender_email):
    domain = (sender_email or "localhost").split("@")[-1] or "localhost"
    return make_msgid(idstring="jh", domain=domain)


def reply_subject(subject):
    subject = (subject or "").strip()
    return subject if re.match(r"^\s*re\s*:", subject, flags=re.I) else f"Re: {subject}"


def build_message(sender_email, sender_name, to_email, subject, body, message_id, in_reply_to=None,
                  references=None, attachment=None):
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{sender_name} <{sender_email}>" if sender_name else sender_email
    msg["To"] = to_email
    msg["Message-ID"] = message_id
    msg["Date"] = email.utils.formatdate(localtime=False)
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
    refs = [r for r in (references or []) if r]
    if refs:
        msg["References"] = " ".join(refs[-20:])  # long chains get trimmed by servers anyway
    msg.set_content(body)
    if attachment:
        msg.add_attachment(attachment[1], maintype="application", subtype="pdf", filename=attachment[0])
    return msg


class PermanentSendError(Exception):
    """The server refused the recipient (do not retry; treat as a bounce)."""


def smtp_send(cfg, msg):
    port = int(cfg.get("port") or 587)
    smtp_cls = smtplib.SMTP_SSL if port == 465 else smtplib.SMTP
    try:
        with smtp_cls(cfg["host"], port, timeout=30) as server:
            if port != 465:
                server.starttls()
            server.login(cfg["email"], cfg["password"])
            server.send_message(msg)
    except smtplib.SMTPRecipientsRefused as e:
        raise PermanentSendError(f"Recipient refused: {e.recipients}") from e


# --- parsing --------------------------------------------------------------------------------------------

def _decode(value):
    if not value:
        return ""
    try:
        return str(make_header(decode_header(value)))
    except Exception:
        return str(value)


def _text_body(msg):
    """Plain-text body (HTML stripped as a fallback)."""
    plain, html = None, None
    parts = msg.walk() if msg.is_multipart() else [msg]
    for part in parts:
        if part.get_content_maintype() == "multipart" or part.get("Content-Disposition", "").startswith("attachment"):
            continue
        ctype = part.get_content_type()
        try:
            payload = part.get_payload(decode=True)
            text = payload.decode(part.get_content_charset() or "utf-8", errors="replace") if payload else ""
        except Exception:
            text = ""
        if ctype == "text/plain" and plain is None:
            plain = text
        elif ctype == "text/html" and html is None:
            html = text
    if plain is not None:
        return plain
    if html:
        text = re.sub(r"(?is)<(script|style).*?</\1>", "", html)
        text = re.sub(r"(?i)<br\s*/?>|</p>", "\n", text)
        return re.sub(r"<[^>]+>", "", text)
    return ""


QUOTE_MARKERS = (
    re.compile(r"^On .{5,200}wrote:\s*$", re.M),
    re.compile(r"^-{2,}\s*Original Message\s*-{2,}", re.M | re.I),
    re.compile(r"^From: .+$\n^(Sent|Date): ", re.M),
    re.compile(r"^_{10,}$", re.M),
)


def strip_quoted(text):
    """The new part of a reply: cuts at 'On ... wrote:' / 'Original Message' and drops '>' lines."""
    text = (text or "").replace("\r\n", "\n")
    cut = len(text)
    for pat in QUOTE_MARKERS:
        m = pat.search(text)
        if m:
            cut = min(cut, m.start())
    lines = [ln for ln in text[:cut].split("\n") if not ln.lstrip().startswith(">")]
    return "\n".join(lines).strip()


def parse_message(raw_bytes):
    msg = email.message_from_bytes(raw_bytes)
    from_name, from_addr = (getaddresses([msg.get("From", "")]) or [("", "")])[0]
    try:
        date = parsedate_to_datetime(msg.get("Date"))
        date = date.astimezone(timezone.utc).replace(tzinfo=None) if date.tzinfo else date
    except Exception:
        date = None
    body = _text_body(msg)
    refs = MSGID_RE.findall(msg.get("References", "") or "")
    in_reply_to = (MSGID_RE.findall(msg.get("In-Reply-To", "") or "") or [None])[0]
    # Bounce reports (DSN) carry the original message's headers in the body / an attached part
    embedded_ids = []
    if msg.get_content_type() == "multipart/report" or re.search(r"mailer-daemon|postmaster", from_addr or "", re.I):
        raw_text = raw_bytes.decode("utf-8", errors="replace")
        embedded_ids = [m for m in re.findall(r"(?im)^Message-ID:\s*(<[^>]+>)", raw_text)]
    return {
        "rfcMessageId": (MSGID_RE.findall(msg.get("Message-ID", "") or "") or [None])[0],
        "inReplyTo": in_reply_to,
        "references": refs,
        "embeddedIds": embedded_ids,
        "fromName": _decode(from_name),
        "from": (from_addr or "").lower(),
        "to": [a.lower() for _, a in getaddresses([msg.get("To", "")]) if a],
        "subject": _decode(msg.get("Subject", "")),
        "date": date,
        "bodyText": body[:20000],
        "newText": strip_quoted(body)[:5000],
        "autoSubmitted": (msg.get("Auto-Submitted") or "").lower(),
        "headers": {k: _decode(msg.get(k)) for k in ("X-Autoreply", "X-Autorespond", "Precedence",
                                                     "X-Failed-Recipients", "Content-Type") if msg.get(k)},
        "isReport": msg.get_content_type() == "multipart/report",
    }


# --- IMAP -----------------------------------------------------------------------------------------------

class Imap:
    """A small IMAP client: INBOX sync by UID and a Sent-folder lookup by Message-ID."""

    def __init__(self, host, port, user, password, timeout=30):
        self.conn = imaplib.IMAP4_SSL(host, port, timeout=timeout)
        self.conn.login(user, password)
        self.host = host

    def close(self):
        try:
            self.conn.logout()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    def select(self, folder="INBOX", readonly=True):
        typ, data = self.conn.select(_quote(folder), readonly=readonly)
        if typ != "OK":
            raise RuntimeError(f"Cannot open {folder}: {data}")
        typ, resp = self.conn.response("UIDVALIDITY")
        uidvalidity = int(resp[0]) if resp and resp[0] else 0
        return uidvalidity

    def uids_after(self, last_uid, since_days=3):
        if last_uid:
            typ, data = self.conn.uid("search", None, f"UID {int(last_uid) + 1}:*")
        else:
            since = (datetime.utcnow() - timedelta(days=since_days)).strftime("%d-%b-%Y")
            typ, data = self.conn.uid("search", None, f"SINCE {since}")
        uids = [int(x) for x in (data[0] or b"").split()] if typ == "OK" else []
        return sorted(u for u in uids if u > int(last_uid or 0))

    def fetch(self, uid):
        typ, data = self.conn.uid("fetch", str(uid), "(BODY.PEEK[])")
        for part in data or []:
            if isinstance(part, tuple) and len(part) >= 2:
                return part[1]
        return None

    def special_folder(self, flag="\\Sent"):
        typ, data = self.conn.list()
        for line in data or []:
            text = line.decode("utf-8", errors="replace") if isinstance(line, bytes) else str(line)
            if flag.lower() in text.lower():
                m = re.search(r'"([^"]+)"\s*$', text) or re.search(r"\s(\S+)\s*$", text)
                if m:
                    return m.group(1)
        return None

    def find_by_message_id(self, message_id, folder=None):
        """True when a message with this Message-ID exists in the folder (default: the Sent folder)."""
        folder = folder or self.special_folder("\\Sent") or "Sent"
        self.select(folder)
        typ, data = self.conn.uid("search", None, "HEADER", "Message-ID", message_id)
        return typ == "OK" and bool((data[0] or b"").split())

    def append(self, folder, raw_bytes, flags=""):
        """Adds a message to a folder (used by the end-to-end test harness to simulate an inbound reply)."""
        return self.conn.append(_quote(folder), flags, imaplib.Time2Internaldate(datetime.now().timestamp()), raw_bytes)


def _quote(folder):
    return folder if folder.startswith('"') else f'"{folder}"'
