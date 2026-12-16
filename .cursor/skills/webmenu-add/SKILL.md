---
name: webmenu-add
description: >-
  Interactively collects WebMenu fields (place, subtitle, map region) then
  inserts a menu row into every database in go/dev_secret/config.json. Validates
  WM_Region against korea-sig.geojson and re-prompts with similar names on
  mismatch. Use when the user asks to add a menu, register WebMenu, create
  parent/child menus, or manage menu sort order.
---

# WebMenu Add

`go/dev_secret/config.json`의 `databases`에 등록된 **모든** DB에 같은 `WebMenu` 행을 추가한다.
스키마 참고: `go/dev_secret/database/WebMenu.md`.

## When to use

메뉴 추가, WebMenu 등록, 상위/하위 메뉴 생성, 메뉴 표시 순서 지정 요청 시.

## Interactive workflow (follow in order)

한 번에 하나씩 묻고, 답변을 기억한 뒤 다음으로 진행한다. **확인·승인 전에는 INSERT하지 않는다.**

### 1. 상위 메뉴명
- 상위 메뉴명을 묻는다.
- **입력이 없으면** 지금 메뉴를 상위(주)메뉴로 등록한다 → `WM_ParentId = NULL`.
- **입력이 있으면** `WM_Title`로 상위 메뉴를 조회해 `WM_ParentId`를 결정한다.
  - 없거나 여러 건이면 목록을 보여주고 선택을 받는다.
  - 목록 조회는 `debug: true` DB를 기준으로 한다.

### 2. 메뉴명(폴더명) → `WM_Folder`
- **1번에서 상위 메뉴명을 입력하지 않은 경우 이 질문은 생략**하고 `WM_Folder = NULL`.
- 그 외에는 묻는다.
- **입력이 없으면**: 특정 폴더와 연결되지 않은, 하위메뉴 표시용 상위메뉴 → `WM_Folder = NULL`.

### 3. 지역명 / 부제 → `WM_Place`, `WM_Subtitle`
표시용 필드다. 지도 매칭과 **별개**로 반드시 묻는다.

- **지역명(`WM_Place`)** — 네비·카드 1행. (필수) 예: `영월 청령포`, `목포 갓바위`, 주메뉴면 `강원`
- **부제(`WM_Subtitle`)** — 네비 2행·모노 폰트. 없으면 NULL. 예: `단종을 만나다`
- 호환용 `WM_Title`은 `지역명` 또는 `지역명: 부제`로 `add_menu.py`가 자동 구성한다.

### 4. 지도에 매칭될 지역명 → `WM_Region` (지도 검증 필수)
인트로/여정 지도의 시·군·구와 연결할 **공식 지역명**을 받는다.  
`WM_Place`(표시용)와 혼동하지 않는다. 예: Place=`영월 청령포` / Region=`영월군`

- **주메뉴**(`WM_ParentId` NULL): 보통 비운다 → 비우면 `WM_Region = NULL` 후 5번.
- **하위 메뉴**: 입력을 권장한다. 비우면 지도에 핀이 안 잡힌다 → `NULL` 허용하되 한 번 확인한다.
- **입력이 있으면** 아래를 **확정될 때까지 반복**한다. 검증 안 된 문자열을 DB에 넣지 않는다.

```bash
python3 .cursor/skills/webmenu-add/scripts/resolve_region.py \
  --query "영월" \
  --folder "gangwon/youngwol_chunglyoungpo"
```

- `--folder`에는 가능하면 `WM_Folder`(또는 상위 폴더 세그먼트, 예: `gangwon`)를 넣어 광역을 좁힌다.
- JSON `status`에 따라 처리한다.

| status | 의미 | 에이전트 행동 |
| --- | --- | --- |
| `matched` | 지도에 있는 유일한 시·군·구로 확정 | `region`(canonical `name`)을 `WM_Region`으로 사용. 사용자에게 `입력 → 저장명`을 짧게 알린다. |
| `choose` | 동명이거나, 지도에 없는 입력이라 유사 후보만 있음 | `candidates`의 `label`/`name`을 **번호 목록**으로 보여 주고, **다시 입력**받는다. ① 번호 선택 → 그 `name`으로 확정. ② 새 텍스트 → `resolve_region.py` 재실행. ③ 비우기/생략 → `WM_Region = NULL`. 후보가 비면 “지도에서 못 찾음”을 알리고 재입력 또는 생략. |
| `empty` | 입력 없음 | `WM_Region = NULL` |

