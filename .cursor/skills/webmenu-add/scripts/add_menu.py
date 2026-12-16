#!/usr/bin/env python3
"""Insert a WebMenu row into every database in go/dev_secret/config.json."""

from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
from pathlib import Path


def workspace_root() -> Path:
    # .cursor/skills/webmenu-add/scripts/add_menu.py -> workspace root
    return Path(__file__).resolve().parents[4]


def safe_web_folder(folder: str) -> Path:
    """Resolve web/<folder> under workspace; reject path traversal."""
    raw = folder.strip().strip("/\\")
    if not raw:
        raise ValueError("folder가 비어 있습니다")
    if re.search(r"(^|/|\\)\.\.(/|\\|$)", raw) or raw.startswith(("..", "/", "\\")):
        raise ValueError(f"허용되지 않는 폴더 경로: {folder!r}")
    if Path(raw).is_absolute():
        raise ValueError(f"절대 경로는 사용할 수 없습니다: {folder!r}")

    root = workspace_root() / "web"
    target = (root / raw).resolve()
    try:
        target.relative_to(root.resolve())
    except ValueError as exc:
        raise ValueError(f"web/ 밖의 경로입니다: {folder!r}") from exc
    return target


def scaffold_child_page(folder: str, title: str) -> Path:
    """Create web/<WM_Folder>/index.html with dynamic top menu + menu title."""
    target_dir = safe_web_folder(folder)
    target_dir.mkdir(parents=True, exist_ok=True)
    page = target_dir / "index.html"
    safe_title = html.escape(title, quote=True)
    depth = len(Path(folder.strip().strip("/\\")).parts)
    asset_prefix = "../" * depth
    page.write_text(
        f"""<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{safe_title}</title>
    <link rel="stylesheet" href="{asset_prefix}css/intro.css" />
  </head>
  <body>
    <header class="site-nav" role="banner">
      <nav class="nav-inner" aria-label="주메뉴">
        <a class="nav-brand font-display" href="{asset_prefix}index.html">트립엔터</a>
        <div class="nav-dynamic" data-dynamic-menu aria-live="polite"></div>
      </nav>
    </header>
    <main style="padding: 5rem 1.25rem 2rem">
      <h1 class="font-display">{safe_title}</h1>
    </main>
    <script src="{asset_prefix}js/site-base.js"></script>
    <script src="{asset_prefix}js/menu.js?v=ytBtnWhite1" defer></script>
  </body>
</html>
""",
        encoding="utf-8",
    )
    return page


def load_all_databases(config_path: Path) -> list[dict]:
    with config_path.open(encoding="utf-8") as f:
        cfg = json.load(f)

    entries = cfg.get("databases")
    if not isinstance(entries, list) or not entries:
        legacy = cfg.get("database")
        if isinstance(legacy, dict):
            entries = [legacy]
        else:
            raise SystemExit(f"config에 databases 섹션이 없습니다: {config_path}")

    required = ("host", "port", "user", "password", "name")
    dbs: list[dict] = []
    for item in entries:
        if not isinstance(item, dict):
            continue
        missing = [k for k in required if k not in item]
        if missing:
            raise SystemExit(f"database 설정 누락: {', '.join(missing)}")
        dbs.append(item)
    if not dbs:
        raise SystemExit(f"유효한 databases 항목이 없습니다: {config_path}")
    return dbs


def db_label(db: dict) -> str:
    return f"debug={bool(db.get('debug', False))} {db['host']}:{db['port']}/{db['name']}"


def pick_primary(dbs: list[dict]) -> dict:
    for db in dbs:
        if bool(db.get("debug", False)):
            return db
    return dbs[0]


def mysql_escape(value: str) -> str:
    return (
        value.replace("\\", "\\\\")
        .replace("'", "\\'")
        .replace("\n", "\\n")
        .replace("\r", "\\r")
        .replace("\x00", "\\0")
    )


def run_mysql(db: dict, sql: str, *, batch: bool = True) -> subprocess.CompletedProcess[str]:
    cmd = [
        "mysql",
        f"--host={db['host']}",
        f"--port={db['port']}",
        f"--user={db['user']}",
        f"--password={db['password']}",
        "--default-character-set=utf8mb4",
        db["name"],
    ]
    if batch:
        cmd.extend(["--batch", "--raw", "--skip-column-names"])
    cmd.extend(["-e", sql])
    return subprocess.run(cmd, capture_output=True, text=True)


