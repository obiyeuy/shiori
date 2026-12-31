#!/usr/bin/env python3
"""Unit and HTTP tests for clipping_importer.py."""

from __future__ import annotations

import copy
import hashlib
import http.client
import io
import os
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from unittest import mock
import json
import struct
import subprocess
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import clipping_importer as ci


def make_tiny_png() -> bytes:
    # Minimal valid 1x1 PNG
    import zlib

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    idat = zlib.compress(b"\x00\xff\x00\x00")
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def init_bare_repo(tmp: Path) -> Path:
    bare = tmp / "content.git"
    seed = tmp / "seed"
    subprocess.run(["git", "init", "--bare", "-b", "main", str(bare)], check=True, capture_output=True)
    subprocess.run(["git", "clone", str(bare), str(seed)], check=True, capture_output=True)
    (seed / "clippings").mkdir(parents=True, exist_ok=True)
    (seed / "clippings" / ".gitkeep").write_text("", "utf-8")
    env = {
        "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
        "GIT_AUTHOR_NAME": "Test",
        "GIT_AUTHOR_EMAIL": "t@example.com",
        "GIT_COMMITTER_NAME": "Test",
        "GIT_COMMITTER_EMAIL": "t@example.com",
    }
    subprocess.run(["git", "add", "."], cwd=seed, check=True, env=env, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=seed, check=True, env=env, capture_output=True)
    subprocess.run(["git", "push", "origin", "main"], cwd=seed, check=True, env=env, capture_output=True)
    return bare


