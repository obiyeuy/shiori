#!/usr/bin/env python3
"""
Lightweight, zero-dependency Clipping Importer for the no-DB personal-site.

Implements the exact `/api/clippings/import` protocol spoken by the existing
"Discourse Saver · 个人站收藏版" userscript:
  - POST /api/clippings/import (JSON `{"action":"ping"}`)
  - POST /api/clippings/import?source=...&name=... (application/octet-stream image upload)
  - POST /api/clippings/import (JSON format:1 Discourse/web payload)

Persists clippings as self-contained Markdown + local bitmap bundles in the
content Git repository and pushes to `origin main`, triggering the existing
`post-receive` -> `deploy-content-git.sh` verification and atomic slot flip.
"""

from __future__ import annotations

import fcntl
import hashlib
import hmac
import http.client
import ipaddress
import json
import math
import os
import re
import socket
import ssl
import stat
import struct
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from html.parser import HTMLParser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_JSON_BYTES = 8 * 1024 * 1024
MAX_DOCUMENT_BYTES = 1024 * 1024
MAX_UPLOADS_PER_IMPORT = 100
MAX_BUNDLE_IMAGE_BYTES = 100 * 1024 * 1024
MAX_UPLOAD_STORE_BYTES = 256 * 1024 * 1024
MAX_UPLOAD_STORE_FILES = 512
MAX_FETCH_SECONDS = 60
UPLOAD_TTL_SECONDS = 24 * 3600

TOKEN_RE = re.compile(r"^clip_[a-f0-9]{64}$")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
LEGACY_MEDIA_RE = re.compile(r"media:|/media/(?:public|private)/", re.I)
CAPTURE_MODES = ("author", "main", "selected", "all")
CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")

EMOJI_MAP = {
    ":check_box_with_check:": "☑",
    ":white_check_mark:": "✅",
    ":cross_mark:": "❌",
    ":x:": "❌",
    ":warning:": "⚠",
    ":heart:": "❤",
    ":+1:": "👍",
    ":thumbsup:": "👍",
}
EMOJI_RE = re.compile(r":[\w+-]+:")


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def env_path(name: str, default: str) -> Path:
    path = Path(os.environ.get(name, default))
    if not path.is_absolute() or path in (Path('/'), Path.home()) or '..' in path.parts:
        raise ValueError(f"Invalid {name}")
    check_path(path)
    return path


def check_path(path: Path, root: Path | None = None) -> None:
    """Reject symlinks, special files and nested mounts inside a storage root."""
    if not path.is_absolute() or '..' in path.parts:
        raise HttpError(409, "存储路径配置无效")
    if root is not None:
        path.relative_to(root)
    anchor = root if root is not None else Path(path.anchor)
    device = anchor.stat().st_dev if root is not None and anchor.exists() else None
    for part in [anchor, *(anchor / Path(*path.relative_to(anchor).parts[:i])
                            for i in range(1, len(path.relative_to(anchor).parts) + 1))]:
        try:
            info = part.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
            raise HttpError(409, "存储路径包含不允许的文件类型")
        if device is not None and info.st_dev != device:
            raise HttpError(409, "存储路径跨越文件系统边界")


def read_file(path: Path, limit: int, root: Path) -> bytes:
    check_path(path, root)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > limit:
            raise HttpError(409, "存储文件无效或超过大小限制")
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise HttpError(409, "存储文件超过大小限制")
    return data


def atomic_write(path: Path, data: bytes, root: Path) -> None:
    check_path(path, root)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    check_path(path, root)
    temporary = path.with_name(f'.{path.name}.{uuid.uuid4().hex}.tmp')
    try:
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        check_path(path, root)
        os.replace(temporary, path)
        directory_fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
    finally:
        if temporary.exists():
            temporary.unlink()


@contextmanager
def exclusive_lock(path: Path, timeout: float = 10):
    check_path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode) or os.fstat(fd).st_nlink != 1:
            raise HttpError(409, "服务锁文件无效")
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise HttpError(503, "导入服务忙，请稍后重试")
                time.sleep(0.05)
        yield
    finally:
        os.close(fd)


def parse_token_hashes(raw: str) -> list[str]:
    hashes = []
    if not raw.strip():
        return hashes
    for part in raw.split(","):
        item = part.strip().lower()
        if not re.fullmatch(r"[a-f0-9]{64}", item):
            raise ValueError("Invalid token hash configuration")
        if item not in hashes:
            hashes.append(item)
    return hashes


def verify_bearer_token(header: str | None, allowed_hashes: list[str]) -> str:
    if not allowed_hashes:
        raise HttpError(503, "服务端尚未配置收藏导入令牌")
    if not header or not header.startswith("Bearer "):
        raise HttpError(401, "缺少收藏导入令牌")
    token = header[len("Bearer ") :].strip()
    if not TOKEN_RE.fullmatch(token):
        raise HttpError(401, "收藏导入令牌格式无效")
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    matched = False
    for expected in allowed_hashes:
        if hmac.compare_digest(digest, expected):
            matched = True
    if not matched:
        raise HttpError(401, "收藏导入令牌无效或已撤销")
    return digest


def validate_source_url(raw: str) -> urllib.parse.SplitResult:
    if not isinstance(raw, str) or not raw or len(raw) > 2048 or re.search(r"[\s\\\x00-\x1f\x7f-\x9f]", raw):
        raise HttpError(400, "请输入有效的网页链接")
    try:
        raw.encode("utf-8")
        parsed = urllib.parse.urlsplit(raw)
        host = parsed.hostname
        port = parsed.port
        if parsed.scheme not in ("http", "https") or not host or '@' in parsed.netloc or '%' in host:
            raise ValueError("Invalid URL")
        if port is not None and port not in (80, 443):
            raise ValueError("Invalid port")
        try:
            address = ipaddress.ip_address(host)
            normalized_host = f"[{address.compressed}]" if address.version == 6 else address.compressed
        except ValueError:
            normalized_host = host.encode('idna').decode('ascii').lower().rstrip('.')
            if len(normalized_host) > 253 or any(
                not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                for label in normalized_host.split('.')
            ):
                raise ValueError("Invalid host")
        if port is not None and port != (443 if parsed.scheme == 'https' else 80):
            normalized_host += f":{port}"
        return parsed._replace(netloc=normalized_host, fragment="")
    except (ValueError, UnicodeError) as exc:
        raise HttpError(400, "请输入不含账号密码的有效 HTTP(S) 网页链接") from exc


def discourse_target(raw: str) -> tuple[int, int | None] | None:
    parsed = validate_source_url(raw)
    host = (parsed.hostname or "").lower()
    if host not in ("linux.do", "www.linux.do"):
        return None
    segments = [s for s in parsed.path.split("/") if s]
    if not segments or segments.pop(0) != "t":
        return None
    if segments and not re.fullmatch(r"\d+", segments[0]):
        segments.pop(0)
    if not (1 <= len(segments) <= 2) or any(not re.fullmatch(r"\d+", s) for s in segments):
        return None
    topic = int(segments[0])
    post = int(segments[1]) if len(segments) == 2 else None
    if not 1 <= topic <= 2147483647 or (post is not None and not 1 <= post <= 2147483647):
        raise HttpError(400, "帖子或楼层编号无效")
    return (topic, post if (post is not None and post > 1) else None)


def canonical_url(raw: str) -> str:
    parsed = validate_source_url(raw)
    target = discourse_target(raw)
    if target is not None:
        topic, post = target
        return f"https://linux.do/t/topic/{topic}" + (f"/{post}" if post else "")
    query_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    filtered = [(k, v) for k, v in query_pairs if not re.match(r"^(utm_|fbclid$|gclid$)", k, re.I)]
    host = (parsed.hostname or "").lower()
    netloc = f"[{host}]" if ":" in host else host
    if parsed.port is not None and not (
        (parsed.scheme == "http" and parsed.port == 80) or (parsed.scheme == "https" and parsed.port == 443)
    ):
        netloc = f"{netloc}:{parsed.port}"
    return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, urllib.parse.urlencode(filtered), ""))