def clean_err(stderr: str | None) -> str:
    return "\n".join(
        line
        for line in (stderr or "").splitlines()
        if "Using a password on the command line" not in line
    ).strip()


def parent_clause(parent_id: int | None) -> str:
    if parent_id is None:
        return "WM_ParentId IS NULL"
    return f"WM_ParentId = {int(parent_id)}"


def fetch_siblings(db: dict, parent_id: int | None) -> list[tuple[int, int, str]]:
    sql = f"""
SELECT WM_Id, WM_SortOrder, WM_Title
FROM WebMenu
WHERE {parent_clause(parent_id)}
ORDER BY WM_SortOrder, WM_Id;
"""
    result = run_mysql(db, sql)
    err = clean_err(result.stderr)
    if result.returncode != 0:
        raise SystemExit(f"[{db_label(db)}] 형제 메뉴 조회 실패: {err or 'unknown'}")

    rows: list[tuple[int, int, str]] = []
    for line in (result.stdout or "").splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        rows.append((int(parts[0]), int(parts[1]), parts[2]))
    return rows


def resolve_region_name(region: str | None, folder: str | None) -> tuple[str | None, str | None]:
    """Normalize region via resolve_region.py. Returns (canonical_name, map_code)."""
    if region is None or str(region).strip() == "":
        return None, None

    script = Path(__file__).resolve().parent / "resolve_region.py"
    cmd = [sys.executable, str(script), "--query", str(region).strip()]
    if folder:
        cmd.extend(["--folder", str(folder).strip()])
    result = subprocess.run(cmd, capture_output=True, text=True)
    raw_out = (result.stdout or "").strip()
    if result.returncode != 0 and not raw_out:
        err = (result.stderr or "").strip() or "지역명 해석 실패"
        raise ValueError(err)

    try:
        payload = json.loads(raw_out)
    except json.JSONDecodeError as exc:
        raise ValueError(f"지역명 해석 결과 JSON 파싱 실패: {raw_out[:200]!r}") from exc

    status = payload.get("status")
    if status == "matched" and payload.get("region"):
        name = str(payload["region"])
        candidates = payload.get("candidates") or []
        map_code = None
        if candidates and candidates[0].get("code"):
            map_code = str(candidates[0]["code"])
        return name, map_code
    if status == "empty":
        return None, None

    lines = [
        f"지도 매칭 지역명 {region!r} 을(를) 지도 시·군·구로 확정하지 못했습니다.",
        payload.get("reason") or "",
        "비슷한 지도상 지역명:",
    ]
    candidates = payload.get("candidates") or []
    if not candidates:
        lines.append("  (없음)")
    for item in candidates:
        lines.append(
            f"  {item.get('index')}. {item.get('label')} ({item.get('name')}, code={item.get('code')})"
        )
    lines.append(
        "스킬 절차: 위 목록을 보여 준 뒤 번호 선택 또는 올바른 시·군·구명을 다시 입력받아 "
        "resolve_region.py로 재검증한 다음, 확정된 name만 --region 으로 넣으세요."
    )
    raise ValueError("\n".join(line for line in lines if line is not None))


def lookup_region_id(db: dict, map_code: str | None, region_name: str | None) -> int | None:
    """Resolve MapRegion.MR_Id by map code (preferred) or name."""
    if map_code:
        sql = f"SELECT MR_Id FROM MapRegion WHERE MR_MapCode = '{mysql_escape(map_code)}' AND MR_IsActive = 1 LIMIT 1;"
        result = run_mysql(db, sql)
        if result.returncode == 0:
            line = (result.stdout or "").strip().splitlines()
            if line and line[0].strip().isdigit():
                return int(line[0].strip())
    if region_name:
        sql = f"SELECT MR_Id FROM MapRegion WHERE MR_Name = '{mysql_escape(region_name)}' AND MR_IsActive = 1 LIMIT 1;"
        result = run_mysql(db, sql)
        if result.returncode == 0:
            line = (result.stdout or "").strip().splitlines()
            if line and line[0].strip().isdigit():
                return int(line[0].strip())
    return None


