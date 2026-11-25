import os
import time
import hashlib
import urllib.parse
import requests
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))


def cloudinary_signed_download_url(public_id: str, fmt: str = "pdf") -> str:
    """
    Signed Cloudinary API download URL. Cloudinary blocks public delivery of PDFs by
    default (the plain resume URL returns 401), but the signed download API does not.
    """
    cloud = os.getenv("CLOUDINARY_CLOUD_NAME")
    key = os.getenv("CLOUDINARY_API_KEY")
    secret = os.getenv("CLOUDINARY_API_SECRET")
    if not (cloud and key and secret and public_id):
        return ""
    params = {"public_id": public_id, "format": fmt, "type": "upload", "timestamp": int(time.time())}
    to_sign = "&".join(f"{k}={params[k]}" for k in sorted(params)) + secret
    params.update(api_key=key, signature=hashlib.sha1(to_sign.encode("utf-8")).hexdigest())
    return f"https://api.cloudinary.com/v1_1/{cloud}/image/download?{urllib.parse.urlencode(params)}"


def download_cloudinary_pdf(public_id: str, fmt: str = "pdf") -> bytes:
    """Downloads the user's resume PDF bytes from Cloudinary via the signed download URL."""
    url = cloudinary_signed_download_url(public_id, fmt)
    if not url:
        raise ValueError("Could not build Cloudinary download URL (missing public_id or credentials).")
    resp = requests.get(url, timeout=30)
    resp.raise_for_status()
    if not resp.content.startswith(b"%PDF-"):
        raise ValueError("Downloaded file from Cloudinary is not a valid PDF.")
    return resp.content
