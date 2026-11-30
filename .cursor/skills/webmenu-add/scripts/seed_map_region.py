#!/usr/bin/env python3
"""Seed MapRegion from map GeoJSON + runtime merge codes; migrate WebMenu/TravelDiary."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path


# korea-sig-map.js 와 동일한 런타임 합성 코드
SEOUL_BANKS = [
    ("11901", "서울 강북", "seoul_bank"),
    ("11902", "서울 강남", "seoul_bank"),
]

CITY_MERGES = [
    ("31010", "수원시", "city_merge"),
    ("31020", "성남시", "city_merge"),
    ("31040", "안양시", "city_merge"),
    ("31090", "안산시", "city_merge"),
    ("31100", "고양시", "city_merge"),
    ("31190", "용인시", "city_merge"),
    ("33040", "청주시", "city_merge"),
    ("35010", "전주시", "city_merge"),
]

METRO_MERGES = [
    ("21000", "부산", "metro_merge"),
    ("22000", "대구", "metro_merge"),
    ("23000", "인천", "metro_merge"),
    ("24000", "광주", "metro_merge"),
    ("25000", "대전", "metro_merge"),
    ("26000", "울산", "metro_merge"),
]


def workspace_root() -> Path:
    return Path(__file__).resolve().parents[4]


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


def collect_regions(root: Path) -> list[tuple[str, str, str]]:
    """Return ordered list of (map_code, name, kind). First wins on duplicate code."""
    ordered: list[tuple[str, str, str]] = []
    seen: set[str] = set()

    def add(code: str, name: str, kind: str) -> None:
        code = str(code).strip()
        name = str(name).strip()
        if not code or not name or code in seen:
            return
        seen.add(code)
        ordered.append((code, name, kind))

    sig_path = root / "web" / "data" / "korea-sig.geojson"
    sig = json.loads(sig_path.read_text(encoding="utf-8"))
    for feature in sig.get("features") or []:
        props = feature.get("properties") or {}
        add(props.get("code"), props.get("name"), "sigungu")

    for code, name, kind in SEOUL_BANKS + CITY_MERGES + METRO_MERGES:
        add(code, name, kind)

    nk_path = root / "web" / "data" / "korea-nk-outline.geojson"
    nk = json.loads(nk_path.read_text(encoding="utf-8"))
    for feature in nk.get("features") or []:
        props = feature.get("properties") or {}
        add(props.get("code"), props.get("name"), "nk")

    # 독도는 울릉군(37430)과 행정코드가 같아 합성 코드로만 등록 (장식 레이어)
    dokdo_path = root / "web" / "data" / "korea-dokdo.geojson"
    dokdo = json.loads(dokdo_path.read_text(encoding="utf-8"))
    for feature in dokdo.get("features") or []:
        props = feature.get("properties") or {}
        add("dokdo", props.get("name") or "독도", "dokdo")

    return ordered


def ensure_schema(db: dict) -> None:
    sql = """
ALTER TABLE MapRegion
  ADD UNIQUE KEY uq_mapregion_mapcode (MR_MapCode);

ALTER TABLE WebMenu
  ADD COLUMN WM_RegionId BIGINT NULL COMMENT 'MapRegion.MR_Id (지도 지역 순번)' AFTER WM_Region;

ALTER TABLE TravelDiary
  ADD COLUMN TD_RegionId BIGINT NULL COMMENT 'MapRegion.MR_Id (지도 지역 순번)' AFTER TD_RegionCode;
"""
    # Run statements one-by-one so "duplicate column/key" is ignorable
    statements = [
        "ALTER TABLE MapRegion ADD UNIQUE KEY uq_mapregion_mapcode (MR_MapCode)",
        "ALTER TABLE WebMenu ADD COLUMN WM_RegionId BIGINT NULL COMMENT 'MapRegion.MR_Id (지도 지역 순번)' AFTER WM_Region",
        "ALTER TABLE TravelDiary ADD COLUMN TD_RegionId BIGINT NULL COMMENT 'MapRegion.MR_Id (지도 지역 순번)' AFTER TD_RegionCode",
    ]
    for stmt in statements:
        result = run_mysql(db, stmt + ";", batch=False)
        err = clean_err(result.stderr)
        if result.returncode != 0:
            low = err.lower()
            if "duplicate" in low or "exists" in low:
                continue
            raise SystemExit(f"[{db_label(db)}] schema 실패: {err or stmt}")


def seed_regions(db: dict, regions: list[tuple[str, str, str]]) -> int:
    values = []
    for i, (code, name, kind) in enumerate(regions, start=1):
        values.append(
            f"('{mysql_escape(code)}', '{mysql_escape(name)}', '{mysql_escape(kind)}', {i}, 1, NOW(), NOW())"
        )
    # Upsert by map code so re-runs are safe; keep stable MR_Id when possible
    sql = f"""
