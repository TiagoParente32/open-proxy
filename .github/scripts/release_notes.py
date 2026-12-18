#!/usr/bin/env python3
"""Write the changelog entry for a release.

Run by the release workflow after the version bump, before the bump commit:

    python3 .github/scripts/release_notes.py --version 1.0.37 \
        --repo owner/name --notes-out release-notes.md

It collects the pull requests merged since the previous tag (squash-merge
subjects end in "(#123)") and takes each one's "## Release notes" section —
the user-facing wording the PR template asks for. A PR that leaves the
section empty falls back to its title, unless the title is a conventional
"ci:", "chore:", "docs:", "test:" or "build:" one; "none" leaves a PR out.

The entry is prepended to CHANGELOG.md, which the app bundles for its
"What's New" dialog, and written to --notes-out for the GitHub Release body.
Needs `git` and an authenticated `gh` (GH_TOKEN) on the PATH.
"""
import argparse
import datetime
import json
import re
import subprocess
from pathlib import Path

CHANGELOG = Path(__file__).resolve().parents[2] / "CHANGELOG.md"
HEADER = (
    "# Changelog\n\n"
    "What changed in each OpenProxy release. The release workflow writes each\n"
    "entry from the \"Release notes\" section of the pull requests it ships, and\n"
    "the app shows it in its \"What's New\" dialog after an update.\n"
)
SKIP = {"none", "n/a", "na", "-", "no", "nothing"}
# Titles of changes users won't notice, left out when there are no notes.
INTERNAL_TITLE = re.compile(r"^(ci|chore|docs|test|tests|build|style|refactor)(\([^)]*\))?!?:", re.I)


def run(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def previous_tag():
    try:
        return run("git", "describe", "--tags", "--abbrev=0", "--match", "v*", "HEAD").strip()
    except subprocess.CalledProcessError:
        return None


def merged_prs(since):
    """PR numbers merged since `since`, oldest first, from squash-merge
    subjects ("Title (#12)") and merge commits ("Merge pull request #12")."""
    rng = f"{since}..HEAD" if since else "HEAD"
    numbers = []
    for subject in reversed(run("git", "log", rng, "--format=%s").splitlines()):
        m = re.search(r"\(#(\d+)\)\s*$", subject) or re.match(r"Merge pull request #(\d+)", subject)
        if m and int(m.group(1)) not in numbers:
            numbers.append(int(m.group(1)))
    return numbers


def release_notes_section(body):
    """The lines under "## Release notes", up to the next heading, without
    HTML comments. None when the section is missing or left empty."""
    body = re.sub(r"<!--.*?-->", "", body or "", flags=re.S)
    m = re.search(r"^##\s+Release notes\s*$(.*?)(?=^#{1,2}\s|\Z)", body, flags=re.M | re.S | re.I)
    if not m:
        return None
    text = m.group(1).strip()
    return text or None


def to_items(text):
    """Bullets stay bullets (indented lines continue the one above); plain
    paragraphs become one item each."""
    items, current = [], None
    for line in text.splitlines():
        if re.match(r"^\s*[-*]\s+", line):
            current = re.sub(r"^\s*[-*]\s+", "", line).strip()
            items.append(current)
        elif not line.strip():
            current = None
        elif current is not None:
            items[-1] += " " + line.strip()
        else:
            current = line.strip()
            items.append(current)
    return [i for i in items if i]


def pr_items(repo, number):
    pr = json.loads(run("gh", "pr", "view", str(number), "--repo", repo, "--json", "title,body,url"))
    section = release_notes_section(pr.get("body"))
    if section and section.strip().strip(".").lower() in SKIP:
        return []
    if not section and INTERNAL_TITLE.match(pr["title"]):
        return []
    items = to_items(section) if section else [pr["title"].strip()]
    link = f"([#{number}]({pr['url']}))"
    return [f"{item} {link}" for item in items]


def prepend_entry(version, items):
    text = CHANGELOG.read_text() if CHANGELOG.exists() else HEADER
    if re.search(rf"^##\s+v?{re.escape(version)}\b", text, flags=re.M):
        return False  # already written, e.g. a re-run of the workflow
    date = datetime.date.today().isoformat()
    entry = f"## {version} — {date}\n\n" + "".join(f"- {i}\n" for i in items) + "\n"
    first = re.search(r"^## ", text, flags=re.M)
    text = text[:first.start()] + entry + text[first.start():] if first else text.rstrip("\n") + "\n\n" + entry
    CHANGELOG.write_text(text)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    ap.add_argument("--repo", required=True)
    ap.add_argument("--notes-out", required=True)
    args = ap.parse_args()

    since = previous_tag()
    items = [i for n in merged_prs(since) for i in pr_items(args.repo, n)]
    if items and not prepend_entry(args.version, items):
        print(f"CHANGELOG.md already has {args.version}; left as is")
    elif items:
        print(f"CHANGELOG.md: {len(items)} item(s) for {args.version} since {since or 'the start'}")
    else:
        print(f"No user-facing changes since {since or 'the start'}; CHANGELOG.md left as is")
    notes = "## What's new\n\n" + "".join(f"- {i}\n" for i in items) if items else ""
    Path(args.notes_out).write_text(notes)


if __name__ == "__main__":
    main()