**재입력 루프 (필수)**  
`matched`가 될 때까지, 또는 사용자가 지역 매칭을 생략할 때까지 4번을 반복한다.  
`choose`일 때 임의 문자열을 그대로 저장하지 않는다.

- 저장 값은 반드시 GeoJSON canonical `name`이다. (예: `영월군`, `목포시`, `강릉시`)
- 표시용 `label`(예: `강원도 영월군`)은 안내·선택 UI에만 쓰고 DB에는 `name`만 넣는다.

### 5. 메뉴 표시 순서 → `WM_SortOrder`
- 상위메뉴는 상위메뉴끼리, 하위메뉴는 같은 상위 아래 하위메뉴끼리 순서를 관리한다.
- 대상 목록을 `WM_SortOrder` 오름차순으로 조회해 **순번을 매겨** 보여 준다. (`debug: true` 기준)
  - 상위 등록: `WM_ParentId IS NULL`
  - 하위 등록: `WM_ParentId = <상위 WM_Id>`
- 사용자가 숫자를 입력하면 **그 숫자 뒤**에 새 메뉴를 둔다.
  - `0` → 맨 앞
  - `N` → N번 메뉴 바로 뒤
- 목록이 비어 있으면 순서 입력 없이 `WM_SortOrder = 1`.

목록 조회 예:

```bash
python3 .cursor/skills/mariadb-query/scripts/query.py <<'SQL'
SELECT WM_Id, WM_Title, WM_Folder, WM_Region, WM_SortOrder, WM_IsActive
FROM WebMenu
WHERE WM_ParentId IS NULL
ORDER BY WM_SortOrder, WM_Id;
SQL
```

하위일 때는 `WM_ParentId IS NULL` 대신 `WM_ParentId = <id>`.

### 6. 활성여부 → `WM_IsActive`
- `1` = 활성, `0` = 비활성. (필수)

### 7. 확인 + 생성
- 입력값을 다시 표시한다. 예:
  - 상위 메뉴 / ParentId
  - 폴더 (`WM_Folder`, 없으면 NULL)
  - 지역명 (`WM_Place`) / 부제 (`WM_Subtitle`)
  - 지도 매칭 지역명 (`WM_Region`, 지도 검증된 시·군·구명 / 없으면 NULL)
  - 표시 순서 (몇 번 뒤 / 맨 앞)
  - 활성여부
  - 적용 대상: `config.json`의 **모든 databases**
- 메뉴를 만들지 여부를 묻는다.
- **승인 시에만** 아래 스크립트로 `INSERT`한다.
- 거부 시 INSERT하지 않고 종료(또는 수정할 항목을 다시 묻는다).

### 8. 하위메뉴 웹 폴더 생성 (INSERT 성공 후)
- **주메뉴**(`WM_ParentId` NULL)면 이 단계를 하지 않는다.
- **하위메뉴**이고 `WM_Folder`가 있으면:
  1. 프로젝트 `web/` 아래에 `WM_Folder` 경로로 폴더를 만든다. (예: `web/admin/users`)
  2. 그 폴더에 `index.html`을 만들고, 상단에는 동적 메뉴(`js/site-base.js` + `js/menu.js` → `POST /rest/get/menu`), 본문에는 **지역명(+부제)** 을 넣는다. `menu.js`가 영상보기(`stage-youtube.js`)를 자동 로드하므로 HTML에 YouTube CSS/JS를 따로 넣지 않는다. `WM_YoutubeUrl`만 채우면 버튼이 표시된다.
- `WM_Folder`가 NULL인 하위메뉴(폴더 미연결 그룹용)는 파일/폴더를 만들지 않는다.
- `add_menu.py`가 전체 DB INSERT 성공 후 위 조건을 만족하면 scaffold를 **한 번** 수행한다.