INSERT INTO MapRegion (MR_MapCode, MR_Name, MR_Kind, MR_SortOrder, MR_IsActive, MR_CreatedAt, MR_UpdatedAt)
VALUES
  {",\n  ".join(values)}
ON DUPLICATE KEY UPDATE
  MR_Name = VALUES(MR_Name),
  MR_Kind = VALUES(MR_Kind),
  MR_SortOrder = VALUES(MR_SortOrder),
  MR_IsActive = VALUES(MR_IsActive),
  MR_UpdatedAt = NOW();
"""
    result = run_mysql(db, sql, batch=False)
    err = clean_err(result.stderr)
    if result.returncode != 0:
        raise SystemExit(f"[{db_label(db)}] seed 실패: {err}")
    return len(regions)


def migrate_fks(db: dict) -> tuple[int, int]:
    menu_sql = """
UPDATE WebMenu w
JOIN MapRegion m ON m.MR_Name = w.WM_Region
SET w.WM_RegionId = m.MR_Id,
    w.WM_UpdatedAt = NOW()
WHERE w.WM_Region IS NOT NULL
  AND w.WM_Region <> ''
  AND (w.WM_RegionId IS NULL OR w.WM_RegionId <> m.MR_Id);
"""
    diary_sql = """
UPDATE TravelDiary d
JOIN MapRegion m ON m.MR_MapCode = d.TD_RegionCode
SET d.TD_RegionId = m.MR_Id,
    d.TD_Region = m.MR_Name,
    d.TD_UpdatedAt = NOW()
WHERE d.TD_RegionId IS NULL OR d.TD_RegionId <> m.MR_Id;
"""
    r1 = run_mysql(db, menu_sql, batch=False)
    if r1.returncode != 0:
        raise SystemExit(f"[{db_label(db)}] WebMenu 마이그레이션 실패: {clean_err(r1.stderr)}")
    r2 = run_mysql(db, diary_sql, batch=False)
    if r2.returncode != 0:
        raise SystemExit(f"[{db_label(db)}] TravelDiary 마이그레이션 실패: {clean_err(r2.stderr)}")

    count_sql = """
SELECT
  (SELECT COUNT(*) FROM WebMenu WHERE WM_RegionId IS NOT NULL),
  (SELECT COUNT(*) FROM TravelDiary WHERE TD_RegionId IS NOT NULL),
  (SELECT COUNT(*) FROM MapRegion);
"""
    counted = run_mysql(db, count_sql, batch=True)
    if counted.returncode != 0:
        raise SystemExit(f"[{db_label(db)}] count 실패: {clean_err(counted.stderr)}")
    parts = (counted.stdout or "").strip().split("\t")
    menu_n = int(parts[0]) if parts else 0
    diary_n = int(parts[1]) if len(parts) > 1 else 0
    return menu_n, diary_n


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed MapRegion and migrate region FKs")
    parser.add_argument(
        "--config",
        default=str(workspace_root() / "go" / "dev_secret" / "config.json"),
    )
    args = parser.parse_args()
    root = workspace_root()
    regions = collect_regions(root)
    if not regions:
        print("시드할 지역이 없습니다.", file=sys.stderr)
        return 2

    dbs = load_all_databases(Path(args.config))
    for db in dbs:
        ensure_schema(db)
        n = seed_regions(db, regions)
        menu_n, diary_n = migrate_fks(db)
        print(
            f"OK [{db_label(db)}] MapRegion upsert={n} "
            f"WebMenu.WM_RegionId={menu_n} TravelDiary.TD_RegionId={diary_n}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
