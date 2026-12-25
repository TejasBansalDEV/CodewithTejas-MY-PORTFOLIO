"""
Reads a blog link so it can be added to the site without retyping anything.

    GET /api/link?url=https://name.blogspot.com/2026/01/post.html
    GET /api/link?url=https://name.blogspot.com      (also lists recent posts)

Standard library only, so there is nothing to install.
"""

import hashlib
import hmac
import ipaddress
import json
import os
import re
import socket
import ssl
import time
from html import unescape
from html.parser import HTMLParser
from http.client import HTTPSConnection
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urljoin, urlsplit

LIMIT = 3_000_000


class Refused(Exception):
    """A problem worth explaining to whoever pasted the link."""


# ------------------------------------------------------------------- the lock


def signing_key(env):
    """The same key as lib/secret.ts and pkg/desklock."""
    password = env.get("ADMIN_PASSWORD")
    if not password:
        return None
    names = ("SESSION_SECRET", "DBBYTE_API_KEY", "FIREBASE_SERVICE_ACCOUNT", "DATABASE_URL", "POSTGRES_URL")
    secret = next((env[n] for n in names if env.get(n)), "" if env.get("VERCEL") else "local-only")
    return hashlib.sha256(f"desk\n{secret}\n{password}".encode()).digest() if secret else None


def signed_in(cookie_header, env, now=None):
    key = signing_key(env)
    morsel = SimpleCookie(cookie_header or "").get("desk_session")
    parts = morsel.value.split(".") if morsel else []
    if not key or len(parts) != 3 or parts[0] != "admin" or not re.fullmatch(r"[0-9]+", parts[1]):
        return False
    good = hmac.new(key, f"admin.{parts[1]}".encode(), hashlib.sha256).hexdigest()
    return int(parts[1]) > (now or time.time()) and hmac.compare_digest(good.encode(), parts[2].encode())


# --------------------------------------------------------------- fetching pages


def public_address(host):
    """Resolve a host once and refuse anything inside a private network."""
    try:
        found = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except OSError as e:
        raise Refused("That website could not be found.") from e
    for *_, addr in found:
        if not ipaddress.ip_address(addr[0].split("%")[0]).is_global:
            raise Refused("That address is not a public website.")
    return found[0][4][0]


class PinnedHTTPS(HTTPSConnection):
    """Connects to the address that was checked, so DNS cannot change its mind."""

    def __init__(self, host, address):
        super().__init__(host, 443, timeout=7, context=ssl.create_default_context())
        self.address = address

    def connect(self):
        raw = socket.create_connection((self.address, 443), self.timeout)
        self.sock = self._context.wrap_socket(raw, server_hostname=self.host)


def fetch(url, hops=4):
    parts = urlsplit(url)
    if parts.scheme == "http":
        url, parts = "https" + url[4:], parts._replace(scheme="https")
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.port not in (None, 443):
        raise Refused("Paste a normal https:// link.")
    conn = PinnedHTTPS(parts.hostname, public_address(parts.hostname))
    try:
        path = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
        conn.request("GET", path, headers={"User-Agent": "Mozilla/5.0 (compatible; link-preview)", "Accept": "text/html,application/json;q=0.9,*/*;q=0.5"})
        res = conn.getresponse()
        if res.status in (301, 302, 303, 307, 308) and res.getheader("Location"):
            if not hops:
                raise Refused("That link redirects too many times.")
            return fetch(urljoin(url, res.getheader("Location")), hops - 1)
        if res.status != 200:
            raise Refused(f"That page answered with status {res.status}.")
        body = res.read(LIMIT)
        charset = res.headers.get_content_charset() or "utf-8"
        try:
            return url, body.decode(charset, "replace")
        except LookupError:
            return url, body.decode("utf-8", "replace")
    except (OSError, ssl.SSLError) as e:
        raise Refused("That website did not answer.") from e
    finally:
        conn.close()


# ---------------------------------------------------------------- reading pages


class Page(HTMLParser):
    """Collects the bits of a page that describe it."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta, self.title, self.date, self._in_title = {}, "", "", False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            name = (a.get("property") or a.get("name") or a.get("itemprop") or "").lower()
            if name and a.get("content"):
                self.meta.setdefault(name, a["content"].strip())
        elif tag == "title" and not self.title:
            self._in_title = True
        elif tag in ("time", "abbr") and not self.date:
            stamp = a.get("datetime") or (a.get("title") if "published" in (a.get("class") or "") else "")
            if re.match(r"\d{4}-\d\d-\d\d", stamp or ""):
                self.date = stamp

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def squash(text, limit):
    text = re.sub(r"\s+", " ", unescape(text or "")).strip()
    return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0] + "…"


def web_only(url):
    return url if re.match(r"https?://", url or "") else ""


def describe(url, html):
    page = Page()
    page.feed(html)
    m = page.meta
    date = m.get("article:published_time") or m.get("datepublished") or page.date
    return {
        "url": web_only(m.get("og:url")) or url,
        "title": squash(m.get("og:title") or page.title or urlsplit(url).hostname, 140),
        "summary": squash(m.get("og:description") or m.get("description") or m.get("twitter:description"), 240),
        "image": web_only(m.get("og:image") or m.get("twitter:image")),
        "published": date[:10] if re.match(r"\d{4}-\d\d-\d\d", date or "") else "",
    }


def blogger_posts(feed):
    """Turn Blogger's own JSON feed into the same shape as describe()."""
    out = []
    for e in feed.get("feed", {}).get("entry", []):
        link = next((l["href"] for l in e.get("link", []) if l.get("rel") == "alternate"), "")
        if not web_only(link):
            continue
        body = e.get("content", e.get("summary", {})).get("$t", "")
        out.append({
            "url": link.replace("http://", "https://", 1),
            "title": squash(e["title"]["$t"], 140) or "Untitled",
            "summary": squash(re.sub(r"(?s)<(script|style).*?</\1>|<[^>]+>", " ", body), 240),
            "image": web_only(re.sub(r"/s\d+(-c)?/", "/s1600/", e.get("media$thumbnail", {}).get("url", ""))),
            "published": e.get("published", {}).get("$t", "")[:10],
        })
    return out


def read_link(url, get=fetch):
    if not re.match(r"https?://", url):
        url = "https://" + url
    final, html = get(url)
    result = {"link": describe(final, html), "posts": []}
    where = urlsplit(final)
    if where.path in ("", "/") and ("blogger.com" in html or "blogspot.com" in html):
        try:
            _, feed = get(f"https://{where.hostname}/feeds/posts/default?alt=json&max-results=25")
            result["posts"] = blogger_posts(json.loads(feed))
        except (Refused, ValueError, KeyError):
            pass  # not every blog has a feed; the link itself still works
    return result


class handler(BaseHTTPRequestHandler):  # noqa: N801 (Vercel looks for this name)
    def do_GET(self):
        if not signed_in(self.headers.get("Cookie"), os.environ):
            return self.reply(401, {"error": "Please sign in again"})
        url = parse_qs(urlsplit(self.path).query).get("url", [""])[0].strip()
        if not url or len(url) > 2000:
            return self.reply(400, {"error": "Paste a link first."})
        try:
            self.reply(200, read_link(url))
        except Refused as e:
            self.reply(422, {"error": str(e)})

    def reply(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *_):
        pass


if __name__ == "__main__":  # on a laptop: python api/link.py 4102
    import sys
    from http.server import ThreadingHTTPServer

    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), handler).serve_forever()