def safe_public_https_url(raw: str) -> bool:
    try:
        parsed = validate_source_url(raw)
    except HttpError:
        return False
    if parsed.scheme != "https":
        return False
    host = (parsed.hostname or "").lower()
    if host in ("localhost",) or host.endswith(".localhost") or host.endswith(".local"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if not is_public_ip(ip):
            return False
    except ValueError:
        try:
            packed = socket.inet_aton(host)
        except OSError:
            packed = None
        if packed is not None and not is_public_ip(ipaddress.IPv4Address(packed)):
            return False
    return not LEGACY_MEDIA_RE.search(raw)


def is_public_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if isinstance(ip, ipaddress.IPv4Address) and ip in CGNAT_NET:
        return False
    return ip.is_global and not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def detect_bitmap_ext(data: bytes) -> str | None:
    if len(data) < 12:
        return None
    # PNG
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        if data[12:16] == b"IHDR":
            w, h = struct.unpack(">II", data[16:24])
            if 0 < w * h <= 40_000_000:
                return ".png"
        return None
    # JPEG
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    # GIF
    if data[:6] in (b"GIF87a", b"GIF89a") and len(data) >= 10:
        w, h = struct.unpack("<HH", data[6:10])
        if 0 < w * h <= 40_000_000:
            return ".gif"
        return None
    # WebP
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    # AVIF / HEIF ISO BMFF ftyp box
    if data[4:8] == b"ftyp":
        box_len = struct.unpack(">I", data[:4])[0]
        if not 16 <= box_len <= len(data):
            return None
        brands = data[8:12] + data[16:box_len]
        for brand in (b"avif", b"avis"):
            if brand in brands:
                return ".avif"
    return None


def safe_fetch_image(url: str, timeout: float = 15.0) -> tuple[bytes, str]:
    """Fetch HTTPS bitmaps using a checked numeric address, TLS SNI and no proxy."""
    current = url
    deadline = time.monotonic() + timeout
    for _ in range(4):
        parsed = validate_source_url(current)
        if parsed.scheme != 'https':
            raise HttpError(400, "仅允许补抓 HTTPS 公网图片")
        host = parsed.hostname or ""
        port = parsed.port or 443
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise HttpError(400, "图片抓取超时")
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
            if not infos or any(not is_public_ip(ipaddress.ip_address(info[4][0])) for info in infos):
                raise HttpError(400, "拒绝访问非公网图片地址")
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise HttpError(400, "图片抓取超时")
            # HTTPSConnection wraps the pinned socket with the original hostname for TLS.
            connection = http.client.HTTPSConnection(host, port, timeout=remaining, context=ssl.create_default_context())
            connection._create_connection = lambda _address, timeout=None, source_address=None: socket.create_connection(
                (infos[0][4][0], port), timeout=timeout, source_address=source_address
            )
            def abort_connection():
                if connection.sock is not None:
                    try:
                        connection.sock.shutdown(socket.SHUT_RDWR)
                    except OSError:
                        pass
                connection.close()

            timer = threading.Timer(remaining, abort_connection)
            timer.daemon = True
            timer.start()
            try:
                target = urllib.parse.urlunsplit(('', '', parsed.path or '/', parsed.query, ''))
                connection.request('GET', target, headers={
                    'User-Agent': 'personal-site-clipper/1.0',
                    'Accept': 'image/avif,image/webp,image/png,image/jpeg,image/gif',
                    'Accept-Encoding': 'identity',
                })
                response = connection.getresponse()
                if response.status in (301, 302, 303, 307, 308):
                    location = response.getheader('Location')
                    if not location:
                        raise HttpError(400, "图片重定向无效")
                    current = urllib.parse.urljoin(current, location)
                    continue
                if response.status != 200 or response.getheader('Content-Encoding', 'identity').lower() != 'identity':
                    raise HttpError(400, "图片抓取失败")
                length = response.getheader('Content-Length')
                if length is not None and (not length.isascii() or not length.isdigit() or int(length) > MAX_IMAGE_BYTES):
                    raise HttpError(400, "图片长度无效或超过 20 MiB")
                chunks = []
                total = 0
                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise HttpError(400, "图片抓取超时")
                    if connection.sock is not None:
                        connection.sock.settimeout(remaining)
                    chunk = response.read(min(65536, MAX_IMAGE_BYTES + 1 - total))
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_IMAGE_BYTES:
                        raise HttpError(400, "单张图片超过 20 MiB")
                    chunks.append(chunk)
                data = b''.join(chunks)
                if length is not None and int(length) != len(data):
                    raise HttpError(400, "图片传输不完整")
                extension = detect_bitmap_ext(data)
                if extension is None:
                    raise HttpError(400, "不支持的图片格式")
                return data, extension
            finally:
                timer.cancel()
                connection.close()
        except HttpError:
            raise
        except (OSError, ValueError, http.client.HTTPException) as exc:
            raise HttpError(400, "图片抓取失败") from exc
    raise HttpError(400, "图片重定向次数过多")


def replace_emoji_outside_code(text: str) -> str:
    return EMOJI_RE.sub(lambda m: EMOJI_MAP.get(m.group(0), m.group(0)), text)


def escape_md_text(text: str) -> str:
    text = re.sub(r"[\r\n\x00-\x1f\x7f-\x9f\u2028\u2029]+", ' ', text)
    text = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return re.sub(r"([\\`*_{}\[\]()#!|])", r"\\\1", text).strip()


def escape_md_alt(text: str) -> str:
    return escape_md_text(text)


def escape_md_url(url: str) -> str:
    return urllib.parse.quote(url, safe=":/?#@!$&'*+,;=%-._~[]")


def extract_image_urls_from_html(html: str, base_url: str) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()

    class ImgFinder(HTMLParser):
        def __init__(self) -> None:
            super().__init__(convert_charrefs=True)
            self.lightbox_hrefs: list[str] = []
            self.skip_depth = 0
            self.lightbox_depth = 0

        def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
            t = tag.lower()
            attr = {k.lower(): (v or "") for k, v in attrs}
            classes = set(attr.get("class", "").split())
            if t in ("script", "style", "iframe", "object", "svg", "canvas", "noscript"):
                self.skip_depth += 1
                return
            if t == "embed" or self.skip_depth:
                return
            if t == "div" and "lightbox-wrapper" in classes:
                self.lightbox_depth += 1
                return
            if t == "a" and "lightbox" in classes and attr.get("href"):
                self.lightbox_hrefs.append(attr["href"])
            elif t == "img":
                if "emoji" in classes or "site-icon" in classes or ("meta" in classes and self.lightbox_depth > 0):
                    return
                raw = (
                    (self.lightbox_hrefs[-1] if self.lightbox_hrefs else "")
                    or attr.get("data-original")
                    or attr.get("data-src")
                    or attr.get("src")
                    or ""
                ).strip()
                if not raw:
                    return
                abs_url = urllib.parse.urljoin(base_url, raw)
                try:
                    normalized = urllib.parse.urlunsplit(validate_source_url(abs_url))
                except HttpError:
                    return
                if normalized not in seen:
                    seen.add(normalized)
                    found.append(normalized)

        def handle_endtag(self, tag: str) -> None:
            t = tag.lower()
            if t in ("script", "style", "iframe", "object", "svg", "canvas", "noscript"):
                if self.skip_depth > 0:
                    self.skip_depth -= 1
            elif t == "div" and self.lightbox_depth > 0:
                self.lightbox_depth -= 1
            elif t == "a" and self.lightbox_hrefs:
                self.lightbox_hrefs.pop()

    ImgFinder().feed(html)
    return found


class DiscourseHtmlToMarkdown(HTMLParser):
    """Converts Discourse cooked HTML to clean GFM Markdown compatible with personal-site."""

    SKIP_TAGS = {"script", "style", "iframe", "object", "embed", "form", "input", "button", "svg", "canvas", "noscript"}
    VOID_TAGS = {"br", "hr", "img", "input", "meta", "link", "source", "wbr", "embed"}

    def __init__(self, base_url: str, image_resolver: Any) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.image_resolver = image_resolver
        self.out: list[str] = []
        self.skip_stack: list[str] = []
        self.in_pre = False
        self.pre_lang = ""
        self.pre_buf: list[str] = []
        self.in_code = False
        self.code_buf: list[str] = []
        self.list_stack: list[tuple[str, int]] = []  # ("ul"|"ol", counter)
        self.quote_depth = 0
        self.aside_quote_stack: list[bool] = []
        self.blockquote_in_aside_stack: list[bool] = []
        self.link_stack: list[dict[str, Any]] = []
        self.in_table = False
        self.table_rows: list[list[str]] = []
        self.current_row: list[str] | None = None
        self.current_cell: list[str] | None = None
        self.in_heading = False
        self.heading_level = 3
        self.heading_buf: list[str] = []
        self.in_summary = False
        self.summary_buf: list[str] = []
        self.lightbox_depth = 0
        self.div_meta_skip = 0

    def _emit(self, text: str) -> None:
        if self.in_pre:
            self.pre_buf.append(text)
        elif self.in_code:
            self.code_buf.append(text)
        elif self.current_cell is not None:
            self.current_cell.append(text)
        elif self.in_heading:
            self.heading_buf.append(text)
        elif self.in_summary:
            self.summary_buf.append(text)
        elif self.link_stack:
            self.link_stack[-1]["buf"].append(text)
        else:
            self.out.append(text)

    def _ensure_blank_line(self) -> None:
        if self.current_cell is not None or self.in_heading or self.in_summary or self.link_stack:
            return
        prefix = "> " * self.quote_depth
        joined = "".join(self.out[-4:])
        if not self.out:
            if prefix:
                self.out.append(prefix)
            return
        if joined.endswith("\n\n" + prefix) or joined.endswith("\n\n"):
            if prefix and not joined.endswith(prefix):
                self.out.append(prefix)
            return
        if joined.endswith("\n"):
            self.out.append(f"{prefix}\n{prefix}" if prefix else "\n")
        else:
            self.out.append(f"\n{prefix}\n{prefix}" if prefix else "\n\n")

    def _ensure_newline(self) -> None:
        if self.current_cell is not None:
            self.current_cell.append(" ")
            return
        if self.in_heading or self.in_summary or self.link_stack:
            return
        prefix = "> " * self.quote_depth
        joined = "".join(self.out[-2:])
        if self.out and not joined.endswith("\n"):
            self.out.append("\n" + prefix)

    def _resolve_abs_url(self, raw: str | None) -> str | None:
        if not raw:
            return None
        abs_url = urllib.parse.urljoin(self.base_url, raw.strip())
        try:
            return urllib.parse.urlunsplit(validate_source_url(abs_url))
        except HttpError:
            return None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr = {k.lower(): (v or "") for k, v in attrs}
        classes = set(attr.get("class", "").split())

        if self.skip_stack:
            if t not in self.VOID_TAGS:
                self.skip_stack.append(t)
            return

        if t in self.SKIP_TAGS:
            if t not in self.VOID_TAGS:
                self.skip_stack.append(t)
            return
        if t == "a" and "anchor" in classes:
            self.skip_stack.append(t)
            return
        if ("meta" in classes and self.lightbox_depth > 0) or (
            classes.intersection({"site-icon"}) or (t == "header" and "source" in classes)
        ):
            if t not in self.VOID_TAGS:
                self.skip_stack.append(t)
            return
        if t == "div" and "lightbox-wrapper" in classes:
            self.lightbox_depth += 1
            return

        if t == "pre":
            self._ensure_blank_line()
            self.in_pre = True
            self.pre_lang = ""
            self.pre_buf = []
            return

        if t == "code":
            if self.in_pre:
                for cls in classes:
                    if cls.startswith("lang-") and len(cls) > 5:
                        lang = re.sub(r"[^a-zA-Z0-9_+#.-]", "", cls[5:])
                        if lang and lang != "auto":
                            self.pre_lang = lang
                        break
                return
            self.in_code = True
            self.code_buf = []
            return

        if self.in_pre or self.in_code:
            return

        if t in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._ensure_blank_line()
            # Shift post headings to ###+ so they never collide with `## 第 N 楼` section markers.
            self.heading_level = min(6, max(3, int(t[1]) + 1))
            self.in_heading = True
            self.heading_buf = []
            return

        if t == "p":
            if not self.list_stack and self.current_cell is None:
                self._ensure_blank_line()
            elif self.list_stack and self.out and not "".join(self.out[-2:]).endswith(("- ", ". ", "\n")):
                self._emit("\n" + "  " * len(self.list_stack))
            return

        if t == "br":
            if self.current_cell is not None:
                self._emit(" ")
            elif self.quote_depth:
                self._emit("  \n" + "> " * self.quote_depth)
            else:
                self._emit("  \n")
            return

        if t == "hr":
            self._ensure_blank_line()
            self._emit("---\n\n")
            return

        if t == "aside" and "quote" in classes:
            self._ensure_blank_line()
            self.quote_depth += 1
            self.aside_quote_stack.append(True)
            return

        if t == "blockquote":
            if self.aside_quote_stack and self.aside_quote_stack[-1]:
                # Already inside Discourse <aside class="quote">; don't double-prefix with `> > `.
                self.blockquote_in_aside_stack.append(True)
            else:
                self._ensure_blank_line()
                self.quote_depth += 1
                self.blockquote_in_aside_stack.append(False)
            return

        if t == "details":
            self._ensure_blank_line()
            return
        if t == "summary":
            self.in_summary = True
            self.summary_buf = []
            return

        if t in ("ul", "ol"):
            if not self.list_stack:
                self._ensure_blank_line()
            else:
                self._ensure_newline()
            self.list_stack.append((t, 0))
            return

        if t == "li":
            if self.list_stack:
                kind, count = self.list_stack[-1]
                count += 1
                self.list_stack[-1] = (kind, count)
                indent = "  " * (len(self.list_stack) - 1)
                prefix = "> " * self.quote_depth
                marker = f"{count}. " if kind == "ol" else "- "
                if self.out and not "".join(self.out[-2:]).endswith("\n"):
                    self.out.append("\n")
                self.out.append(f"{prefix}{indent}{marker}")
            return

        if t in ("strong", "b"):
            self._emit("**")
            return
        if t in ("em", "i"):
            self._emit("*")
            return
        if t in ("del", "s"):
            self._emit("~~")
            return

        if t == "a":
            href = self._resolve_abs_url(attr.get("href"))
            self.link_stack.append(
                {
                    "href": href,
                    "is_lightbox": "lightbox" in classes,
                    "has_img": False,
                    "buf": [],
                }
            )
            return

        if t == "img":
            if "emoji" in classes:
                alt = attr.get("alt", "")
                if alt:
                    self._emit(replace_emoji_outside_code(alt))
                return
            lightbox_href = (
                self.link_stack[-1]["href"]
                if self.link_stack and self.link_stack[-1]["is_lightbox"] and self.link_stack[-1]["href"]
                else None
            )
            raw_src = lightbox_href or attr.get("data-original") or attr.get("data-src") or attr.get("src") or ""
            abs_src = self._resolve_abs_url(raw_src)
            if not abs_src:
                return
            alt = escape_md_alt(attr.get("alt") or attr.get("title") or "")
            md_img = self.image_resolver(abs_src, alt)
            if self.link_stack:
                self.link_stack[-1]["has_img"] = True
            self._emit(md_img)
            return

        if t == "table":
            self._ensure_blank_line()
            self.in_table = True
            self.table_rows = []
            return
        if t == "tr" and self.in_table:
            self.current_row = []
            return
        if t in ("td", "th") and self.current_row is not None:
            self.current_cell = []
            return

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if self.skip_stack:
            if t == self.skip_stack[-1]:
                self.skip_stack.pop()
            elif t in self.skip_stack:
                while self.skip_stack and self.skip_stack[-1] != t:
                    self.skip_stack.pop()
                if self.skip_stack:
                    self.skip_stack.pop()
            return

        if t == "div" and self.lightbox_depth > 0:
            self.lightbox_depth -= 1
            return

        if t == "pre" and self.in_pre:
            self.in_pre = False
            code = "".join(self.pre_buf).strip("\n")
            self.pre_buf = []
            if code.strip():
                fence = "```"
                while fence in code:
                    fence += "`"
                prefix = "> " * self.quote_depth
                if prefix:
                    body = "\n".join(f"{prefix}{line}" for line in code.split("\n"))
                    self.out.append(f"{fence}{self.pre_lang}\n{body}\n{prefix}{fence}\n\n")
                else:
                    self.out.append(f"{fence}{self.pre_lang}\n{code}\n{fence}\n\n")
            self.pre_lang = ""
            return

        if t == "code" and self.in_code:
            self.in_code = False
            code = "".join(self.code_buf)
            self.code_buf = []
            if code:
                ticks = "`"
                while ticks in code:
                    ticks += "`"
                pad = " " if code.startswith("`") or code.endswith("`") else ""
                self._emit(f"{ticks}{pad}{code}{pad}{ticks}")
            return

        if self.in_pre or self.in_code:
            return

        if t in ("h1", "h2", "h3", "h4", "h5", "h6") and self.in_heading:
            self.in_heading = False
            text = re.sub(r"\s+", " ", "".join(self.heading_buf)).strip()
            self.heading_buf = []
            if text:
                self._emit(f"{'#' * self.heading_level} {text}\n\n")
            return

        if t == "summary" and self.in_summary:
            self.in_summary = False
            text = re.sub(r"\s+", " ", "".join(self.summary_buf)).strip()
            self.summary_buf = []
            if text:
                self._emit(f"**{text}**\n\n")
            return

        if t == "p":
            if not self.list_stack and self.current_cell is None:
                self._ensure_blank_line()
            return

        if t == "aside" and self.aside_quote_stack:
            self.aside_quote_stack.pop()
            if self.quote_depth > 0:
                self.quote_depth -= 1
            self._ensure_blank_line()
            return

        if t == "blockquote" and self.blockquote_in_aside_stack:
            skipped = self.blockquote_in_aside_stack.pop()
            if not skipped and self.quote_depth > 0:
                self.quote_depth -= 1
            self._ensure_blank_line()
            return

        if t in ("ul", "ol") and self.list_stack:
            self.list_stack.pop()
            if not self.list_stack:
                self._ensure_blank_line()
            return

        if t == "li":
            self._ensure_newline()
            return

        if t in ("strong", "b"):
            self._emit("**")
            return
        if t in ("em", "i"):
            self._emit("*")
            return
        if t in ("del", "s"):
            self._emit("~~")
            return

        if t == "a" and self.link_stack:
            entry = self.link_stack.pop()
            inner = "".join(entry["buf"]).strip()
            href = entry["href"]
            if entry["is_lightbox"] and entry["has_img"]:
                self._emit(inner)
            elif href and inner:
                if entry["has_img"] or inner == href:
                    self._emit(f"[{inner}]({escape_md_url(href)})" if not entry["has_img"] else inner)
                else:
                    self._emit(f"[{inner}]({escape_md_url(href)})")
            elif inner:
                self._emit(inner)
            elif href:
                self._emit(f"[{href}]({escape_md_url(href)})")
            return

        if t in ("td", "th") and self.current_cell is not None and self.current_row is not None:
            cell_text = re.sub(r"\s+", " ", "".join(self.current_cell)).strip().replace("|", "\\|")
            self.current_row.append(cell_text)
            self.current_cell = None
            return

        if t == "tr" and self.current_row is not None:
            if any(c for c in self.current_row):
                self.table_rows.append(self.current_row)
            self.current_row = None
            return

        if t == "table" and self.in_table:
            self.in_table = False
            if self.table_rows:
                cols = max(len(r) for r in self.table_rows)
                padded = [r + [""] * (cols - len(r)) for r in self.table_rows]
                header = "| " + " | ".join(padded[0]) + " |"
                sep = "| " + " | ".join("---" for _ in range(cols)) + " |"
                body = ["| " + " | ".join(row) + " |" for row in padded[1:]]
                self.out.append("\n".join([header, sep, *body]) + "\n\n")
            self.table_rows = []
            return

    def handle_data(self, data: str) -> None:
        if self.skip_stack:
            return
        if self.in_pre or self.in_code:
            self._emit(data)
            return
        text = replace_emoji_outside_code(data)
        if not text.strip():
            # Collapse inter-tag whitespace unless inline
            if self.out and not "".join(self.out[-1:]).endswith((" ", "\n", "> ")):
                if "\n" not in text:
                    self._emit(" ")
            elif self.link_stack or self.current_cell is not None or self.in_heading or self.in_summary:
                self._emit(" ")
            return
        text = re.sub(r"[ \t\r\n]+", " ", text)
        self._emit(text)

    def get_markdown(self) -> str:
        raw = "".join(self.out)
        # Clean trailing spaces on lines (preserve two-space hard breaks only if intentional)
        lines = [line.rstrip(" \t") for line in raw.splitlines()]
        cleaned = "\n".join(lines)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
        return cleaned


def convert_html_to_markdown(html: str, base_url: str, image_resolver: Any) -> str:
    parser = DiscourseHtmlToMarkdown(base_url, image_resolver)
    parser.feed(html)
    parser.close()
    return parser.get_markdown()


FRONTMATTER_KEYS = ("title", "sourceUrl", "canonicalUrl", "author", "date", "collection", "tags", "archived", "mode", "notes")


def split_frontmatter(md_text: str) -> tuple[dict[str, Any], str]:
    """Read the site's small scalar/list YAML subset without executing YAML tags."""
    text = md_text.lstrip("\ufeff").replace("\r\n", "\n")
    if not text.startswith("---\n"):
        return {}, text
    close = re.search(r"^---[ \t]*(?:\n|$)", text[4:], re.M)
    if close is None:
        raise HttpError(409, "已有收藏的 frontmatter 无效，请先核对文件")
    attrs: dict[str, Any] = {}
    array_key = None
    try:
        for line in text[4:4 + close.start()].splitlines():
            if not line.strip() or line.lstrip().startswith('#'):
                continue
            if '\t' in line:
                raise ValueError('Indentation')
            item = re.fullmatch(r"\s+-\s+(.+)", line)
            if item and array_key:
                attrs[array_key].append(_parse_scalar(item.group(1)))
                continue
            field = re.fullmatch(r"([a-zA-Z][a-zA-Z0-9]*):(?:[ ]+(.*))?", line)
            if not field or field[1] not in FRONTMATTER_KEYS or field[1] in attrs:
                raise ValueError('Field')
            key, raw = field[1], (field[2] or '').strip()
            array_key = None
            if not raw:
                attrs[key] = []
                array_key = key
            elif raw.startswith('['):
                attrs[key] = _parse_array(raw)
            else:
                attrs[key] = _parse_scalar(raw)
        for key, value in attrs.items():
            if key == 'tags':
                if not isinstance(value, list) or len(value) > 1000 or any(not isinstance(t, str) or not 1 <= len(t) <= 200 for t in value):
                    raise ValueError('Tags')
            elif key == 'archived':
                if not isinstance(value, bool):
                    raise ValueError('Archived')
            elif not isinstance(value, str):
                raise ValueError('Scalar')
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise HttpError(409, "已有收藏的 frontmatter 无效，请先核对文件") from exc
    return attrs, text[4 + close.end():]


def parse_existing_frontmatter(md_text: str) -> dict[str, Any]:
    return split_frontmatter(md_text)[0]


def _parse_array(raw: str) -> list[Any]:
    items = []
    start, quote, escaped = 1, '', False
    for index in range(1, len(raw)):
        char = raw[index]
        if quote:
            if escaped:
                escaped = False
            elif char == '\\' and quote == '"':
                escaped = True
            elif char == quote:
                quote = ''
        elif char in ('"', "'"):
            quote = char
        elif char in (',', ']'):
            piece = raw[start:index].strip()
            if piece:
                items.append(_parse_scalar(piece))
            elif char == ',':
                raise ValueError('Empty array item')
            start = index + 1
            if char == ']':
                if not re.fullmatch(r"\s*(?:#.*)?", raw[start:]):
                    raise ValueError('Array suffix')
                return items
        elif char in '[{}':
            raise ValueError('Nested array')
    raise ValueError('Unclosed array')


def _parse_scalar(raw: str) -> Any:
    if raw.startswith('"'):
        decoder = json.JSONDecoder()
        value, end = decoder.raw_decode(raw)
        if not isinstance(value, str) or not re.fullmatch(r"\s*(?:#.*)?", raw[end:]):
            raise ValueError('Quoted string')
        return value
    if raw.startswith("'"):
        match = re.fullmatch(r"'((?:[^']|'')*)'(?:\s*#.*)?", raw)
        if match is None:
            raise ValueError('Quoted string')
        return match[1].replace("''", "'")
    raw = re.sub(r"\s+#.*$", '', raw).strip()
    if re.search(r"^[!&*\[\]{}>|%@`]|:\s|[\x00-\x1f]", raw):
        raise ValueError('Unsupported YAML')
    if raw in ('true', 'false'):
        return raw == 'true'
    if re.fullmatch(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?", raw, re.I):
        raise ValueError('Expected a string')
    return raw


def serialize_frontmatter(attrs: dict[str, Any]) -> str:
    # Strict schema keys allowed by src/lib/server/clippings/fs-store.ts
    order = FRONTMATTER_KEYS
    lines = ["---"]
    for key in order:
        if key not in attrs or attrs[key] is None:
            continue
        lines.append(f"{key}: {json.dumps(attrs[key], ensure_ascii=True, allow_nan=False)}")
    lines.append("---")
    return "\n".join(lines)


def make_slug(url: str, canon_url: str, existing_slugs: set[str]) -> str:
    target = discourse_target(url)
    if target is not None:
        topic, post = target
        base = f"linux-do-{topic}" + (f"-p{post}" if post else "")
    else:
        parsed = urllib.parse.urlsplit(canon_url)
        host_part = re.sub(r"[^a-z0-9]+", "-", (parsed.hostname or "web").lower()).strip("-")[:24]
        digest = hashlib.sha256(canon_url.encode("utf-8")).hexdigest()[:8]
        date_prefix = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        base = f"{host_part}-{date_prefix}-{digest}"
    candidate = re.sub(r"-{2,}", "-", base).strip("-")[:90]
    if not SLUG_RE.fullmatch(candidate):
        candidate = "clip-" + hashlib.sha256(canon_url.encode("utf-8")).hexdigest()[:12]
    if candidate not in existing_slugs:
        return candidate
    suffix = hashlib.sha256(canon_url.encode("utf-8")).hexdigest()[:6]
    base = f"{candidate[:80]}-{suffix}"
    candidate = base
    index = 2
    while candidate in existing_slugs:
        candidate = f"{base}-{index}"
        index += 1
    return candidate


class UploadStore:
    """Private, bounded upload receipts; valid receipts remain replayable for 24 hours."""

    def __init__(self, root: Path) -> None:
        check_path(root)
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)

    def _metadata(
        self,
        uid: str,
        token_hash: str,
        expected_source: str | None = None,
        expected_sha256: str | None = None,
    ) -> dict[str, Any] | None:
        if not isinstance(uid, str) or not UUID_RE.fullmatch(uid):
            raise HttpError(400, "图片上传凭证格式无效")
        try:
            meta = json.loads(read_file(self.root / f"{uid}.json", 8192, self.root))
            created = meta['createdAt']
            if (meta['id'] != uid or not hmac.compare_digest(meta['tokenHash'], token_hash)
                    or type(created) not in (int, float) or not math.isfinite(created)
                    or not 0 <= time.time() - created <= UPLOAD_TTL_SECONDS):
                raise ValueError('Receipt')
            source = urllib.parse.urlunsplit(validate_source_url(meta['source']))
            if expected_source is not None and source != expected_source:
                return None
            if expected_sha256 is not None and meta.get('sha256') != expected_sha256:
                return None
            data = read_file(self.root / f"{uid}.bin", MAX_IMAGE_BYTES, self.root)
            if (not data or meta['bytes'] != len(data) or hashlib.sha256(data).hexdigest() != meta['sha256']
                    or detect_bitmap_ext(data) != meta['ext'] or meta['ext'] not in ('.png', '.jpg', '.webp', '.gif', '.avif')):
                raise ValueError('Image')
            return {**meta, 'source': source, 'data': data}
        except (OSError, ValueError, KeyError, TypeError, AttributeError, HttpError, UnicodeError) as exc:
            raise HttpError(400, "部分图片上传凭证无效或已过期，请重新保存") from exc

    def stage(self, token_hash: str, source: str, name: str, data: bytes) -> dict[str, str]:
        normalized_source = urllib.parse.urlunsplit(validate_source_url(source))
        if not data:
            raise HttpError(400, "图片文件不能为空")
        if len(data) > MAX_IMAGE_BYTES:
            raise HttpError(413, "单张图片最大 20 MiB")
        ext = detect_bitmap_ext(data)
        if not ext:
            raise HttpError(400, "仅支持 PNG/JPEG/WebP/GIF/AVIF 位图")
        digest = hashlib.sha256(data).hexdigest()
        with exclusive_lock(self.root / '.upload.lock'):
            entries = list(self.root.iterdir())
            total = 0
            for entry in entries:
                check_path(entry, self.root)
                if entry.is_file():
                    total += entry.stat().st_size
                if entry.suffix == '.json' and UUID_RE.fullmatch(entry.stem):
                    try:
                        meta = self._metadata(
                            entry.stem,
                            token_hash,
                            expected_source=normalized_source,
                            expected_sha256=digest,
                        )
                        if meta is not None:
                            return {'id': entry.stem, 'url': f"assets/{digest}{ext}"}
                    except HttpError:
                        continue
            if len(entries) + 2 > MAX_UPLOAD_STORE_FILES or total + len(data) + 8192 > MAX_UPLOAD_STORE_BYTES:
                raise HttpError(507, "上传暂存空间已满，请联系站长核对过期凭证")
            uid = str(uuid.uuid4())
            meta = {'id': uid, 'tokenHash': token_hash, 'source': normalized_source,
                    'name': name[:150], 'ext': ext, 'sha256': digest,
                    'bytes': len(data), 'createdAt': time.time()}
            atomic_write(self.root / f"{uid}.bin", data, self.root)
            atomic_write(self.root / f"{uid}.json", json.dumps(meta, ensure_ascii=True).encode(), self.root)
            return {'id': uid, 'url': f"assets/{digest}{ext}"}

    def resolve_for_token(self, token_hash: str, upload_ids: list[str]) -> dict[str, dict[str, Any]]:
        result = {}
        total = 0
        with exclusive_lock(self.root / '.upload.lock'):
            for uid in dict.fromkeys(upload_ids):
                meta = self._metadata(uid, token_hash)
                assert meta is not None
                total += len(meta['data'])
                if total > MAX_BUNDLE_IMAGE_BYTES:
                    raise HttpError(413, "单次导入图片总量超过 100 MiB")
                result[meta['source']] = meta
        return result


def checked_text(value: Any, field: str, limit: int, default: str = '') -> str:
    if value is None:
        value = default
    if not isinstance(value, str) or len(value) > limit or '\x00' in value:
        raise HttpError(400, f"{field}格式或长度无效")
    try:
        value.encode('utf-8')
    except UnicodeError as exc:
        raise HttpError(400, f"{field}编码无效") from exc
    return value


def checked_date(value: Any) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > 80 or not re.fullmatch(
        r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})", value
    ):
        raise HttpError(400, "时间格式无效")
    try:
        datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError as exc:
        raise HttpError(400, "时间格式无效") from exc
    return value