class ClippingImporterTests(unittest.TestCase):
    def test_detect_bitmap_ext(self) -> None:
        self.assertEqual(ci.detect_bitmap_ext(make_tiny_png()), ".png")
        self.assertEqual(ci.detect_bitmap_ext(b"\xff\xd8\xff\xe0" + b"\x00" * 20), ".jpg")
        self.assertEqual(ci.detect_bitmap_ext(b"RIFF\x10\x00\x00\x00WEBP" + b"\x00" * 10), ".webp")
        self.assertIsNone(ci.detect_bitmap_ext(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"))
        self.assertIsNone(ci.detect_bitmap_ext(b"not an image"))

    def test_canonical_url(self) -> None:
        self.assertEqual(
            ci.canonical_url("https://linux.do/t/some-slug/12345/1"),
            "https://linux.do/t/topic/12345",
        )
        self.assertEqual(
            ci.canonical_url("https://linux.do/t/some-slug/12345/8"),
            "https://linux.do/t/topic/12345/8",
        )
        self.assertEqual(
            ci.canonical_url("https://Example.COM/a?utm_source=x&id=1#frag"),
            "https://example.com/a?id=1",
        )

    def test_html_to_markdown_discourse(self) -> None:
        html = (
            '<h2>小节标题</h2>'
            '<p>你好 <strong>世界</strong> <img class="emoji" alt=":thumbsup:"></p>'
            '<div class="lightbox-wrapper">'
            '<a class="lightbox" href="https://linux.do/uploads/orig.png">'
            '<img src="https://linux.do/uploads/thumb.png" alt="示意图">'
            '<div class="meta">100x100 10 KB</div>'
            '</a></div>'
            '<aside class="quote"><blockquote><p>引用段落</p></blockquote></aside>'
            '<pre><code class="lang-python">print("hi")\n</code></pre>'
        )
        md = ci.convert_html_to_markdown(
            html,
            "https://linux.do/t/topic/100/1",
            lambda src, alt: f"![{alt}](assets/abc.png)" if "orig.png" in src else f"![{alt}]({src})",
        )
        self.assertIn("### 小节标题", md)
        self.assertIn("**世界**", md)
        self.assertIn("👍", md)
        self.assertIn("![示意图](assets/abc.png)", md)
        self.assertNotIn("100x100", md)
        self.assertIn("> 引用段落", md)
        self.assertIn('```python\nprint("hi")\n```', md)

    def test_http_end_to_end_ping_upload_import_and_dedup(self) -> None:
        token = "clip_" + "a" * 64
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        png = make_tiny_png()

        verification_root = Path(__file__).resolve().parents[2] / ".local" / "verification"
        verification_root.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="clipping-tests-", dir=verification_root) as td:
            tmp = Path(td)
            bare = init_bare_repo(tmp)
            uploads = ci.UploadStore(tmp / "uploads")
            publisher = ci.GitContentPublisher(
                bare_repo=bare,
                worktree=tmp / "worktree",
                lock_file=tmp / "importer.lock",
                require_deploy_marker=False,
            )
            handler = ci.create_handler([token_hash], uploads, publisher, fallback_fetcher=None)
            server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
            port = server.server_address[1]
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f"http://127.0.0.1:{port}"
            try:
                # 1. Unauthorized fails with 401
                req = urllib.request.Request(
                    f"{base}/api/clippings/import",
                    data=json.dumps({"action": "ping"}).encode(),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(req)
                self.assertEqual(ctx.exception.code, 401)

                # 2. Ping succeeds
                req = urllib.request.Request(
                    f"{base}/api/clippings/import",
                    data=json.dumps({"action": "ping"}).encode(),
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    body = json.loads(resp.read().decode())
                    self.assertTrue(body["ok"])
                    self.assertEqual(body["format"], 1)

                # 3. Upload image
                img_src = "https://linux.do/uploads/default/original/pic.png"
                qs = urllib.parse.urlencode({"source": img_src, "name": "pic.png"})
                req = urllib.request.Request(
                    f"{base}/api/clippings/import?{qs}",
                    data=png,
                    headers={"Content-Type": "application/octet-stream", "Authorization": f"Bearer {token}"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    uploaded = json.loads(resp.read().decode())
                    self.assertRegex(uploaded["id"], ci.UUID_RE)

                # 4. Import post
                payload = {
                    "format": 1,
                    "url": "https://linux.do/t/topic/998877",
                    "title": "测试帖子标题",
                    "author": "alice",
                    "mode": "author",
                    "selection": [],
                    "posts": [
                        {
                            "number": 1,
                            "author": "alice",
                            "name": "Alice",
                            "createdAt": "2026-12-25T10:00:00.000Z",
                            "updatedAt": "2026-12-25T10:05:00.000Z",
                            "html": f'<p>主楼正文</p><p><img src="{img_src}" alt="图1"></p>',
                            "url": "https://linux.do/t/topic/998877/1",
                        },
                        {
                            "number": 3,
                            "author": "alice",
                            "name": "Alice",
                            "createdAt": "2026-12-25T10:10:00.000Z",
                            "updatedAt": None,
                            "html": "<p>作者补充回复</p>",
                            "url": "https://linux.do/t/topic/998877/3",
                        },
                    ],
                    "totalPosts": 5,
                    "fetchedAt": "2026-12-25T12:00:00.000Z",
                    "warnings": [],
                    "incomplete": False,
                    "collection": "",
                    "tags": ["测试", "LinuxDo"],
                    "uploads": [uploaded["id"]],
                }
                req = urllib.request.Request(
                    f"{base}/api/clippings/import",
                    data=json.dumps(payload).encode(),
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    result = json.loads(resp.read().decode())
                    self.assertEqual(result["href"], "/clippings/linux-do-998877")
                    self.assertFalse(result["duplicate"])
                    self.assertFalse(result["unchanged"])
                    self.assertFalse(result["partial"])
                    self.assertEqual(result["posts"], 2)
                    self.assertEqual(result["images"]["saved"], 1)
                    self.assertEqual(result["images"]["total"], 1)

                # Verify committed markdown and strict frontmatter keys
                md = (tmp / "worktree" / "clippings" / "linux-do-998877" / "index.md").read_text("utf-8")
                attrs = ci.parse_existing_frontmatter(md)
                self.assertEqual(
                    set(attrs.keys()),
                    {"title", "sourceUrl", "canonicalUrl", "author", "date", "collection", "tags", "archived", "mode", "notes"},
                )
                self.assertIn("## 主楼", md)
                self.assertIn("## 第 3 楼", md)
                self.assertIn("![图1](assets/", md)

                # 5. Re-upload image and re-submit identical content -> duplicate & unchanged
                req = urllib.request.Request(
                    f"{base}/api/clippings/import?{qs}",
                    data=png,
                    headers={"Content-Type": "application/octet-stream", "Authorization": f"Bearer {token}"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    uploaded2 = json.loads(resp.read().decode())
                payload["uploads"] = [uploaded2["id"]]
                payload["fetchedAt"] = "2026-12-25T12:05:00.000Z"
                req = urllib.request.Request(
                    f"{base}/api/clippings/import",
                    data=json.dumps(payload).encode(),
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
                    method="POST",
                )
                with urllib.request.urlopen(req) as resp:
                    result2 = json.loads(resp.read().decode())
                    self.assertTrue(result2["duplicate"])
                    self.assertTrue(result2["unchanged"])
            finally:
                server.shutdown()
                server.server_close()



TOKEN = 'clip_' + 'a' * 64
TOKEN_HASH = hashlib.sha256(TOKEN.encode()).hexdigest()
SOURCE = 'https://example.com/article'
REPOSITORY_ROOT = Path(__file__).resolve().parents[2]


def sample_payload(**overrides):
    value = {'format': 1, 'url': SOURCE, 'title': '测试收藏', 'author': '作者', 'mode': 'main',
             'selection': [], 'posts': [{'number': 1, 'author': '作者', 'url': SOURCE, 'html': '<p>正文</p>'}],
             'fetchedAt': '2026-12-25T12:00:00.000Z', 'uploads': []}
    value.update(overrides)
    return value


class IsolatedCase(unittest.TestCase):
    def setUp(self):
        directory = REPOSITORY_ROOT / '.local' / 'verification'
        directory.mkdir(parents=True, exist_ok=True)
        temporary = tempfile.TemporaryDirectory(prefix='clipping-tests-', dir=directory)
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def assert_http_error(self, status, function, *args, **kwargs):
        with self.assertRaises(ci.HttpError) as result:
            function(*args, **kwargs)
        self.assertEqual(result.exception.status, status)
        return result.exception.message


class ValidationTests(IsolatedCase):
    def test_tokens_and_rotation(self):
        self.assertEqual(ci.parse_token_hashes(''), [])
        self.assertEqual(ci.parse_token_hashes(TOKEN_HASH.upper() + ',' + TOKEN_HASH), [TOKEN_HASH])
        for value in ('bad', TOKEN_HASH + ',bad', TOKEN_HASH + ','):
            with self.subTest(value=value), self.assertRaises(ValueError):
                ci.parse_token_hashes(value)
        self.assertEqual(ci.verify_bearer_token('Bearer ' + TOKEN, ['0' * 64, TOKEN_HASH]), TOKEN_HASH)
        self.assert_http_error(503, ci.verify_bearer_token, None, [])
        for header in (None, 'Basic xyz', 'Bearer invalid', 'Bearer clip_' + 'b' * 64):
            self.assert_http_error(401, ci.verify_bearer_token, header, [TOKEN_HASH])

    def test_url_rejections(self):
        for value in (None, '', 'javascript:alert(1)', 'file:///etc/hosts', 'https://[::1',
                      'https://example.com:bad', 'https://example.com:1234', 'https://user:example@example.com',
                      'https://example.com/a\n', 'https://example.com\\x', 'https://example.com/\x7f',
                      'https://[fe80::1%25en0]/', 'https://-example.com', 'https://example..com',
                      'https://example.com/' + 'a' * 2048, 'https://example.com/\ud800'):
            with self.subTest(value=repr(value)):
                self.assert_http_error(400, ci.validate_source_url, value)

    def test_url_canonicalization(self):
        self.assertEqual(ci.canonical_url('https://[::1]:443/a#x'), 'https://[::1]/a')
        self.assertEqual(ci.canonical_url('https://EXAMPLE.com./a?utm_source=x&id=1&gclid=x'), 'https://example.com/a?id=1')
        self.assertEqual(ci.validate_source_url('https://例子.example/a').hostname, 'xn--fsqu00a.example')
        self.assertIsNone(ci.discourse_target(SOURCE))
        for value in ('https://linux.do/t/topic/0', 'https://linux.do/t/topic/1/0', 'https://linux.do/t/topic/2147483648'):
            self.assert_http_error(400, ci.discourse_target, value)

    def test_slug_normalization_and_repeated_collisions(self):
        for url in ('https://example.com/../../etc/passwd', 'https://例子.example/a', 'https://linux.do/t/topic/12/8'):
            canonical = ci.canonical_url(url)
            first = ci.make_slug(url, canonical, set())
            second = ci.make_slug(url, canonical, {first})
            third = ci.make_slug(url, canonical, {first, second})
            for slug in (first, second, third):
                self.assertTrue(ci.valid_slug(slug))
            self.assertEqual(len({first, second, third}), 3)
        for slug in ('../escape', '/escape', 'a/b', 'a\\b', '.hidden', '_hidden', 'Upper', 'a' * 101, None):
            self.assertFalse(ci.valid_slug(slug))

    def test_strict_payload_types_and_limits(self):
        changes = [{'format': True}, {'format': 2}, {'title': {}}, {'title': ''}, {'title': 'x' * 301},
                   {'author': []}, {'mode': 'unknown'}, {'selection': [True]}, {'selection': [-1]},
                   {'selection': [2147483648]}, {'selection': list(range(101))}, {'posts': []}, {'posts': [None]},
                   {'posts': [sample_payload()['posts'][0]] * 1101}, {'tags': 'tag'}, {'tags': [None]},
                   {'tags': ['x' * 51]}, {'tags': ['x'] * 31}, {'warnings': {}}, {'warnings': ['x' * 501]},
                   {'uploads': ['../escape']}, {'uploads': [1]}, {'uploads': ['a'] * 101},
                   {'collection': {}}, {'incomplete': 'false'}, {'totalPosts': True}, {'totalPosts': 0},
                   {'fetchedAt': '2026-02-30T12:00:00Z'}, {'fetchedAt': '2026-12-25T12:00:00'},
                   {'title': '\x00'}, {'title': '\ud800'}]
        self.assert_http_error(400, ci.validate_import_payload, [])
        for change in changes:
            with self.subTest(change=repr(change)):
                self.assert_http_error(400, ci.validate_import_payload, sample_payload(**change))
        with mock.patch.object(ci, 'MAX_JSON_BYTES', 32):
            self.assert_http_error(413, ci.validate_import_payload, sample_payload())

    def test_post_boundaries(self):
        base = sample_payload()
        for changes in ({'number': True}, {'number': 0}, {'url': 'https://other.example/a'},
                        {'html': ''}, {'html': {}}, {'author': {}}, {'createdAt': 'invalid'}, {'html': '\x00'}):
            value = copy.deepcopy(base)
            value['posts'][0].update(changes)
            self.assert_http_error(400, ci.validate_import_payload, value)
        value = copy.deepcopy(base)
        value['posts'] *= 2
        self.assert_http_error(400, ci.validate_import_payload, value)
        value = copy.deepcopy(base)
        value['posts'][0]['number'] = 2
        self.assert_http_error(400, ci.validate_import_payload, value)
        value = sample_payload(mode='selected', selection=[8])
        self.assert_http_error(400, ci.validate_import_payload, value)
        value = sample_payload(url='https://linux.do/t/topic/12')
        value['posts'][0]['url'] = 'https://linux.do/t/topic/13/1'
        self.assert_http_error(400, ci.validate_import_payload, value)
        value['posts'][0]['url'] = 'https://linux.do/t/topic/12/8'
        self.assert_http_error(400, ci.validate_import_payload, value)
        value = sample_payload()
        value['posts'][0]['html'] = '中' * (ci.MAX_DOCUMENT_BYTES // 3 + 1)
        self.assert_http_error(413, ci.validate_import_payload, value)

    def test_frontmatter_cannot_inject_fields_or_delimiters(self):
        title = '标题"\n---\narchived: true\nnotes: !!python/object\u2028collection: injected'
        value = ci.validate_import_payload(sample_payload(title=title, tags=['[x]', 'a: b']))
        rendered = ci.render_clipping_bundle(value, {}, fallback_fetcher=None)
        attrs, body = ci.split_frontmatter(rendered['markdown'])
        self.assertEqual(attrs['title'], title)
        self.assertFalse(attrs['archived'])
        self.assertNotIn('!!python', body)
        self.assertEqual(rendered['markdown'].splitlines().count('---'), 2)
        self.assertNotIn('\u2028', ci.serialize_frontmatter({'title': title}))

    def test_existing_frontmatter_subset_and_invalid_data(self):
        text = "---\ntitle: '原文''标题'\ntags: [中文, \"带,逗号\", '标签']\nnotes: \"第一行\\n第二行\"\narchived: true\n---\n正文"
        attrs, body = ci.split_frontmatter(text)
        self.assertEqual(attrs['tags'], ['中文', '带,逗号', '标签'])
        self.assertEqual(attrs['notes'], '第一行\n第二行')
        self.assertEqual(body, '正文')
        self.assertEqual(ci.parse_existing_frontmatter('---\ntags:\n  - 标签\n---\n'), {'tags': ['标签']})
        for block in ('notes: !!python/object', 'title: one\ntitle: two', 'notes: |\n  text',
                      'tags: [one, [two]]', 'tags: [one', 'tags: 42', 'notes: [one]', 'archived: "false"',
                      'unknown: value', 'title:\tvalue', 'title: "ok" extra'):
            self.assert_http_error(409, ci.parse_existing_frontmatter, '---\n' + block + '\n---\n')
        self.assert_http_error(409, ci.parse_existing_frontmatter, '---\ntitle: missing-close')

    def test_image_count_bytes_and_output_limits(self):
        payload = ci.validate_import_payload(sample_payload())
        payload['posts'][0]['html'] = ''.join(f'<img src="https://example.com/{n}.png">' for n in range(101))
        self.assert_http_error(413, ci.render_clipping_bundle, payload, {}, fallback_fetcher=None)
        payload['posts'][0]['html'] = '<img src="https://example.com/a.png">'
        with mock.patch.object(ci, 'MAX_BUNDLE_IMAGE_BYTES', 1):
            self.assert_http_error(413, ci.render_clipping_bundle, payload, {}, fallback_fetcher=lambda _url: (make_tiny_png(), '.png'))
        with mock.patch.object(ci, 'MAX_DOCUMENT_BYTES', 1):
            self.assert_http_error(400, ci.render_clipping_bundle, payload, {}, fallback_fetcher=None)

    def test_failed_images_do_not_disclose_exceptions(self):
        value = ci.validate_import_payload(sample_payload())
        value['posts'][0]['html'] = '<img src="https://example.com/a.png"><img src="http://localhost/a.png">'
        def failing(_url):
            raise OSError('/private/internal/path sensitive-detail')
        rendered = ci.render_clipping_bundle(value, {}, fallback_fetcher=failing)
        self.assertTrue(rendered['partial'])
        self.assertEqual(len(rendered['images']['failed']), 2)
        self.assertNotIn('sensitive-detail', json.dumps(rendered, ensure_ascii=False))
        self.assertNotIn('![](http://localhost', rendered['markdown'])

    def test_html_skips_active_content_and_handles_structure(self):
        html = '<script>hidden</script><style>hidden</style><iframe>hidden</iframe><p>正文</p><a href="javascript:alert(1)">链接</a>'
        result = ci.convert_html_to_markdown(html, SOURCE, lambda src, alt: f'![{alt}]({src})')
        self.assertNotIn('hidden', result)
        self.assertNotIn('javascript:', result)
        self.assertIn('正文', result)
        structured = '<ol><li>一<ul><li>二</li></ul></li></ol><table><tr><th>标题</th></tr><tr><td>正文</td></tr></table><details><summary>折叠</summary>内容</details><p><em>斜体</em><del>删除</del><code>a`b</code></p>'
        result = ci.convert_html_to_markdown(structured, SOURCE, lambda *_args: '')
        for expected in ('1. 一', '- 二', '| 标题 |', '| 正文 |', '**折叠**', '*斜体*', '~~删除~~', '``a`b``'):
            self.assertIn(expected, result)
        urls = ci.extract_image_urls_from_html('<script><img src="/hidden.png"></script><img src="/a.png"><img src="/a.png"><img class="emoji" src="/emoji.png">', SOURCE)
        self.assertEqual(urls, ['https://example.com/a.png'])

    def test_void_tags_and_site_icon_do_not_truncate_post_or_orphan_images(self):
        html = (
            '<p>前文</p>'
            '<img class="site-icon" src="https://example.com/favicon.png">'
            '<p>中段正文</p>'
            '<embed src="https://example.com/widget.swf">'
            '<p>尾段正文<img src="https://example.com/real.png" alt="正文图"></p>'
            '<div class="lightbox-wrapper"><img class="meta" src="https://example.com/m.png"></div>'
            '<p>结语</p>'
        )
        md = ci.convert_html_to_markdown(html, SOURCE, lambda src, alt: f'![{alt}]({src})')
        self.assertIn('前文', md)
        self.assertIn('中段正文', md)
        self.assertIn('尾段正文', md)
        self.assertIn('![正文图](https://example.com/real.png)', md)
        self.assertIn('结语', md)
        urls = ci.extract_image_urls_from_html(html, SOURCE)
        self.assertEqual(urls, ['https://example.com/real.png'])

    def test_safe_public_https_url_rejects_localhost_subdomains_and_shorthand_ipv4(self):
        for bad in (
            'https://sub.localhost/a.png',
            'https://127.1/a.png',
            'https://2130706433/a.png',
            'https://0x7f000001/a.png',
        ):
            with self.subTest(url=bad):
                self.assertFalse(ci.safe_public_https_url(bad))
        self.assertTrue(ci.safe_public_https_url('https://cdn.example.com/a.png'))

    def test_bitmap_boundaries(self):
        self.assertIsNone(ci.detect_bitmap_ext(b'\x89PNG\r\n\x1a\n' + b'\x00' * 20))
        png = bytearray(make_tiny_png())
        png[16:24] = struct.pack('>II', 100000, 100000)
        self.assertIsNone(ci.detect_bitmap_ext(png))
        self.assertEqual(ci.detect_bitmap_ext(b'GIF89a' + struct.pack('<HH', 1, 1) + b'\x00' * 3), '.gif')
        self.assertIsNone(ci.detect_bitmap_ext(b'GIF89a' + b'\x00' * 10))
        self.assertEqual(ci.detect_bitmap_ext(struct.pack('>I', 20) + b'ftypavif\x00\x00\x00\x00avif'), '.avif')
        self.assertIsNone(ci.detect_bitmap_ext(struct.pack('>I', 20) + b'ftypmif1\x00\x00\x00\x00mif1'))

    def test_json_parser_rejects_duplicates_nonfinite_and_bad_encoding(self):
        for data in (b'{"title":"a","title":"b"}', b'{"x":NaN}', b'{"x":Infinity}', b'\xff', b'[' * 2000, b'{'):
            self.assert_http_error(400, ci.load_json, data)

    def test_loopback_only_and_configuration_paths(self):
        self.assertEqual(ci.listen_address('127.0.0.1', '5182'), ('127.0.0.1', 5182))
        self.assertEqual(ci.listen_address('::1', '5182'), ('::1', 5182))
        for host, port in (('0.0.0.0', '5182'), ('::', '5182'), ('192.0.2.1', '5182'), ('localhost', '5182'), ('127.0.0.1', '0'), ('127.0.0.1', '65536')):
            with self.assertRaises(ValueError):
                ci.listen_address(host, port)
        for value in ('', '/', str(Path.home()), 'relative/path', str(self.root / '..' / 'escape')):
            with mock.patch.dict(os.environ, {'TEST_STORAGE': value}), self.assertRaises(ValueError):
                ci.env_path('TEST_STORAGE', str(self.root))


class StorageTests(IsolatedCase):
    def setUp(self):
        super().setUp()
        self.store = ci.UploadStore(self.root / 'uploads')

    def stage(self, source=SOURCE, token=TOKEN_HASH):
        return self.store.stage(token, source, 'image.png', make_tiny_png())['id']

    def test_receipts_are_replayable_and_token_scoped(self):
        uid = self.stage()
        self.assertEqual(self.stage(), uid)
        self.assertNotEqual(self.stage(token='b' * 64), uid)
        self.assertNotEqual(self.stage(source=SOURCE + '/other'), uid)
        for _ in range(2):
            self.assertEqual(self.store.resolve_for_token(TOKEN_HASH, [uid])[SOURCE]['data'], make_tiny_png())
        self.assert_http_error(400, self.store.resolve_for_token, 'b' * 64, [uid])
        self.assert_http_error(400, self.store.resolve_for_token, TOKEN_HASH, ['../escape'])

    def test_concurrent_identical_uploads_reuse_receipt(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _index: self.stage(), range(4)))
        self.assertEqual(len(set(results)), 1)
        self.assertEqual(len(list(self.store.root.glob('*.bin'))), 1)

    def test_upload_size_type_and_quota(self):
        self.assert_http_error(400, self.store.stage, TOKEN_HASH, SOURCE, 'x', b'')
        self.assert_http_error(400, self.store.stage, TOKEN_HASH, SOURCE, 'x', b'<svg>not a bitmap</svg>')
        with mock.patch.object(ci, 'MAX_IMAGE_BYTES', 1):
            self.assert_http_error(413, self.stage)
        with mock.patch.object(ci, 'MAX_UPLOAD_STORE_BYTES', 1):
            self.assert_http_error(507, self.stage)
        with mock.patch.object(ci, 'MAX_UPLOAD_STORE_FILES', 1):
            self.assert_http_error(507, self.stage)

    def test_corrupt_and_expired_metadata_are_rejected(self):
        uid = self.stage()
        path = self.store.root / (uid + '.json')
        original = json.loads(path.read_text())
        for contents in ('not-json', '[]', '{}', json.dumps({**original, 'createdAt': time.time() - ci.UPLOAD_TTL_SECONDS - 1}),
                         json.dumps({**original, 'createdAt': time.time() + 100}), json.dumps({**original, 'createdAt': float('nan')}),
                         json.dumps({**original, 'id': '../escape'}), json.dumps({**original, 'ext': '/../../escape'})):
            path.write_text(contents)
            self.assert_http_error(400, self.store.resolve_for_token, TOKEN_HASH, [uid])
        path.write_text(json.dumps(original))
        (self.store.root / (uid + '.bin')).write_bytes(b'corrupt')
        self.assert_http_error(400, self.store.resolve_for_token, TOKEN_HASH, [uid])
        path.unlink()
        self.assert_http_error(400, self.store.resolve_for_token, TOKEN_HASH, [uid])

    def test_symlinks_hardlinks_and_special_files_cannot_be_read(self):
        outside = self.root / 'outside'
        outside.write_bytes(make_tiny_png())
        uid = self.stage()
        data = self.store.root / (uid + '.bin')
        data.unlink()
        data.symlink_to(outside)
        self.assert_http_error(400, self.store.resolve_for_token, TOKEN_HASH, [uid])
        self.assert_http_error(409, self.stage)
        self.assertEqual(outside.read_bytes(), make_tiny_png())
        data.unlink()
        os.link(outside, data)
        self.assert_http_error(409, ci.read_file, data, 1024, self.store.root)
        fifo = self.store.root / 'pipe'
        os.mkfifo(fifo)
        self.assert_http_error(409, ci.read_file, fifo, 1024, self.store.root)
        link_root = self.root / 'linked'
        link_root.symlink_to(self.store.root)
        self.assert_http_error(409, ci.UploadStore, link_root)

    def test_atomic_write_failure_preserves_previous_file(self):
        target = self.root / 'receipt.json'
        target.write_bytes(b'old')
        with mock.patch.object(ci.os, 'replace', side_effect=OSError('disk full')):
            with self.assertRaises(OSError):
                ci.atomic_write(target, b'new', self.root)
        self.assertEqual(target.read_bytes(), b'old')
        self.assertEqual(list(self.root.glob('*.tmp')), [])
        ci.atomic_write(target, b'new', self.root)
        self.assertEqual(target.read_bytes(), b'new')
        link = self.root / 'linked.json'
        link.symlink_to(target)
        self.assert_http_error(409, ci.atomic_write, link, b'bad', self.root)

    def test_lock_contention_is_bounded(self):
        path = self.root / 'lock'
        with ci.exclusive_lock(path):
            with self.assertRaises(ci.HttpError) as result:
                with ci.exclusive_lock(path, timeout=0):
                    pass
            self.assertEqual(result.exception.status, 503)

    def test_aggregate_receipt_size_is_bounded(self):
        uid = self.stage()
        with mock.patch.object(ci, 'MAX_BUNDLE_IMAGE_BYTES', 1):
            self.assert_http_error(413, self.store.resolve_for_token, TOKEN_HASH, [uid])

    def test_stage_skips_unrelated_blob_reads_during_dedup_scan(self):
        first = self.stage(source=SOURCE + '/1')
        original_read = ci.read_file
        bin_reads = []

        def tracked_read(path, limit, root):
            if path.suffix == '.bin':
                bin_reads.append(path.name)
            return original_read(path, limit, root)

        with mock.patch.object(ci, 'read_file', side_effect=tracked_read):
            second = self.stage(source=SOURCE + '/2')
        self.assertNotEqual(first, second)
        self.assertEqual(bin_reads, [])


class FetchTests(IsolatedCase):
    def response(self, data=None, status=200, headers=None):
        value = mock.Mock()
        value.status = status
        value.getheader.side_effect = lambda name, default=None: (headers or {}).get(name, default)
        stream = io.BytesIO(make_tiny_png() if data is None else data)
        value.read.side_effect = stream.read
        return value

    def dns(self, host='8.8.8.8'):
        return [(socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, '', (host, 443))]

    def test_private_mapped_cgnat_and_mixed_dns_are_blocked(self):
        for host in ('127.0.0.1', '100.64.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', '192.0.2.1'):
            with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns(host)), mock.patch.object(ci.http.client, 'HTTPSConnection') as connect:
                self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')
                connect.assert_not_called()
        with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns() + self.dns('127.0.0.1')):
            self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')
        self.assert_http_error(400, ci.safe_fetch_image, 'http://example.com/image.png')

    def test_connection_is_pinned_while_tls_uses_original_hostname(self):
        connection = mock.Mock()
        connection.getresponse.return_value = self.response()
        with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns()), mock.patch.object(ci.http.client, 'HTTPSConnection', return_value=connection) as constructor:
            self.assertEqual(ci.safe_fetch_image('https://example.com/image.png'), (make_tiny_png(), '.png'))
            self.assertEqual(constructor.call_args.args[:2], ('example.com', 443))
            with mock.patch.object(ci.socket, 'create_connection') as socket_connect:
                connection._create_connection(('example.com', 443), timeout=2)
                socket_connect.assert_called_once_with(('8.8.8.8', 443), timeout=2, source_address=None)
            connection.close.assert_called_once()

    def test_redirects_revalidate_addresses_and_cannot_downgrade(self):
        connection = mock.Mock()
        connection.getresponse.return_value = self.response(status=302, headers={'Location': 'https://localhost/private.png'})
        with mock.patch.object(ci.socket, 'getaddrinfo', side_effect=[self.dns(), self.dns('127.0.0.1')]), mock.patch.object(ci.http.client, 'HTTPSConnection', return_value=connection):
            self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')
            self.assertEqual(connection.request.call_count, 1)
        connection.getresponse.return_value = self.response(status=302, headers={'Location': 'http://example.com/image.png'})
        with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns()), mock.patch.object(ci.http.client, 'HTTPSConnection', return_value=connection):
            self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')

    def test_response_limits_redirects_and_errors_are_sanitized(self):
        responses = [self.response(status=500), self.response(status=302), self.response(data=b'bad'),
                     self.response(headers={'Content-Length': str(ci.MAX_IMAGE_BYTES + 1)}),
                     self.response(headers={'Content-Length': '1'}), self.response(headers={'Content-Encoding': 'gzip'}),
                     self.response(status=302, headers={'Location': '/loop'})]
        for response in responses:
            connection = mock.Mock()
            connection.getresponse.return_value = response
            with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns()), mock.patch.object(ci.http.client, 'HTTPSConnection', return_value=connection):
                self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')
        with mock.patch.object(ci.socket, 'getaddrinfo', side_effect=OSError('/private/sensitive')):
            message = self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')
            self.assertNotIn('/private', message)
        with mock.patch.object(ci.socket, 'getaddrinfo', return_value=self.dns()), mock.patch.object(ci.http.client, 'HTTPSConnection') as constructor, mock.patch.object(ci, 'MAX_IMAGE_BYTES', 10):
            constructor.return_value.getresponse.return_value = self.response()
            self.assert_http_error(400, ci.safe_fetch_image, 'https://example.com/image.png')


class PublisherTests(IsolatedCase):
    def setUp(self):
        super().setUp()
        self.bare = init_bare_repo(self.root)
        self.publisher = ci.GitContentPublisher(self.bare, self.root / 'worktree', self.root / 'publish.lock', require_deploy_marker=False)
        self.payload = ci.validate_import_payload(sample_payload())

    def publish(self, **kwargs):
        return self.publisher.publish(self.payload, {}, **kwargs)

    def git(self, *args, cwd=None):
        return self.publisher._run_git(list(args), cwd=cwd).stdout.strip()

    def head(self, bare=False):
        return self.git('rev-parse', 'HEAD', cwd=self.bare if bare else None)

    def test_repeat_is_idempotent_but_metadata_changes_are_published(self):
        first = self.publish()
        revision = self.head()
        self.payload['fetchedAt'] = '2026-12-26T12:00:00Z'
        second = self.publish()
        self.assertTrue(second['duplicate'])
        self.assertTrue(second['unchanged'])
        self.assertEqual(self.head(), revision)
        self.payload['title'] = '新标题'
        self.payload['tags'] = ['新标签']
        third = self.publish()
        self.assertFalse(third['unchanged'])
        self.assertNotEqual(self.head(), revision)
        self.assertEqual(self.head(), self.head(bare=True))
        file = self.publisher.worktree / first['href'].lstrip('/') / 'index.md'
        self.assertEqual(ci.parse_existing_frontmatter(file.read_text())['title'], '新标题')

    def test_notes_collection_archive_and_tags_are_preserved(self):
        first = self.publish()
        path = self.publisher.worktree / first['href'].lstrip('/') / 'index.md'
        attrs, body = ci.split_frontmatter(path.read_text())
        attrs.update(notes='自己的\n笔记', archived=True, collection='原合集', tags=['原标签'])
        path.write_text(ci.serialize_frontmatter(attrs) + '\n\n' + body)
        self.git('add', '--', str(path))
        self.git('commit', '-m', 'test: preserve metadata')
        self.git('push', 'origin', 'HEAD:refs/heads/main')
        self.payload['tags'] = ['新标签']
        self.payload['posts'][0]['html'] = '<p>更新正文</p>'
        self.publish()
        new = ci.parse_existing_frontmatter(path.read_text())
        self.assertEqual(new['notes'], attrs['notes'])
        self.assertTrue(new['archived'])
        self.assertEqual(new['collection'], '原合集')
        self.assertEqual(new['tags'], ['原标签', '新标签'])

    def test_dirty_worktree_and_unpublished_commits_are_never_reset(self):
        self.publish()
        path = self.publisher.worktree / 'user-notes.txt'
        path.write_text('keep me')
        self.assert_http_error(409, self.publish)
        self.assertEqual(path.read_text(), 'keep me')
        self.git('add', '--', str(path))
        self.git('commit', '-m', 'test: local unpushed change')
        revision = self.head()
        self.assert_http_error(409, self.publish)
        self.assertEqual(self.head(), revision)
        self.assertNotEqual(self.head(bare=True), revision)

    def test_nonempty_worktree_is_not_removed(self):
        self.publisher.worktree.mkdir()
        path = self.publisher.worktree / 'existing.txt'
        path.write_text('keep')
        self.assert_http_error(409, self.publish)
        self.assertEqual(path.read_text(), 'keep')

    def test_wrong_branch_remote_and_overlapping_paths_fail_closed(self):
        self.publish()
        self.git('checkout', '-b', 'other')
        self.assert_http_error(409, self.publish)
        self.git('checkout', 'main')
        self.git('remote', 'set-url', 'origin', str(self.root / 'other.git'))
        self.assert_http_error(409, self.publish)
        for branch in ('-unsafe', 'a..b', 'main\nother', 'main@{1}'):
            with self.assertRaises(ValueError):
                ci.GitContentPublisher(self.bare, self.root / 'x', self.root / 'lock', branch=branch)
        with self.assertRaises(ValueError):
            ci.GitContentPublisher(self.bare, self.bare / 'worktree', self.root / 'lock')

    def test_concurrent_duplicate_imports_make_one_commit(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _index: self.publish(), range(2)))
        self.assertEqual(sum(result['unchanged'] for result in results), 1)
        self.assertEqual(self.git('rev-list', '--count', 'HEAD'), '2')

    def test_rejected_push_preserves_commit_and_retry_reuses_it(self):
        hook = self.bare / 'hooks' / 'pre-receive'
        hook.write_text('#!/bin/sh\necho /private/sensitive >&2\nexit 1\n')
        hook.chmod(0o755)
        previous = self.head(bare=True)
        message = self.assert_http_error(503, self.publish)
        self.assertNotIn('/private', message)
        revision = self.head()
        self.assertNotEqual(previous, revision)
        self.assertEqual(self.head(bare=True), previous)
        self.assertEqual(json.loads(self.publisher.pending_path.read_text())['revision'], revision)
        hook.write_text('#!/bin/sh\nexit 0\n')
        self.assertTrue(self.publish()['unchanged'])
        self.assertEqual(self.head(), revision)
        self.assertEqual(self.head(bare=True), revision)

    def test_accepted_ref_with_failed_hook_is_not_rolled_back_or_mistaken_for_success(self):
        content_root = self.root / 'live'
        content_root.mkdir()
        slot = content_root / 'slot-a'
        slot.mkdir()
        (content_root / 'current').symlink_to('slot-a')
        self.publisher.content_root = content_root
        self.publisher.require_deploy_marker = True
        previous = self.head(bare=True)
        hook = self.bare / 'hooks' / 'post-receive'
        hook.write_text('#!/bin/sh\necho /private/sensitive >&2\nexit 1\n')
        hook.chmod(0o755)
        message = self.assert_http_error(503, self.publish)
        self.assertNotIn('/private', message)
        revision = self.head()
        self.assertNotEqual(revision, previous)
        self.assertEqual(self.head(bare=True), revision)
        self.assert_http_error(503, self.publish)
        self.assertEqual(self.head(), revision)
        relative = self.git('ls-tree', '-r', '--name-only', 'HEAD', '--', 'clippings').splitlines()
        for name in relative:
            path = slot / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((self.publisher.worktree / name).read_bytes())
        result = self.publish()
        self.assertTrue(result['unchanged'])
        self.assertEqual(self.head(), revision)
        self.assertEqual(json.loads(self.publisher.pending_path.read_text()), {'state': 'idle'})

    def test_fake_deploy_marker_and_stale_live_file_are_rejected(self):
        content_root = self.root / 'live'
        content_root.mkdir()
        self.publisher.content_root = content_root
        self.publisher.require_deploy_marker = True
        hook = self.bare / 'hooks' / 'post-receive'
        hook.write_text('#!/bin/sh\nprintf "校验通过，已原子切换活动槽\\n"\n')
        hook.chmod(0o755)
        self.assert_http_error(503, self.publish)
        (content_root / 'current').symlink_to('slot-a')
        slot = content_root / 'slot-a' / 'clippings'
        slot.mkdir(parents=True)
        slug = json.loads(self.publisher.pending_path.read_text())['slug']
        file = slot / slug / 'index.md'
        file.parent.mkdir()
        file.write_text('stale')
        self.assert_http_error(503, self.publish)

    def test_pending_mismatch_and_remote_race_preserve_both_histories(self):
        hook = self.bare / 'hooks' / 'pre-receive'
        hook.write_text('#!/bin/sh\nexit 1\n')
        hook.chmod(0o755)
        self.assert_http_error(503, self.publish)
        revision = self.head()
        hook.write_text('#!/bin/sh\nexit 0\n')
        seed = self.root / 'seed'
        (seed / 'unrelated.md').write_text('other change')
        self.git('add', '--', 'unrelated.md', cwd=seed)
        self.git('commit', '-m', 'test: remote advance', cwd=seed)
        self.git('push', 'origin', 'main', cwd=seed)
        remote = self.head(bare=True)
        self.assert_http_error(409, self.publish)
        self.assertEqual(self.head(), revision)
        self.assertEqual(self.head(bare=True), remote)
        self.publisher.pending_path.write_text('{"state":"pending","revision":"bad","slug":"../escape"}')
        self.assert_http_error(409, self.publish)

    def test_symlink_and_unsafe_existing_slug_cannot_redirect_output(self):
        self.publisher._ensure_worktree()
        directory = self.publisher.worktree / 'clippings'
        outside = self.root / 'outside'
        outside.mkdir()
        (directory / 'safe').symlink_to(outside)
        self.assert_http_error(409, self.publisher._find_existing_by_canonical, SOURCE)
        self.assertEqual(list(outside.iterdir()), [])
        (directory / 'safe').unlink()
        (directory / 'Unsafe').mkdir()
        self.assert_http_error(409, self.publisher._find_existing_by_canonical, SOURCE)

    def test_single_file_duplicate_requires_explicit_migration(self):
        self.publisher._ensure_worktree()
        path = self.publisher.worktree / 'clippings' / 'single.md'
        path.write_text(ci.serialize_frontmatter({'title': '原文', 'sourceUrl': SOURCE}) + '\n正文')
        self.assert_http_error(409, self.publisher._find_existing_by_canonical, SOURCE)
        self.assertEqual(ci.parse_existing_frontmatter(path.read_text())['title'], '原文')

    def test_new_assets_do_not_delete_previous_assets(self):
        self.payload['posts'][0]['html'] = '<img src="https://example.com/image.png">'
        first = self.publish(fallback_fetcher=lambda _url: (make_tiny_png(), '.png'))
        original = make_tiny_png()
        changed = original + b'extra'
        self.payload['posts'][0]['html'] += '<p>修改正文</p>'
        self.publish(fallback_fetcher=lambda _url: (changed, '.png'))
        directory = self.publisher.worktree / first['href'].lstrip('/') / 'assets'
        self.assertEqual(len(list(directory.iterdir())), 2)
        self.assertTrue(any(path.read_bytes() == original for path in directory.iterdir()))

    def test_git_failures_do_not_leak_command_output(self):
        self.assert_http_error(503, self.publisher._run_git, ['not-a-command', '/private/sensitive'], cwd=self.root)
        with mock.patch.object(ci.subprocess, 'run', side_effect=subprocess.TimeoutExpired('git', 150)):
            self.assert_http_error(503, self.publisher._run_git, ['status'], cwd=self.root)


class HttpBoundaryTests(IsolatedCase):
    @contextmanager
    def server(self, publisher=None, hashes=None, workers=4):
        handler = ci.create_handler([TOKEN_HASH] if hashes is None else hashes,
                                    ci.UploadStore(self.root / 'uploads'), publisher or mock.Mock())
        server = ci.BoundedHTTPServer(('127.0.0.1', 0), handler, max_workers=workers)
        thread = threading.Thread(target=lambda: server.serve_forever(poll_interval=0.01), daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def raw(self, server, headers, body=b'', path='/api/clippings/import', method='POST'):
        request = f'{method} {path} HTTP/1.1\r\nHost: localhost\r\n'.encode()
        request += ''.join(f'{key}: {value}\r\n' for key, value in headers).encode() + b'\r\n' + body
        with socket.create_connection(server.server_address, timeout=3) as client:
            client.sendall(request)
            try:
                client.shutdown(socket.SHUT_WR)
            except OSError:
                # A saturated server can close before the client half-closes.
                pass
            chunks = []
            while True:
                try:
                    part = client.recv(65536)
                except ConnectionResetError:
                    if chunks:
                        break
                    raise
                if not part:
                    break
                chunks.append(part)
        response = b''.join(chunks)
        status = int(response.split(b' ', 2)[1])
        body = response.split(b'\r\n\r\n', 1)[1]
        return status, body, response

    def headers(self, length=17, content_type='application/json'):
        return [('Authorization', 'Bearer ' + TOKEN), ('Content-Type', content_type), ('Content-Length', str(length))]

    def test_ping_health_auth_and_method_responses(self):
        with self.server() as server:
            status, body, raw = self.raw(server, self.headers(), b'{"action":"ping"}')
            self.assertEqual(status, 200)
            self.assertTrue(json.loads(body)['ok'])
            self.assertIn(b'Cache-Control: private, no-store', raw)
            self.assertNotIn(b'Python/', raw)
            self.assertEqual(self.raw(server, [], path='/healthz', method='GET')[0], 200)
            self.assertEqual(self.raw(server, [], method='GET')[0], 405)
            self.assertEqual(self.raw(server, [], method='PUT')[0], 501)
            self.assertEqual(self.raw(server, [], path='/missing')[0], 404)
            self.assertEqual(self.raw(server, [], b'{}')[0], 401)
            self.assertEqual(self.raw(server, self.headers() + [('Authorization', 'Bearer ' + TOKEN)], b'{}')[0], 401)
        with self.server(hashes=[]) as server:
            self.assertEqual(self.raw(server, self.headers(), b'{}')[0], 503)

    def test_framing_errors_and_declared_size_limit(self):
        with self.server() as server:
            for headers, body, expected in (
                (self.headers(2) + [('Content-Length', '2')], b'{}', 400),
                (self.headers(2) + [('Transfer-Encoding', 'chunked')], b'{}', 400),
                (self.headers()[:-1], b'{}', 400),
                (self.headers(-1), b'{}', 400),
                (self.headers('abc'), b'{}', 400),
                (self.headers(10), b'{}', 400),
                (self.headers(ci.MAX_JSON_BYTES + 1), b'', 413),
                (self.headers(2, 'text/application/json'), b'{}', 415),
                (self.headers(2) + [('Content-Type', 'application/json')], b'{}', 415),
            ):
                self.assertEqual(self.raw(server, headers, body)[0], expected)
            self.assertEqual(self.raw(server, self.headers(2), b'{}', path='//example.com/api/clippings/import')[0], 404)

    def test_malformed_json_and_upload_parameters(self):
        with self.server() as server:
            for body in (b'{', b'\xff', b'{"x":NaN}', b'{"action":"ping","action":"ping"}'):
                self.assertEqual(self.raw(server, self.headers(len(body)), body)[0], 400)
            body = make_tiny_png()
            for query in ('', '?source=invalid', '?source=' + urllib.parse.quote(SOURCE) + '&source=x',
                          '?source=' + urllib.parse.quote(SOURCE) + '&name=x&extra=y'):
                self.assertEqual(self.raw(server, self.headers(len(body), 'application/octet-stream'), body,
                                          path='/api/clippings/import' + query)[0], 400)
            query = '?' + urllib.parse.urlencode({'source': SOURCE, 'name': '../../image.png'})
            status, data, _ = self.raw(server, self.headers(len(body), 'application/octet-stream'), body,
                                       path='/api/clippings/import' + query)
            self.assertEqual(status, 200)
            self.assertRegex(json.loads(data)['id'], ci.UUID_RE)

    def test_internal_and_git_errors_do_not_leak_paths_or_secrets(self):
        publisher = mock.Mock()
        publisher.publish.side_effect = OSError('/private/internal sensitive-value')
        body = json.dumps(sample_payload()).encode()
        with mock.patch.object(ci.sys, 'stderr', io.StringIO()) as log, self.server(publisher=publisher) as server:
            status, response, _ = self.raw(server, self.headers(len(body)), body)
            self.assertEqual(status, 500)
            self.assertNotIn(b'/private', response)
            self.assertNotIn('sensitive-value', log.getvalue())
            self.assertNotIn('url=', log.getvalue())

    def test_worker_count_is_bounded(self):
        with self.server(workers=1) as server:
            server.workers.acquire()
            try:
                self.assertEqual(self.raw(server, [], method='GET', path='/healthz')[0], 503)
            finally:
                server.workers.release()
            self.assertEqual(self.raw(server, [], method='GET', path='/healthz')[0], 200)


class PublishScriptTests(IsolatedCase):
    def setUp(self):
        super().setUp()
        self.bare = init_bare_repo(self.root)
        self.publisher = ci.GitContentPublisher(self.bare, self.root / 'local', self.root / 'lock', require_deploy_marker=False)
        self.publisher._ensure_worktree()
        self.local = self.publisher.worktree
        self.script = REPOSITORY_ROOT / 'ops' / 'publish-content.sh'

    def git(self, *args, cwd=None):
        return self.publisher._run_git(list(args), cwd=cwd).stdout.strip()

    def run_script(self, **env):
        return subprocess.run(['sh', str(self.script), 'content: 测试发布'], cwd=REPOSITORY_ROOT,
                              env={**os.environ, 'CONTENT_REPO': str(self.local), 'CONTENT_BRANCH': 'main',
                                   'GIT_AUTHOR_NAME': 'Test', 'GIT_AUTHOR_EMAIL': 'test@example.invalid',
                                   'GIT_COMMITTER_NAME': 'Test', 'GIT_COMMITTER_EMAIL': 'test@example.invalid', **env},
                              capture_output=True, text=True, timeout=30)

    def test_publishes_changes_and_clean_repeat(self):
        (self.local / 'local.md').write_text('local')
        self.assertEqual(self.run_script().returncode, 0)
        revision = self.git('rev-parse', 'HEAD')
        self.assertEqual(self.run_script().returncode, 0)
        self.assertEqual(self.git('rev-parse', 'HEAD'), revision)
        self.assertEqual(self.git('rev-parse', 'HEAD', cwd=self.bare), revision)

    def test_merges_concurrent_import_without_rewriting_commits(self):
        (self.local / 'local.md').write_text('local')
        self.git('add', '--', 'local.md')
        self.git('commit', '-m', 'test: local change')
        local_revision = self.git('rev-parse', 'HEAD')
        seed = self.root / 'seed'
        (seed / 'remote.md').write_text('remote')
        self.git('add', '--', 'remote.md', cwd=seed)
        self.git('commit', '-m', 'test: remote import', cwd=seed)
        remote_revision = self.git('rev-parse', 'HEAD', cwd=seed)
        self.git('push', 'origin', 'main', cwd=seed)
        result = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.git('merge-base', '--is-ancestor', local_revision, 'HEAD')
        self.git('merge-base', '--is-ancestor', remote_revision, 'HEAD')
        self.assertEqual((self.local / 'local.md').read_text(), 'local')
        self.assertEqual((self.local / 'remote.md').read_text(), 'remote')

    def test_conflict_is_preserved_without_push_or_automatic_abort(self):
        (self.local / 'same.md').write_text('local')
        seed = self.root / 'seed'
        (seed / 'same.md').write_text('remote')
        self.git('add', '--', 'same.md', cwd=seed)
        self.git('commit', '-m', 'test: conflicting remote import', cwd=seed)
        self.git('push', 'origin', 'main', cwd=seed)
        remote_revision = self.git('rev-parse', 'HEAD', cwd=self.bare)
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertTrue((self.local / '.git' / 'MERGE_HEAD').exists())
        self.assertIn('<<<<<<<', (self.local / 'same.md').read_text())
        self.assertEqual(self.git('rev-parse', 'HEAD', cwd=self.bare), remote_revision)
        self.assertNotEqual(self.run_script().returncode, 0)

    def test_invalid_repo_branch_and_fetch_failure_leave_changes_unstaged(self):
        path = self.local / 'pending.md'
        path.write_text('keep')
        for env in ({'CONTENT_BRANCH': '-unsafe'}, {'CONTENT_BRANCH': 'other'}, {'CONTENT_REPO': 'relative'},
                    {'CONTENT_REPO': str(REPOSITORY_ROOT)}, {'CONTENT_REPO': str(self.local / 'clippings')}):
            self.assertNotEqual(self.run_script(**env).returncode, 0)
        self.git('remote', 'set-url', 'origin', str(self.root / 'missing.git'))
        self.assertNotEqual(self.run_script().returncode, 0)
        self.assertEqual(self.git('diff', '--cached', '--name-only'), '')
        self.assertEqual(path.read_text(), 'keep')

    def test_service_template_has_restricted_identity_and_correct_executable(self):
        text = (REPOSITORY_ROOT / 'ops' / 'clipping-importer' / 'personal-site-clipping-importer.service').read_text()
        for setting in ('User=personal-site-importer', 'UMask=0077', 'ProtectSystem=strict', 'ProtectHome=true',
                        'NoNewPrivileges=true', 'PrivateTmp=true', 'PrivateDevices=true', 'CapabilityBoundingSet=',
                        'Environment=CLIPPING_IMPORTER_HOST=127.0.0.1', 'Environment=CLIPPING_FETCH_IMAGES=0'):
            self.assertIn(setting + '\n', text)
        self.assertIn('/ops/clipping-importer/clipping_importer.py', text)
        self.assertNotIn('User=root', text)


class StartupTests(IsolatedCase):
    def environment(self):
        return {
            'CLIPPING_IMPORT_TOKEN_SHA256': TOKEN_HASH, 'CLIPPING_IMPORTER_HOST': '127.0.0.1',
            'CLIPPING_IMPORTER_PORT': '5182', 'CONTENT_BARE_REPO': str(self.root / 'content.git'),
            'CONTENT_WORKTREE': str(self.root / 'worktree'), 'CLIPPING_UPLOAD_DIR': str(self.root / 'uploads'),
            'CLIPPING_LOCK_FILE': str(self.root / 'lock'), 'CONTENT_HOST_ROOT': str(self.root / 'live'),
            'CLIPPING_FETCH_IMAGES': '0', 'CONTENT_GIT_BRANCH': 'main',
        }

    def test_startup_is_loopback_private_and_fetch_disabled_by_default(self):
        previous_umask = os.umask(0o077)
        try:
            with mock.patch.dict(os.environ, self.environment()), mock.patch.object(ci, 'BoundedHTTPServer') as server:
                server.return_value.serve_forever.side_effect = KeyboardInterrupt
                ci.main()
                self.assertEqual(server.call_args.args[0], ('127.0.0.1', 5182))
                self.assertEqual((self.root / 'uploads').stat().st_mode & 0o777, 0o700)
                server.return_value.server_close.assert_called_once()
        finally:
            os.umask(previous_umask)

    def test_invalid_configuration_is_rejected_before_listening(self):
        previous_umask = os.umask(0o077)
        try:
            for changes in ({'CLIPPING_IMPORT_TOKEN_SHA256': ''}, {'CLIPPING_IMPORTER_HOST': '0.0.0.0'},
                            {'CLIPPING_FETCH_IMAGES': 'yes'}, {'CLIPPING_UPLOAD_DIR': str(self.root / 'worktree' / 'uploads')}):
                with mock.patch.dict(os.environ, {**self.environment(), **changes}), mock.patch.object(ci, 'BoundedHTTPServer') as server:
                    with self.assertRaises(ValueError):
                        ci.main()
                    server.assert_not_called()
        finally:
            os.umask(previous_umask)

    def test_startup_fetch_requires_explicit_opt_in(self):
        previous_umask = os.umask(0o077)
        try:
            with mock.patch.dict(os.environ, {**self.environment(), 'CLIPPING_FETCH_IMAGES': '1'}), mock.patch.object(ci, 'create_handler') as handler, mock.patch.object(ci, 'BoundedHTTPServer') as server:
                server.return_value.serve_forever.side_effect = KeyboardInterrupt
                ci.main()
                self.assertIs(handler.call_args.kwargs['fallback_fetcher'], ci.safe_fetch_image)
        finally:
            os.umask(previous_umask)

    def test_cross_filesystem_storage_is_rejected(self):
        path = self.root / 'file'
        path.write_text('test')
        original = Path.lstat
        def mount_info(value):
            info = original(value)
            if value == path:
                copied = mock.Mock(wraps=info)
                copied.st_mode = info.st_mode
                copied.st_dev = info.st_dev + 1
                return copied
            return info
        with mock.patch.object(Path, 'lstat', mount_info):
            self.assert_http_error(409, ci.check_path, path, self.root)


if __name__ == '__main__':
    unittest.main()