def compose_title(place: str, subtitle: str | None) -> str:
    place = (place or "").strip()
    subtitle = (subtitle or "").strip()
    if subtitle:
        return f"{place}: {subtitle}"
    return place


def build_insert_sql(
    *,
    parent_id: int | None,
    place: str,
    subtitle: str | None,
    folder: str | None,
    region: str | None,
    region_id: int | None,
    new_sort: int,
    active: int,
    wm_id: int | None,
) -> str:
    parent_sql = "NULL" if parent_id is None else str(int(parent_id))
    if folder is None or folder == "":
        folder_sql = "NULL"
    else:
        folder_sql = f"'{mysql_escape(folder)}'"
    if region is None or region == "":
        region_sql = "NULL"
    else:
        region_sql = f"'{mysql_escape(region)}'"
    region_id_sql = "NULL" if region_id is None else str(int(region_id))
    if subtitle is None or subtitle == "":
        subtitle_sql = "NULL"
    else:
        subtitle_sql = f"'{mysql_escape(subtitle)}'"
    place_sql = f"'{mysql_escape(place)}'"
    title_sql = f"'{mysql_escape(compose_title(place, subtitle))}'"

    if wm_id is None:
        insert = f"""
INSERT INTO WebMenu (
  WM_ParentId, WM_Title, WM_Place, WM_Subtitle, WM_Folder, WM_Region, WM_RegionId, WM_SortOrder, WM_IsActive, WM_CreatedAt, WM_UpdatedAt
) VALUES (
  {parent_sql}, {title_sql}, {place_sql}, {subtitle_sql}, {folder_sql}, {region_sql}, {region_id_sql}, {new_sort}, {int(active)}, NOW(), NOW()
);
SELECT LAST_INSERT_ID() AS WM_Id, {new_sort} AS WM_SortOrder;
"""
    else:
        insert = f"""
INSERT INTO WebMenu (
  WM_Id, WM_ParentId, WM_Title, WM_Place, WM_Subtitle, WM_Folder, WM_Region, WM_RegionId, WM_SortOrder, WM_IsActive, WM_CreatedAt, WM_UpdatedAt
) VALUES (
  {int(wm_id)}, {parent_sql}, {title_sql}, {place_sql}, {subtitle_sql}, {folder_sql}, {region_sql}, {region_id_sql}, {new_sort}, {int(active)}, NOW(), NOW()
);
SELECT {int(wm_id)} AS WM_Id, {new_sort} AS WM_SortOrder;
"""

    return f"""
START TRANSACTION;
UPDATE WebMenu
SET WM_SortOrder = WM_SortOrder + 1,
    WM_UpdatedAt = NOW()
WHERE {parent_clause(parent_id)}
  AND WM_SortOrder >= {new_sort};
{insert}
COMMIT;
"""


