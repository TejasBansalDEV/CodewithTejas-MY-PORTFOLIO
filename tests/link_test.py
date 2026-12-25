import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))
import link  # noqa: E402

POST = """<html><head><title>Backup title</title><meta property='og:title' content='My &amp; post'/>
<meta content='A short intro' name='description'/><meta property="og:image" content="https://img.example/a.png">
<meta property="og:url" content="javascript:alert(1)"></head><body><abbr class='published' title='2026-03-04T10:00:00+05:30'>x</abbr>blogspot.com</body></html>"""
FEED = {"feed": {"entry": [
    {"title": {"$t": "First"}, "published": {"$t": "2026-01-02T00:00:00Z"}, "content": {"$t": "<p>Hello <b>there</b></p><script>bad()</script>"},
     "link": [{"rel": "alternate", "href": "http://me.blogspot.com/1.html"}], "media$thumbnail": {"url": "https://b.example/s72-c/x.png"}},
    {"title": {"$t": "Bad"}, "link": [{"rel": "alternate", "href": "javascript:1"}]}]}}


class LinkTest(unittest.TestCase):
    def test_describe(self):
        d = link.describe("https://me.blogspot.com/p.html", POST)
        self.assertEqual(d["title"], "My & post")
        self.assertEqual((d["summary"], d["published"], d["image"]), ("A short intro", "2026-03-04", "https://img.example/a.png"))
        self.assertEqual(d["url"], "https://me.blogspot.com/p.html", "a scripted og:url is ignored")

    def test_blog_home_lists_posts(self):
        def get(url):
            return url, json.dumps(FEED) if "feeds/posts" in url else POST
        out = link.read_link("me.blogspot.com", get)
        self.assertEqual(len(out["posts"]), 1)
        self.assertEqual(out["posts"][0], {"url": "https://me.blogspot.com/1.html", "title": "First", "summary": "Hello there",
                                           "image": "https://b.example/s1600/x.png", "published": "2026-01-02"})

    def test_private_networks_are_refused(self):
        for bad in ("https://127.0.0.1/", "https://localhost/", "https://169.254.169.254/latest", "https://[::1]/", "https://10.0.0.1/",
                    "ftp://example.com", "https://user:pw@example.com/", "https://example.com:8080/"):
            with self.assertRaises(link.Refused, msg=bad):
                link.fetch(bad)

    def test_login_matches_typescript(self):
        env = {"ADMIN_PASSWORD": "correct horse", "SESSION_SECRET": "battery"}
        good = "desk_session=admin.4102444800.50da787d8775d43c194c782c2b45258d3d89afda7696a8fd5ceae2054839cbba"
        self.assertTrue(link.signed_in(good, env))
        self.assertFalse(link.signed_in(good, env, now=4102444801))
        self.assertFalse(link.signed_in(good, {**env, "ADMIN_PASSWORD": "x"}))
        for bad in (None, "", "desk_session=admin.4102444800.é", "desk_session=device" + good[18:]):
            self.assertFalse(link.signed_in(bad, env))
        self.assertIsNone(link.signing_key({"ADMIN_PASSWORD": "x", "VERCEL": "1"}))


if __name__ == "__main__":
    unittest.main()
