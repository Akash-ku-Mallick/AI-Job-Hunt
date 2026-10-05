"""SMTP verification (pass 3 only). Thin layer over email_verifier with honest result classification."""
import random
import re
import string
import time

from . import contacts as C

PROBE_TIMEOUT = 6.0
MX_TIMEOUT = 2.0        # per nameserver
MX_LIFETIME = 4.0       # whole MX lookup
MX_CACHE_TTL = 3600.0
STATUS_FOR_LABEL = {"verified": "deliverable", "invalid": "undeliverable"}
BLOCKED_EVIDENCE = "mail server refuses checks from this network"
# Hosted mail filters that reject RCPT probes from residential / unknown IPs.
PROVIDERS = (("Outlook / Microsoft 365", re.compile(r"outlook\.com|protection\.outlook|microsoft", re.I)),
             ("Mimecast", re.compile(r"mimecast", re.I)),
             ("Proofpoint", re.compile(r"pphosted|proofpoint|ppe-hosted", re.I)),
             ("Barracuda", re.compile(r"barracuda", re.I)))

_blocked_providers = {}  # provider -> the reply that blocked us (process memory: no second probe to that provider)
_mx_cache = {}           # domain -> (monotonic ts, [hosts]); definite DNS answers only


def reset_state():
    _blocked_providers.clear()
    _mx_cache.clear()


def _mx(domain):
    """
    MX hosts of the domain, best first. [] only when DNS says there is no MX (NXDOMAIN, no MX answer, null MX).
    A timeout, no working nameserver or any other DNS error raises (-> unverifiable) and is not cached.
    (email_verifier.get_mx_records turns those errors into [] -> invalid, cached for the whole process.)
    """
    d = (domain or "").strip().lower().rstrip(".")
    if not d:
        return []
    hit = _mx_cache.get(d)
    if hit and time.monotonic() - hit[0] < MX_CACHE_TTL:
        return list(hit[1])
    try:
        import dns.resolver
    except ImportError:  # dnspython is a dependency; keep the old lookup if it is missing anyway
        import email_verifier
        return email_verifier.get_mx_records(d)
    resolver = dns.resolver.Resolver()
    resolver.timeout, resolver.lifetime = MX_TIMEOUT, MX_LIFETIME
    try:
        answers = resolver.resolve(d, "MX")
        hosts = [h for h in (str(r.exchange).rstrip(".") for r in sorted(answers, key=lambda r: r.preference)) if h]
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        hosts = []
    _mx_cache[d] = (time.monotonic(), hosts)
    return list(hosts)


def _probe(email, mx_host):
    import email_verifier
    return email_verifier.smtp_tickle(email, mx_host, timeout=PROBE_TIMEOUT)


def _catch_all(domain, mx_host):
    """Probe a random address. -> (code, message). Tests may return a bool instead (True = catch-all)."""
    canary = "fakemail_canary_" + "".join(random.choices(string.ascii_lowercase + string.digits, k=10))
    return _probe(f"{canary}@{domain}", mx_host)


def has_mx(domain):
    try:
        return bool(_mx(domain))
    except Exception:  # noqa: BLE001
        return False


def provider_of(mx_host):
    return next((name for name, rx in PROVIDERS if rx.search(mx_host or "")), None)


def _result(email, label, smtp_status, mx_host="", catch_all=False, evidence=None, probes=0):
    status = "catch_all" if catch_all else STATUS_FOR_LABEL.get(label, "unknown")
    return {"email": email, "label": label, "verificationStatus": status, "isCatchAll": bool(catch_all),
            "smtpStatus": smtp_status, "mxHost": mx_host, "verifiedAt": C.utcnow().isoformat(),
            "evidence": evidence, "probes": probes}


def _blocked(email, smtp, mx, probes):
    provider = provider_of(mx)
    if provider:
        _blocked_providers[provider] = smtp
    why = BLOCKED_EVIDENCE + (f" ({provider})" if provider else "")
    return _result(email, "unverifiable", smtp, mx, evidence=why, probes=probes)


def check_address(email):
    """One address -> {email, label (verified|invalid|unverifiable), verificationStatus, isCatchAll, smtpStatus, ...}."""
    return verify_candidates([email])[0]


