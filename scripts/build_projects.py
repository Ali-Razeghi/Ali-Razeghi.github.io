#!/usr/bin/env python3
"""Build a static, rate-limit-friendly portfolio manifest from public GitHub repositories.

Python standard library only. Run on GitHub Actions or locally with a token.
"""
from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

OWNER = "Ali-Razeghi"
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "projects.json"
CURATED = ROOT / "data" / "project-media.json"
SUPPORTED = {".gif", ".png", ".jpg", ".jpeg", ".webp"}
MAX_IMAGE_BYTES = 12 * 1024 * 1024
EXCLUDED = {"ali-razeghi.github.io"}


def github_json(url: str):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "Ali-Razeghi-portfolio-gallery"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(url, headers=headers)
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                return json.load(response)
        except (HTTPError, URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(1.5 * (attempt + 1))


def get_repositories():
    result = []
    for page in range(1, 12):
        url = f"https://api.github.com/users/{OWNER}/repos?per_page=100&page={page}&sort=pushed"
        batch = github_json(url)
        if not isinstance(batch, list):
            raise RuntimeError("Unexpected GitHub repository response")
        result.extend(batch)
        if len(batch) < 100:
            break
    return [r for r in result if not r.get("fork") and not r.get("archived")
            and not r.get("private") and r["name"].lower() not in EXCLUDED]


def make_media(repo, path, alt="Scientific/project output"):
    suffix = Path(path).suffix.lower()
    branch = quote(repo.get("default_branch") or "main", safe="")
    encoded_path = "/".join(quote(s, safe="") for s in path.split("/"))
    return {"url": f"https://raw.githubusercontent.com/{OWNER}/{quote(repo['name'],safe='')}/{branch}/{encoded_path}",
            "type": "gif" if suffix == ".gif" else "image", "alt": alt,
            "source_path": path}


def pick_file(repo, files, overrides):
    # Overrides point to verified current repository assets. If removed, fall back gracefully.
    desired = overrides.get(repo["name"].lower(), {}).get("source_path")
    valid = {f["path"]: f for f in files if f.get("type") == "blob"
             and Path(f["path"]).suffix.lower() in SUPPORTED
             and 0 < f.get("size", 0) <= MAX_IMAGE_BYTES}
    if desired in valid:
        return desired
    if not valid:
        return None

    def score(path):
        p = path.lower()
        base = Path(p).name
        extension = Path(p).suffix
        score_value = 0
        if base in ("portfolio.gif", "portfolio.webp", "portfolio.png", "portfolio.jpg"):
            score_value += 1000
        if base.startswith(("portfolio_", "portfolio-")):
            score_value += 800
        if extension == ".gif":
            score_value += 350
        if any(s in p for s in ("demo", "preview", "output", "results", "figure", "plot", "visual", "banner", "docs/experiment")):
            score_value += 100
        if p.startswith(("assets/", "figures/", "results/", "docs/")):
            score_value += 35
        if any(s in p for s in ("icon", "logo", "badge", "avatar", "qr", "screenshot_test", "test_fixture")):
            score_value -= 500
        score_value -= len(p) / 1000
        return score_value

    return max(valid, key=lambda f: (score(f), f))


def discover_media(repo, overrides):
    branch = quote(repo.get("default_branch") or "main", safe="")
    url = f"https://api.github.com/repos/{OWNER}/{quote(repo['name'],safe='')}/git/trees/{branch}?recursive=1"
    try:
        payload = github_json(url)
        if payload.get("truncated"):
            print(f"WARNING: truncated repository tree: {repo['name']}")
        images = payload.get("tree", [])
        choice = pick_file(repo, images, overrides)
        return make_media(repo, choice) if choice else None
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        print(f"WARNING: could not inspect {repo['name']}: {exc}")
        override = overrides.get(repo["name"].lower())
        if override and override.get("source_path"):
            return make_media(repo, override["source_path"], override.get("alt", "Project output"))
        return None


def build():
    overrides = json.loads(CURATED.read_text(encoding="utf-8"))
    repos = get_repositories()
    out = []
    for repo in repos:
        item = {key: repo.get(key) for key in
                ("name", "description", "html_url", "pushed_at", "language", "topics", "fork", "archived", "private")}
        item["media"] = discover_media(repo, overrides)
        out.append(item)
        print(f"{repo['name']}: {item['media']['source_path'] if item['media'] else '(fallback illustration)'}")
    out.sort(key=lambda repo: repo.get("pushed_at") or "", reverse=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps({"generated_at": datetime.now(timezone.utc).isoformat(),
                                  "projects": out}, indent=2, ensure_ascii=False) + "\n",
                      encoding="utf-8")
    print(f"Wrote {len(out)} repositories to {OUTPUT}")


if __name__ == "__main__":
    build()
