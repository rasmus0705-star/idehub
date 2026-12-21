"""Dry-run or import notes from the original IdéHub items table."""
import argparse
from contextlib import closing
import datetime as dt
import json
import os
from pathlib import Path
import re
import sqlite3
import unicodedata
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import uuid

NAMESPACE = uuid.UUID("80883832-b1c4-435b-ae03-d2ef789cd114")
STATUSES = {"idé": "new", "aktiv": "active", "færdig": "done",
            "afsluttet": "done", "droppet": "dropped", "overvejes": "considering"}


def slugify(name):
    name = name.lower().translate(str.maketrans({"æ": "ae", "ø": "oe", "å": "aa"}))
    return re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", name)).strip("-")


def load_notes(path):
    if not path.is_file():
        raise SystemExit(f"SQLite-filen findes ikke: {path}")
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.row_factory = sqlite3.Row
        return [dict(row) for row in db.execute(
            "SELECT id, text, project, status, event_date, event_is_allday, created_at FROM items ORDER BY created_at, id")]


def config():
    values = {}
    file = Path(".env")
    if file.exists():
        for line in file.read_text(encoding="utf-8-sig").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                name, value = line.split("=", 1)
                values[name.strip()] = value.strip().strip("'\"")
    values.update(os.environ)
    return values


def api_request(base, key, path, body=None, prefer=None):
    headers = {"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    if prefer:
        headers["Prefer"] = prefer
    data = None if body is None else json.dumps(body).encode()
    with urlopen(Request(base + path, data=data, headers=headers), timeout=20) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def owner_id(base, key, email):
    page = 1
    while True:
        response = api_request(base, key, "/auth/v1/admin/users?" + urlencode({"page": page, "per_page": 100}))
        users = response["users"]
        for user in users:
            if user.get("email", "").lower() == email.lower():
                return user["id"]
        if len(users) < 100:
            raise SystemExit("Brugeren findes ikke i Supabase.")
        page += 1


def note_rows(notes, projects, user_id):
    for note in notes:
        title, _, body = note["text"].strip().partition("\n")
        if len(title) > 80:
            body = "\n".join(part for part in (title[80:].strip(), body) if part)
        created = dt.datetime.fromisoformat(note["created_at"].replace("Z", "+00:00"))
        if created.tzinfo is None:
            created = created.replace(tzinfo=dt.timezone.utc)
        yield {"title": title[:80], "body": body, "project_id": projects.get(slugify(note["project"])),
               "status": STATUSES.get(note["status"].lower(), "new"), "created_at": created.isoformat(),
               "last_viewed_at": created.isoformat(),
               "client_id": str(uuid.uuid5(NAMESPACE, user_id + ":" + note["id"])), "user_id": user_id}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    parser.add_argument("--user-email", required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    notes = load_notes(args.db)
    names = {slugify(note["project"]): note["project"] for note in notes if note["project"] and note["project"] != "Andet"}
    print(f"{len(notes)} noter, {len(names)} projektbetegnelser")
    if not args.apply:
        for note in notes[:10]:
            print(note["created_at"], note["project"], note["text"].splitlines()[0][:80] if note["text"] else "")
        return
    env = config()
    base, key = env.get("SUPABASE_URL", "").rstrip("/"), env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base.startswith("https://") or not key:
        raise SystemExit("Udfyld SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY lokalt.")
    uid = owner_id(base, key, args.user_email)
    for slug, name in names.items():
        api_request(base, key, "/rest/v1/hub_projects?on_conflict=user_id,slug",
                    {"user_id": uid, "slug": slug, "name": name[:80]}, "resolution=ignore-duplicates")
    projects = api_request(base, key, "/rest/v1/hub_projects?" + urlencode({"user_id": f"eq.{uid}", "select": "id,slug"}))
    rows = list(note_rows(notes, {p["slug"]: p["id"] for p in projects}, uid))
    for offset in range(0, len(rows), 100):
        api_request(base, key, "/rest/v1/hub_ideas?on_conflict=client_id", rows[offset:offset+100], "resolution=ignore-duplicates")
    print("Import gennemført.")


if __name__ == "__main__":
    main()