## Region resolve script

```bash
python3 .cursor/skills/webmenu-add/scripts/resolve_region.py --query "열월"
```

성공 예 (`matched`):

```json
{
  "status": "matched",
  "input": "영월",
  "region": "영월군",
  "candidates": [{ "index": 1, "name": "영월군", "code": "32330", "label": "강원도 영월군" }]
}
```

후보 선택 예 (`choose`): 유사 지도 지역명을 번호로 보여 주고, 번호 선택 또는 올바른 시·군·구명을 **다시 입력**받는다. 확정된 `name`만 `--region`에 넣는다.

## Insert script

```bash
python3 .cursor/skills/webmenu-add/scripts/add_menu.py \
  --place "대시보드" \
  --after 2 \
  --active 1
```

하위 메뉴 + 폴더 + 지도 매칭:

```bash
python3 .cursor/skills/webmenu-add/scripts/add_menu.py \
  --parent-id 3 \
  --folder "gangwon/youngwol_chunglyoungpo" \
  --place "영월 청령포" \
  --subtitle "단종을 만나다" \
  --region "영월군" \
  --after 0 \
  --active 1
```

Options:
- `--config go/dev_secret/config.json` (default)
- `--parent-id` — 생략하거나 비우면 주메뉴 (`WM_ParentId NULL`)
- `--folder` — 생략하면 `WM_Folder NULL`
- `--region` — 지도 검증된 시·군·구명(`WM_Region`). 스크립트가 `resolve_region.py`로 한 번 더 확인한다. 확정 불가면 INSERT 중단
- `--place` — 필수 지역명 (`WM_Place`, 표시용)
- `--subtitle` — 선택 부제 (`WM_Subtitle`)
- `--title` — 호환용. `--place` 없을 때 `지역명: 부제` 형태면 자동 분리
- `--after` — 기존 목록 순번 뒤 (0=맨 앞). 형제 없으면 무시되고 1로 저장
- `--active` — `1` 또는 `0`

스크립트는 `databases` **전부**에 같은 정렬 밀어내기 + INSERT를 수행한다.
기준 DB(`debug: true` 우선)에서 받은 `WM_Id`를 나머지 DB에도 동일하게 넣어 ID를 맞춘다.
`WM_CreatedAt`/`WM_UpdatedAt`은 각 DB에서 `NOW()`로 설정한다. 비밀번호를 출력하지 않는다.
`--parent-id`와 `--folder`가 모두 있으면 INSERT 후 `web/<folder>/index.html`을 생성한다.
경로에 `..` 등 traversal이 있으면 scaffold를 건너뛴다.
서버별 성공/실패를 한 줄씩 보고한다.

## Agent rules

- 자격 증명은 `config.json`에서만 읽고 채팅/커밋에 넣지 않는다.
- 질문은 **순차**로 하고, 1번이 비어 있으면 2번을 건너뛴다.
- **3번(지역명·부제)과 4번(지도 매칭 지역명)은 빠뜨리지 않는다.** Place는 표시, Region은 지도 — 용도를 섞지 않는다.
- 지도 매칭 지역명 입력이 있으면 INSERT 전에 반드시 `resolve_region.py`로 검증한다. `matched`가 아니면 유사 목록을 보여 주고 **다시 입력**받는다. 임의 문자열을 그대로 `WM_Region`에 넣지 않는다.
- `add_menu.py`는 확정된 시·군·구명으로 `MapRegion.MR_Id`를 조회해 `WM_RegionId`에 저장한다. 지도 매칭은 한글명이 아니라 이 순번·`MR_MapCode`로 한다. MapRegion이 비어 있으면 `seed_map_region.py`를 먼저 실행한다.
- 7번 승인 전 INSERT 금지.
- INSERT는 항상 **모든 databases**에 적용한다.
- INSERT 후 서버별 `WM_Id`와 저장된 요약을 보여 준다 (`WM_Place` / `WM_Subtitle` / `WM_Region` 포함).
- 하위메뉴 + `WM_Folder`가 있으면 `web/<WM_Folder>/index.html` 생성 여부도 보고한다.