def parse_insert_result(stdout: str, fallback_sort: int) -> tuple[str, str]:
    lines = [ln for ln in (stdout or "").splitlines() if ln.strip()]
    if not lines:
        return "?", str(fallback_sort)
    last = lines[-1].split("\t")
    wm_id = last[0] if last else "?"
    sort_order = last[1] if len(last) > 1 else str(fallback_sort)
    return wm_id, sort_order


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Insert WebMenu row into every database in config.json"
    )
    parser.add_argument(
        "--config",
        default=str(workspace_root() / "go" / "dev_secret" / "config.json"),
        help="Path to config.json",
    )
    parser.add_argument("--parent-id", type=int, default=None, help="WM_ParentId (omit for top-level)")
    parser.add_argument("--folder", default=None, help="WM_Folder (omit for NULL)")
    parser.add_argument(
        "--region",
        default=None,
        help="WM_Region 지도 매칭 시·군·구명 (예: 영월군). omit for NULL",
    )
    parser.add_argument("--place", default=None, help="WM_Place (지역명, 표시용 1행)")
    parser.add_argument("--subtitle", default=None, help="WM_Subtitle (부제, 2행)")
    parser.add_argument(
        "--title",
        default=None,
        help="호환용. --place 없을 때 사용. '지역명: 부제'면 자동 분리",
    )
    parser.add_argument(
        "--after",
        type=int,
        required=True,
        help="Insert after this 1-based index among siblings (0 = first)",
    )
    parser.add_argument("--active", type=int, required=True, choices=(0, 1), help="WM_IsActive")
    args = parser.parse_args()

    place = (args.place or "").strip()
    subtitle = (args.subtitle or "").strip() or None
    if not place and args.title:
        raw_title = args.title.strip()
        if ":" in raw_title:
            left, right = raw_title.split(":", 1)
            place = left.strip()
            subtitle = subtitle or (right.strip() or None)
        else:
            place = raw_title
    if not place:
        print("--place 또는 --title 이 필요합니다.", file=sys.stderr)
        return 2

    if args.after < 0:
        print("--after 는 0 이상이어야 합니다.", file=sys.stderr)
        return 2

    config_path = Path(args.config)
    if not config_path.is_file():
        print(f"설정 파일이 없습니다: {config_path}", file=sys.stderr)
        return 2

    dbs = load_all_databases(config_path)
    primary = pick_primary(dbs)
    siblings = fetch_siblings(primary, args.parent_id)

    if not siblings:
        new_sort = 1
    else:
        if args.after > len(siblings):
            print(
                f"--after={args.after} 는 현재 형제 수({len(siblings)})를 넘을 수 없습니다 "
                f"(기준 DB: {db_label(primary)}).",
                file=sys.stderr,
            )
            return 2
        new_sort = args.after + 1

    try:
        resolved_region, resolved_map_code = resolve_region_name(args.region, args.folder)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    if args.region and resolved_region and args.region.strip() != resolved_region:
        print(f"INFO region normalized: {args.region!r} -> {resolved_region!r} (code={resolved_map_code!r})")

    region_id = lookup_region_id(primary, resolved_map_code, resolved_region)
    if resolved_region and region_id is None:
        print(
            f"MapRegion에 지역이 없습니다: name={resolved_region!r} code={resolved_map_code!r}. "
            "먼저 seed_map_region.py 를 실행하세요.",
            file=sys.stderr,
        )
        return 2
    if region_id is not None:
        print(f"INFO WM_RegionId={region_id} map_code={resolved_map_code!r}")

    # Primary first (auto WM_Id), then others with the same WM_Id for consistency.
    ordered = [primary] + [db for db in dbs if db is not primary]
    shared_id: int | None = None
    failures = 0

    for index, db in enumerate(ordered):
        sql = build_insert_sql(
            parent_id=args.parent_id,
            place=place,
            subtitle=subtitle,
            folder=args.folder,
            region=resolved_region,
            region_id=region_id,
            new_sort=new_sort,
            active=args.active,
            wm_id=None if index == 0 else shared_id,
        )
        result = run_mysql(db, sql, batch=True)
        err = clean_err(result.stderr)
        if result.returncode != 0:
            print(f"FAIL [{db_label(db)}] {err or 'INSERT 실패'}", file=sys.stderr)
            failures += 1
            continue

        wm_id, sort_order = parse_insert_result(result.stdout or "", new_sort)
        if index == 0:
            try:
                shared_id = int(wm_id)
            except ValueError:
                print(
                    f"FAIL [{db_label(db)}] LAST_INSERT_ID 파싱 실패: {wm_id!r}",
                    file=sys.stderr,
                )
                return 1
        print(
            f"OK [{db_label(db)}] WM_Id={wm_id} WM_SortOrder={sort_order} "
            f"WM_ParentId={args.parent_id if args.parent_id is not None else 'NULL'} "
            f"WM_Place={place!r} WM_Subtitle={subtitle!r} WM_Folder={args.folder!r} "
            f"WM_Region={resolved_region!r} WM_RegionId={region_id!r} WM_IsActive={args.active}"
        )

    if failures:
        print(f"완료: 실패 {failures}/{len(ordered)}", file=sys.stderr)
        return 1

    # 하위메뉴 + WM_Folder 있을 때 web/<folder>/index.html 생성 (1회)
    if args.parent_id is not None and args.folder:
        try:
            page = scaffold_child_page(args.folder, compose_title(place, subtitle))
        except ValueError as exc:
            print(f"WARN web scaffold skipped: {exc}", file=sys.stderr)
            return 0
        rel = page.relative_to(workspace_root())
        print(f"OK scaffolded {rel}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