def validate_import_payload(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise HttpError(400, "导入数据必须是 JSON 对象")
    try:
        size = len(json.dumps(raw, ensure_ascii=False, allow_nan=False).encode('utf-8'))
    except (ValueError, UnicodeError, TypeError, RecursionError) as exc:
        raise HttpError(400, "导入数据格式无效") from exc
    if size > MAX_JSON_BYTES:
        raise HttpError(413, "正文数据最大 8 MiB")
    if type(raw.get('format')) is not int or raw['format'] != 1:
        raise HttpError(400, "不支持的导入数据格式版本")
    parsed_url = validate_source_url(raw.get('url'))
    title = checked_text(raw.get('title'), '标题', 300).strip()
    if not title:
        raise HttpError(400, "标题不能为空")
    author = checked_text(raw.get('author'), '作者', 120)
    mode = raw.get('mode')
    if mode not in CAPTURE_MODES:
        raise HttpError(400, "不支持的保存模式")
    selection = raw.get('selection')
    if (not isinstance(selection, list) or len(selection) > 100
            or any(type(n) is not int or not 1 <= n <= 2147483647 for n in selection)):
        raise HttpError(400, "指定楼层参数无效")
    posts = raw.get('posts')
    if not isinstance(posts, list) or not 1 <= len(posts) <= 1100:
        raise HttpError(400, "帖子楼层数据无效")
    topic_target = discourse_target(raw['url'])
    seen_numbers = set()
    normalized_posts = []
    for post in posts:
        if not isinstance(post, dict):
            raise HttpError(400, "楼层数据格式无效")
        number = post.get('number')
        if type(number) is not int or not 1 <= number <= 2147483647 or number in seen_numbers:
            raise HttpError(400, "楼层编号无效或重复")
        seen_numbers.add(number)
        parsed = validate_source_url(post.get('url'))
        if (parsed.scheme, parsed.netloc) != (parsed_url.scheme, parsed_url.netloc):
            raise HttpError(400, "楼层来源不一致")
        target = discourse_target(post['url'])
        if topic_target is not None and (not target or target[0] != topic_target[0] or (target[1] or 1) != number):
            raise HttpError(400, "楼层来源或编号不一致")
        html = checked_text(post.get('html'), '楼层正文', MAX_DOCUMENT_BYTES)
        markdown = checked_text(post.get('markdown'), '楼层正文', MAX_DOCUMENT_BYTES)
        if not html.strip() and not markdown.strip():
            raise HttpError(400, "楼层正文不能为空")
        if max(len(html.encode()), len(markdown.encode())) > MAX_DOCUMENT_BYTES:
            raise HttpError(413, "单楼层正文超过 1 MiB")
        post_author = checked_text(post.get('author'), '楼层作者', 120)
        normalized_posts.append({
            'number': number, 'author': post_author,
            'name': checked_text(post.get('name'), '楼层作者', 120, post_author),
            'html': html or None, 'markdown': markdown or None,
            'url': urllib.parse.urlunsplit(parsed),
            'createdAt': checked_date(post.get('createdAt')), 'updatedAt': checked_date(post.get('updatedAt')),
        })
    if 1 not in seen_numbers:
        raise HttpError(400, "缺少主楼上下文")
    if mode == 'selected' and (not selection or any(n not in seen_numbers for n in selection)):
        raise HttpError(400, "未包含指定楼层正文")
    lists = {}
    for field, count, length in (('warnings', 100, 500), ('tags', 30, 50), ('uploads', MAX_UPLOADS_PER_IMPORT, 36)):
        values = raw.get(field, [])
        if not isinstance(values, list) or len(values) > count:
            raise HttpError(400, f"{field}列表无效")
        lists[field] = list(dict.fromkeys(checked_text(item, field, length).strip() for item in values))
        if any(not isinstance(item, str) for item in values):
            raise HttpError(400, f"{field}列表无效")
    if any(not UUID_RE.fullmatch(uid) for uid in lists['uploads']):
        raise HttpError(400, "图片上传凭证格式无效")
    total = raw.get('totalPosts')
    if total is not None and (type(total) is not int or not len(posts) <= total <= 2147483647):
        raise HttpError(400, "楼层总数无效")
    if type(raw.get('incomplete', False)) is not bool:
        raise HttpError(400, "完整性标记无效")
    return {
        'url': urllib.parse.urlunsplit(parsed_url), 'title': title, 'author': author,
        'mode': mode, 'selection': sorted(set(selection)),
        'posts': sorted(normalized_posts, key=lambda post: post['number']), 'totalPosts': total,
        'fetchedAt': checked_date(raw.get('fetchedAt')) or datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'warnings': lists['warnings'], 'incomplete': raw.get('incomplete', False),
        'collection': checked_text(raw.get('collection'), '合集', 100).strip(),
        'tags': [tag for tag in lists['tags'] if tag], 'uploads': lists['uploads'],
    }


def render_clipping_bundle(
    payload: dict[str, Any],
    staged_by_source: dict[str, dict[str, Any]],
    existing_attrs: dict[str, Any] | None = None,
    fallback_fetcher: Any = None,
) -> dict[str, Any]:
    """Produces index.md content, asset files map (filename -> bytes), and receipt metrics."""
    canon = canonical_url(payload["url"])
    all_image_urls: list[str] = []
    seen_img_urls: set[str] = set()
    for post in payload["posts"]:
        if post["html"]:
            for img_url in extract_image_urls_from_html(post["html"], post["url"]):
                if img_url not in seen_img_urls:
                    seen_img_urls.add(img_url)
                    all_image_urls.append(img_url)
                    if len(all_image_urls) > MAX_UPLOADS_PER_IMPORT:
                        raise HttpError(413, "单次导入最多 100 张图片")

    asset_files: dict[str, bytes] = {}
    url_to_local: dict[str, str] = {}
    failed_images: list[dict[str, str]] = []
    warnings = list(payload["warnings"])
    saved_count = 0
    total_bytes = sum(len(meta['data']) for meta in staged_by_source.values())
    if total_bytes > MAX_BUNDLE_IMAGE_BYTES:
        raise HttpError(413, "单次导入图片总量超过 100 MiB")
    fetch_deadline = time.monotonic() + MAX_FETCH_SECONDS

    for img_url in all_image_urls:
        staged = staged_by_source.get(img_url)
        if staged is not None:
            data = staged['data']
            rel_name = f"{staged['sha256']}{staged['ext']}"
            asset_files[rel_name] = data
            url_to_local[img_url] = f"assets/{rel_name}"
            saved_count += 1
            continue
        # Server-side fallback when browser couldn't upload an image
        if fallback_fetcher is not None:
            try:
                if time.monotonic() >= fetch_deadline:
                    raise HttpError(400, "本次图片补抓已超时")
                if fallback_fetcher is safe_fetch_image:
                    data, ext = fallback_fetcher(img_url, timeout=min(15, fetch_deadline - time.monotonic()))
                else:
                    data, ext = fallback_fetcher(img_url)
                if not data or len(data) > MAX_IMAGE_BYTES or detect_bitmap_ext(data) != ext:
                    raise HttpError(400, "图片格式或大小无效")
                total_bytes += len(data)
                if total_bytes > MAX_BUNDLE_IMAGE_BYTES:
                    raise HttpError(413, "单次导入图片总量超过 100 MiB")
                sha = hashlib.sha256(data).hexdigest()
                rel_name = f"{sha}{ext}"
                asset_files[rel_name] = data
                url_to_local[img_url] = f"assets/{rel_name}"
                saved_count += 1
                continue
            except Exception as exc:
                if isinstance(exc, HttpError) and exc.status == 413:
                    raise
                failed_images.append({"source": img_url, "error": "图片未能保存，请稍后重试"})
        else:
            failed_images.append({"source": img_url, "error": "图片未上传"})

    if failed_images:
        warnings.append(f"有 {len(failed_images)} 张图片未能本地保存")

    def resolve_image_md(abs_src: str, alt: str) -> str:
        if abs_src in url_to_local:
            return f"![{alt}]({url_to_local[abs_src]})"
        if safe_public_https_url(abs_src):
            return f"![{alt}]({escape_md_url(abs_src)})"
        # Non-HTTPS or unsafe image URLs must not remain as ![](...) or verify-export rejects them
        label = alt or "原图链接"
        if not LEGACY_MEDIA_RE.search(abs_src):
            return f"[图片：{label}]({escape_md_url(abs_src)})"
        return f"（图片未保存：{label}）"

    sections: list[str] = []
    for idx, post in enumerate(payload["posts"]):
        num = post["number"]
        if num == 1:
            heading = "## 主楼 · 上下文" if (payload["mode"] == "selected" and 1 not in payload["selection"]) else "## 主楼"
        else:
            heading = f"## 第 {num} 楼"
        display_author = escape_md_text(post["name"] or post["author"] or "匿名")
        meta_parts = [f"作者：{display_author}", f"[原楼层]({escape_md_url(post['url'])})"]
        ts = post["updatedAt"] or post["createdAt"]
        if ts:
            meta_parts.append(f"原文更新于 {ts}")
        meta_line = " · ".join(meta_parts)

        if post["html"]:
            body = convert_html_to_markdown(post["html"], post["url"], resolve_image_md)
        else:
            body = (post["markdown"] or "").strip()

        if LEGACY_MEDIA_RE.search(body):
            body = LEGACY_MEDIA_RE.sub("legacy-media-removed", body)

        section_md = f"{heading}\n\n{meta_line}\n\n{body}".strip()
        if idx > 0:
            sections.append("---\n\n" + section_md)
        else:
            sections.append(section_md)

    if warnings:
        warn_lines = "\n".join(f"- {escape_md_text(w)}" for w in warnings)
        sections.append(f"---\n\n### 保存说明\n\n{warn_lines}")

    existing = existing_attrs or {}
    merged_collection = payload["collection"] or str(existing.get("collection") or "")
    existing_tags = list(existing.get("tags") or [])
    merged_tags: list[str] = []
    for t in [*existing_tags, *payload["tags"]]:
        if t not in merged_tags:
            merged_tags.append(t)

    if len(merged_tags) > 1000:
        raise HttpError(400, "合并后的标签超过 1000 个")
    attrs = {
        "title": payload["title"],
        "sourceUrl": payload["url"],
        "canonicalUrl": canon,
        "author": payload["author"],
        "date": payload["fetchedAt"],
        "collection": merged_collection[:200],
        "tags": merged_tags,
        "archived": existing.get("archived", False),
        "mode": payload["mode"],
        "notes": existing.get("notes") or "",
    }

    body_text = "\n\n".join(sections)
    full_md = serialize_frontmatter(attrs) + "\n\n" + body_text + "\n"
    if len(full_md.encode("utf-8")) > MAX_DOCUMENT_BYTES:
        raise HttpError(400, "生成后的 Markdown 正文超过 1 MiB，请缩小保存楼层范围")

    return {
        "canonicalUrl": canon,
        "markdown": full_md,
        "bodyText": body_text,
        "assets": asset_files,
        "postsCount": len(payload["posts"]),
        "images": {
            "saved": saved_count,
            "total": len(all_image_urls),
            "failed": failed_images,
        },
        "warnings": warnings,
        "partial": bool(payload["incomplete"] or failed_images or warnings),
    }


class GitContentPublisher:
    """Serialize additive file updates and preserve commits when publication needs repair."""

    def __init__(self, bare_repo: Path, worktree: Path, lock_file: Path, branch: str = 'main',
                 content_root: Path | None = None, require_deploy_marker: bool = True) -> None:
        for path in (bare_repo, worktree, lock_file):
            check_path(path)
        if content_root is not None:
            check_path(content_root)
        if (not branch or branch.startswith('-') or '..' in branch or '@{' in branch
                or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9/._-]*', branch)):
            raise ValueError('Invalid content branch')
        paths = [bare_repo, worktree, lock_file]
        if content_root is not None:
            paths.append(content_root)
        if any(a == b or a in b.parents or b in a.parents for i, a in enumerate(paths) for b in paths[i + 1:]):
            raise ValueError('Storage paths must not overlap')
        self.bare_repo, self.worktree, self.lock_file = bare_repo, worktree, lock_file
        self.branch, self.content_root = branch, content_root
        self.require_deploy_marker = require_deploy_marker
        self.pending_path = lock_file.with_name(lock_file.name + '.pending.json')

    def _run_git(self, args: list[str], cwd: Path | None = None, check: bool = True) -> subprocess.CompletedProcess[str]:
        try:
            proc = subprocess.run(['git', *args], cwd=str(cwd or self.worktree), capture_output=True,
                                  text=True, timeout=150, env={
                                      **os.environ, 'GIT_TERMINAL_PROMPT': '0', 'LC_ALL': 'C',
                                      'GIT_AUTHOR_NAME': os.environ.get('GIT_AUTHOR_NAME', 'Personal Site'),
                                      'GIT_AUTHOR_EMAIL': os.environ.get('GIT_AUTHOR_EMAIL', 'content@example.invalid'),
                                      'GIT_COMMITTER_NAME': os.environ.get('GIT_COMMITTER_NAME', 'Personal Site'),
                                      'GIT_COMMITTER_EMAIL': os.environ.get('GIT_COMMITTER_EMAIL', 'content@example.invalid'),
                                  })
        except (OSError, subprocess.TimeoutExpired, UnicodeError) as exc:
            raise HttpError(503, "内容仓库操作未完成，请联系站长核查后重试") from exc
        if check and proc.returncode != 0:
            raise HttpError(503, "内容仓库操作未完成，请联系站长核查后重试")
        return proc

    def _live_matches(self, revision: str, slug: str) -> bool:
        if self.content_root is None:
            return not self.require_deploy_marker
        try:
            current = self.content_root / 'current'
            if not current.is_symlink():
                return False
            target = os.readlink(current)
            if target not in ('slot-a', 'slot-b'):
                return False
            slot = self.content_root / target
            check_path(slot, self.content_root)
            listing = self._run_git(['ls-tree', '-r', '-z', revision, '--', f'clippings/{slug}']).stdout
            entries = [item.split('\t', 1) for item in listing.split('\x00') if item]
            if not entries:
                return False
            for metadata, relative in entries:
                mode, kind, oid = metadata.split()
                if mode not in ('100644', '100755') or kind != 'blob':
                    return False
                file = slot / relative
                check_path(file, slot)
                if not file.is_file() or self._run_git(['hash-object', '--', str(file)]).stdout.strip() != oid:
                    return False
            return True
        except (HttpError, OSError, ValueError):
            return False

    def _push_pending(self, revision: str, slug: str) -> None:
        remote = self._run_git(['rev-parse', f'refs/remotes/origin/{self.branch}']).stdout.strip()
        if remote != revision and self._run_git(['merge-base', '--is-ancestor', remote, revision], check=False).returncode != 0:
            raise HttpError(409, "远端已变化；导入提交已保留，请联系站长核对后重试")
        push = self._run_git(['push', 'origin', f'HEAD:refs/heads/{self.branch}'], check=False)
        marker = '校验通过，已原子切换活动槽' in push.stdout + push.stderr
        live = self._live_matches(revision, slug)
        # A post-receive failure does not reject the Git ref. Never rewrite that ref.
        if (push.returncode != 0 or not live
                or (self.require_deploy_marker and not marker and not (remote == revision and self.content_root is not None))):
            raise HttpError(503, "导入提交已保留，发布尚未确认；请联系站长检查部署钩子并完成部署后重试")
        atomic_write(self.pending_path, b'{"state":"idle"}', self.lock_file.parent)

    def _ensure_worktree(self) -> None:
        check_path(self.bare_repo)
        if self._run_git(['rev-parse', '--is-bare-repository'], cwd=self.bare_repo).stdout.strip() != 'true':
            raise HttpError(409, "请为导入器配置独立的内容裸仓库")
        self._run_git(['check-ref-format', f'refs/heads/{self.branch}'], cwd=self.bare_repo)
        check_path(self.worktree)
        if not (self.worktree / '.git').exists():
            if self.worktree.exists() and (not self.worktree.is_dir() or any(self.worktree.iterdir())):
                raise HttpError(409, "导入器工作目录非空，请先核对已有文件")
            self.worktree.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            self._run_git(['clone', '--no-hardlinks', '--branch', self.branch, '--', str(self.bare_repo), str(self.worktree)],
                          cwd=self.worktree.parent)
        check_path(self.worktree / '.git', self.worktree)
        if not (self.worktree / '.git').is_dir():
            raise HttpError(409, "导入器需要独立克隆目录")
        if self._run_git(['rev-parse', '--show-toplevel']).stdout.strip() != str(self.worktree):
            raise HttpError(409, "导入器工作目录不匹配")
        if self._run_git(['symbolic-ref', '--quiet', '--short', 'HEAD'], check=False).stdout.strip() != self.branch:
            raise HttpError(409, "导入器工作分支不匹配")
        remote = self._run_git(['remote', 'get-url', '--push', 'origin']).stdout.strip()
        fetch_remote = self._run_git(['remote', 'get-url', 'origin']).stdout.strip()
        if remote != str(self.bare_repo) or fetch_remote != str(self.bare_repo):
            raise HttpError(409, "导入器内容远端不匹配")
        if self._run_git(['status', '--porcelain', '--untracked-files=all']).stdout.strip():
            raise HttpError(409, "导入器工作目录有未提交改动，已保留，请先核对")
        self._run_git(['fetch', 'origin', f'refs/heads/{self.branch}:refs/remotes/origin/{self.branch}'])
        if self.pending_path.exists():
            try:
                pending = json.loads(read_file(self.pending_path, 4096, self.lock_file.parent))
                if pending['state'] == 'pending':
                    revision, slug = pending['revision'], pending['slug']
                    if (not re.fullmatch(r'[a-f0-9]{40,64}', revision) or not valid_slug(slug)
                            or self._run_git(['rev-parse', 'HEAD']).stdout.strip() != revision):
                        raise ValueError('Pending commit mismatch')
                    self._push_pending(revision, slug)
                elif pending['state'] != 'idle':
                    raise ValueError('Pending state')
            except (OSError, ValueError, KeyError, TypeError) as exc:
                raise HttpError(409, "发布恢复记录无效，请联系站长核对保留的提交") from exc
        head = self._run_git(['rev-parse', 'HEAD']).stdout.strip()
        remote_ref = f'refs/remotes/origin/{self.branch}'
        if head != self._run_git(['rev-parse', remote_ref]).stdout.strip():
            if self._run_git(['merge-base', '--is-ancestor', 'HEAD', remote_ref], check=False).returncode != 0:
                raise HttpError(409, "工作目录存在未发布提交或分叉，已保留，请先核对")
            self._run_git(['merge', '--ff-only', remote_ref])

    def _find_existing_by_canonical(self, canon: str) -> tuple[str | None, dict[str, Any] | None, set[str]]:
        directory = self.worktree / 'clippings'
        check_path(directory, self.worktree)
        if not directory.exists():
            return None, None, set()
        entries = [entry for entry in sorted(directory.iterdir()) if not entry.name.startswith('.')]
        existing_slugs = {entry.stem if entry.suffix == '.md' else entry.name for entry in entries}
        matches = []
        for entry in entries:
            check_path(entry, self.worktree)
            slug = entry.stem if entry.is_file() and entry.suffix == '.md' else entry.name
            if not valid_slug(slug):
                raise HttpError(409, "已有收藏目录名称无效，请先核对")
            file = entry / 'index.md' if entry.is_dir() else entry
            if not file.is_file():
                continue
            try:
                attrs = parse_existing_frontmatter(read_file(file, MAX_DOCUMENT_BYTES, self.worktree).decode('utf-8'))
                source = attrs.get('canonicalUrl') or attrs.get('sourceUrl')
                if source and canonical_url(source) == canon:
                    if not entry.is_dir():
                        raise HttpError(409, "已有收藏采用单文件布局，请先人工迁移为目录布局")
                    matches.append((slug, attrs))
            except UnicodeError as exc:
                raise HttpError(409, "已有收藏文件编码无效") from exc
        if len(matches) > 1:
            raise HttpError(409, "已有收藏的规范来源重复，请先核对")
        return (*matches[0], existing_slugs) if matches else (None, None, existing_slugs)

    def publish(self, payload: dict[str, Any], staged_by_source: dict[str, dict[str, Any]],
                fallback_fetcher: Any = None) -> dict[str, Any]:
        with exclusive_lock(self.lock_file):
            self._ensure_worktree()
            canon = canonical_url(payload['url'])
            existing_slug, existing_attrs, existing_slugs = self._find_existing_by_canonical(canon)
            slug = existing_slug or make_slug(payload['url'], canon, existing_slugs)
            if not valid_slug(slug):
                raise HttpError(400, "收藏目录名称无效")
            rendered = render_clipping_bundle(payload, staged_by_source, existing_attrs, fallback_fetcher)
            directory = self.worktree / 'clippings' / slug
            check_path(directory, self.worktree)
            markdown = directory / 'index.md'
            unchanged = False
            if existing_slug and markdown.is_file():
                attrs, body = split_frontmatter(read_file(markdown, MAX_DOCUMENT_BYTES, self.worktree).decode())
                new_attrs = parse_existing_frontmatter(rendered['markdown'])
                unchanged = ({key: value for key, value in attrs.items() if key != 'date'} ==
                             {key: value for key, value in new_attrs.items() if key != 'date'} and
                             body.strip() == rendered['bodyText'].strip())
                for name, data in rendered['assets'].items():
                    asset = directory / 'assets' / name
                    if not asset.exists() or read_file(asset, MAX_IMAGE_BYTES, self.worktree) != data:
                        unchanged = False
            if unchanged and not self._live_matches(self._run_git(['rev-parse', 'HEAD']).stdout.strip(), slug):
                raise HttpError(503, "收藏提交已存在，活动槽尚未确认，请联系站长核对部署")
            if not unchanged:
                for name, data in rendered['assets'].items():
                    if not re.fullmatch(r'[a-f0-9]{64}\.(?:png|jpg|webp|gif|avif)', name):
                        raise HttpError(400, "图片文件名称无效")
                    atomic_write(directory / 'assets' / name, data, self.worktree)
                # Assets are content-addressed and retained; replace the manifest last.
                atomic_write(markdown, rendered['markdown'].encode('utf-8'), self.worktree)
                self._run_git(['add', '--', f'clippings/{slug}'])
                if self._run_git(['diff', '--cached', '--quiet'], check=False).returncode != 0:
                    title = re.sub(r'[\r\n\x00-\x1f\x7f-\x9f]', ' ', payload['title'])[:72]
                    self._run_git(['commit', '-m', f'feat(clippings): 导入收藏 {title}'])
                    revision = self._run_git(['rev-parse', 'HEAD']).stdout.strip()
                    pending = {'state': 'pending', 'revision': revision, 'slug': slug}
                    atomic_write(self.pending_path, json.dumps(pending).encode(), self.lock_file.parent)
                    self._push_pending(revision, slug)
                else:
                    unchanged = True
            return {'partial': rendered['partial'], 'unchanged': unchanged, 'duplicate': existing_slug is not None,
                    'href': f'/clippings/{slug}', 'posts': rendered['postsCount'],
                    'images': rendered['images'], 'warnings': rendered['warnings']}


def valid_slug(slug: Any) -> bool:
    return isinstance(slug, str) and len(slug) <= 100 and SLUG_RE.fullmatch(slug) is not None


def load_json(data: bytes) -> Any:
    def object_pairs(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate field')
            result[key] = value
        return result

    def invalid_constant(_value):
        raise ValueError('Invalid number')

    try:
        return json.loads(data.decode('utf-8'), object_pairs_hook=object_pairs, parse_constant=invalid_constant)
    except (UnicodeError, ValueError, RecursionError) as exc:
        raise HttpError(400, "JSON 格式无效") from exc


def create_handler(allowed_token_hashes: list[str], upload_store: UploadStore,
                   publisher: GitContentPublisher, fallback_fetcher: Any = None):
    class ClippingImportHandler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def setup(self) -> None:
            super().setup()
            self.connection.settimeout(15)

        def version_string(self) -> str:
            return 'clipping-importer'

        def log_message(self, _format: str, *args: Any) -> None:
            # BaseHTTPRequestHandler otherwise logs source URLs and query parameters.
            pass

        def send_error(self, code: int, message=None, explain=None) -> None:
            self._send_json(code, {'error': '请求无效或方法不受支持'})

        def _send_json(self, status: int, body: dict[str, Any]) -> None:
            encoded = json.dumps(body, ensure_ascii=True, allow_nan=False).encode('utf-8')
            self.close_connection = True
            self.send_response(status)
            for key, value in {'Content-Type': 'application/json; charset=utf-8',
                               'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
                               'Connection': 'close', 'Content-Length': str(len(encoded))}.items():
                self.send_header(key, value)
            self.end_headers()
            try:
                self.wfile.write(encoded)
            except OSError:
                pass

        def _target(self) -> urllib.parse.SplitResult:
            try:
                if len(self.path) > 8192 or not self.path.startswith('/') or self.path.startswith('//'):
                    raise ValueError('Target')
                parsed = urllib.parse.urlsplit(self.path)
                if parsed.fragment or parsed.netloc or parsed.scheme:
                    raise ValueError('Target')
                return parsed
            except ValueError as exc:
                raise HttpError(400, "请求地址无效") from exc

        def _read_bounded(self, limit: int) -> bytes:
            lengths = self.headers.get_all('Content-Length', [])
            if self.headers.get_all('Transfer-Encoding', []):
                raise HttpError(400, "不支持 Transfer-Encoding，请提供 Content-Length")
            if len(lengths) != 1 or not re.fullmatch(r'[0-9]{1,10}', lengths[0]):
                raise HttpError(400, "需要唯一有效的 Content-Length")
            length = int(lengths[0])
            if length > limit:
                raise HttpError(413, "上传内容超过大小限制")
            chunks, remaining = [], length
            deadline = time.monotonic() + 15
            try:
                while remaining:
                    timeout = deadline - time.monotonic()
                    if timeout <= 0:
                        raise HttpError(408, "读取请求正文超时")
                    self.connection.settimeout(timeout)
                    part = self.rfile.read1(min(remaining, 65536))
                    if not part:
                        raise HttpError(400, "请求正文不完整")
                    chunks.append(part)
                    remaining -= len(part)
            finally:
                self.connection.settimeout(15)
            return b''.join(chunks)

        def do_GET(self) -> None:
            try:
                if self._target().path == '/healthz':
                    self._send_json(200, {'ok': True})
                else:
                    self._send_json(405, {'error': '仅支持 POST 请求'})
            except HttpError as exc:
                self._send_json(exc.status, {'error': exc.message})

        def do_POST(self) -> None:
            try:
                target = self._target()
                if target.path != '/api/clippings/import':
                    raise HttpError(404, 'Not Found')
                if len(self.headers.get_all('Authorization', [])) != 1:
                    raise HttpError(401, "需要唯一的收藏导入令牌")
                token_hash = verify_bearer_token(self.headers.get('Authorization'), allowed_token_hashes)
                if len(self.headers.get_all('Content-Type', [])) != 1:
                    raise HttpError(415, "需要唯一的 Content-Type")
                content_type = self.headers['Content-Type'].split(';', 1)[0].strip().lower()
                if content_type == 'application/octet-stream':
                    try:
                        query = urllib.parse.parse_qs(target.query, keep_blank_values=True, max_num_fields=2, strict_parsing=True)
                    except ValueError as exc:
                        raise HttpError(400, "图片参数无效") from exc
                    if (set(query) - {'source', 'name'} or any(len(values) != 1 for values in query.values())
                            or not query.get('source')):
                        raise HttpError(400, "图片参数无效")
                    source = query['source'][0]
                    validate_source_url(source)
                    name = checked_text(query.get('name', ['clipping-image'])[0], '图片名称', 150)
                    result = upload_store.stage(token_hash, source, name, self._read_bounded(MAX_IMAGE_BYTES))
                elif content_type == 'application/json':
                    if target.query:
                        raise HttpError(400, "JSON 导入不接受查询参数")
                    data = load_json(self._read_bounded(MAX_JSON_BYTES))
                    if isinstance(data, dict) and data.get('action') == 'ping':
                        self._send_json(200, {'ok': True, 'format': 1, 'message': '收藏库连接成功'})
                        return
                    payload = validate_import_payload(data)
                    staged = upload_store.resolve_for_token(token_hash, payload['uploads'])
                    result = publisher.publish(payload, staged, fallback_fetcher=fallback_fetcher)
                else:
                    raise HttpError(415, "请发送 JSON 正文或图片文件")
                self._send_json(200, result)
            except HttpError as exc:
                self._send_json(exc.status, {'error': exc.message})
            except (TimeoutError, socket.timeout):
                self._send_json(408, {'error': '读取请求正文超时'})
            except Exception as exc:
                sys.stderr.write(f'[clipping-importer] request failed ({type(exc).__name__})\n')
                self._send_json(500, {'error': '收藏导入服务异常'})

    return ClippingImportHandler


class BoundedHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    block_on_close = False
    request_queue_size = 8

    def __init__(self, address, handler, max_workers: int = 4):
        self.workers = threading.BoundedSemaphore(max_workers)
        if ':' in address[0]:
            self.address_family = socket.AF_INET6
        super().__init__(address, handler)

    def process_request(self, request, client_address) -> None:
        if not self.workers.acquire(blocking=False):
            try:
                request.settimeout(1)
                request.sendall(b'HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
            except OSError:
                pass
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.workers.release()
            raise

    def process_request_thread(self, request, client_address) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.workers.release()


def listen_address(host: str, raw_port: str) -> tuple[str, int]:
    try:
        address = ipaddress.ip_address(host)
        port = int(raw_port)
        if not address.is_loopback or not 1 <= port <= 65535:
            raise ValueError('Address')
        return str(address), port
    except ValueError as exc:
        raise ValueError('Importer must bind to a literal loopback address and a valid port') from exc


def main() -> None:
    os.umask(0o077)
    address = listen_address(os.environ.get('CLIPPING_IMPORTER_HOST', '127.0.0.1'),
                             os.environ.get('CLIPPING_IMPORTER_PORT', '5182'))
    allowed_hashes = parse_token_hashes(os.environ.get('CLIPPING_IMPORT_TOKEN_SHA256', ''))
    if not allowed_hashes:
        raise ValueError('No token hashes configured')
    bare_repo = env_path('CONTENT_BARE_REPO', '/opt/personal-site/content.git')
    worktree = env_path('CONTENT_WORKTREE', '/var/lib/personal-site-clipping-importer/content-worktree')
    upload_dir = env_path('CLIPPING_UPLOAD_DIR', '/var/lib/personal-site-clipping-importer/uploads')
    lock_file = env_path('CLIPPING_LOCK_FILE', '/var/lib/personal-site-clipping-importer/importer.lock')
    content_root = env_path('CONTENT_HOST_ROOT', '/opt/personal-site/content-root')
    for path in (bare_repo, worktree, lock_file, content_root):
        if path == upload_dir or path in upload_dir.parents or upload_dir in path.parents:
            raise ValueError('Upload directory must be isolated')
    fetch_images = os.environ.get('CLIPPING_FETCH_IMAGES', '0')
    if fetch_images not in ('0', '1'):
        raise ValueError('Invalid image fetch setting')
    publisher = GitContentPublisher(bare_repo, worktree, lock_file,
                                    branch=os.environ.get('CONTENT_GIT_BRANCH', 'main'), content_root=content_root)
    handler = create_handler(allowed_hashes, UploadStore(upload_dir), publisher,
                             fallback_fetcher=safe_fetch_image if fetch_images == '1' else None)
    server = BoundedHTTPServer(address, handler)
    sys.stderr.write('[clipping-importer] listening on loopback\n')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, HttpError):
        sys.stderr.write('[clipping-importer] startup failed; check private service configuration\n')
        sys.exit(1)