def verify_candidates(emails):
    """
    Probe addresses of ONE domain in order, stopping at the first the server accepts.
    -> (best_result, attempts). `best["probes"]` counts RCPT probes of real candidates only: the catch-all
    canary is not part of the candidate budget, and when the canary itself is refused (blocked IP) no
    candidate is probed at all.
      catch-all            -> unverifiable, "250 Catch-All Server"
      provider/IP block    -> unverifiable, evidence "mail server refuses checks from this network"
      canary unanswered    -> unverifiable, evidence "mail server did not answer"
      DNS gave no answer   -> unverifiable, evidence "MX lookup failed" (no MX at all -> invalid)
    """
    emails = [e for e in emails if e and "@" in e]
    if not emails:
        return _result("", "invalid", "No address to verify"), []
    domain = C.email_domain(emails[0])
    try:
        mx_hosts = _mx(domain)
    except Exception as e:  # noqa: BLE001
        return _result(emails[0], "unverifiable", f"MX lookup failed: {e}", evidence="MX lookup failed"), []
    if not mx_hosts:
        return _result(emails[0], "invalid", "No MX records found for domain"), []
    mx = mx_hosts[0]
    provider = provider_of(mx)
    if provider and provider in _blocked_providers:  # this network was already refused by the provider
        return _result(emails[0], "unverifiable", _blocked_providers[provider], mx,
                       evidence=f"{BLOCKED_EVIDENCE} ({provider}; not probed again)"), []

    try:
        canary = _catch_all(domain, mx)
    except Exception as e:  # noqa: BLE001
        canary = (0, f"probe failed: {e}")
    if isinstance(canary, tuple):
        code, msg = canary
        kind = C.classify_smtp(code, msg)
        smtp = f"{code} {msg}".strip()[:300]
        if kind == "deliverable":
            return _result(emails[0], "unverifiable", "250 Catch-All Server", mx, catch_all=True,
                           evidence="mail server accepts every address (catch-all)"), []
        if kind == "blocked":
            return _blocked(emails[0], smtp, mx, 0), []
        if kind == "unknown":
            return _result(emails[0], "unverifiable", smtp, mx, evidence="mail server did not answer the check"), []
        # kind == "invalid": the random address was rejected, so the server tells real from fake
    elif canary:
        return _result(emails[0], "unverifiable", "250 Catch-All Server", mx, catch_all=True,
                       evidence="mail server accepts every address (catch-all)"), []

    attempts = []
    for e in emails:
        try:
            code, msg = _probe(e, mx)
        except Exception as err:  # noqa: BLE001
            code, msg = 0, f"probe failed: {err}"
        kind = C.classify_smtp(code, msg)
        smtp = f"{code} {msg}".strip()[:300]
        if kind == "deliverable":
            res = _result(e, "verified", smtp, mx, probes=len(attempts) + 1)
            attempts.append(res)
            return res, attempts
        if kind == "invalid":
            attempts.append(_result(e, "invalid", smtp, mx))
            continue
        # blocked / greylisted / no answer: further probes would get the same reply. The best address is this one
        # (not judged), never an earlier candidate the server already rejected.
        attempts.append(_result(e, "unverifiable", smtp, mx))
        if kind == "blocked":
            return _blocked(e, smtp, mx, len(attempts)), attempts
        return _result(e, "unverifiable", smtp, mx, evidence="mail server did not answer the check",
                       probes=len(attempts)), attempts
    return _result(emails[0], "invalid", attempts[0]["smtpStatus"] if attempts else "rejected", mx,
                   probes=len(attempts)), attempts


def pattern_support(best, patterns, first, last):
    """
    An address the server would not judge is still `likely` when it follows a pattern seen on at least two
    real addresses at that domain. -> (label, evidence) or (None, None).
    """
    if not best or best.get("label") != "unverifiable" or not best.get("email"):
        return None, None
    p = C.derive_pattern(first, last, best["email"])
    row = next((x for x in patterns or [] if x.get("pattern") == p), None) if p else None
    if row and int(row.get("count") or 0) >= 2:
        return "likely", (f"not confirmed by the mail server, but {row['count']} known addresses at "
                          f"{C.email_domain(best['email'])} use the pattern {p}")
    return None, None
