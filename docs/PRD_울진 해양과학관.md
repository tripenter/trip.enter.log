BELOW — Interactive Ocean Experience

PRD v2.0

프로젝트 목표: 사용자의 마우스, 클릭, 스크롤에 실시간으로 반응하는 인터랙티브 바다 웹사이트.

기술 스택: HTML5, CSS3, JavaScript, Canvas 2D, GSAP, ScrollTrigger. Three.js와 WebGL은 선택적으로 활용한다. 초기 버전에는 Go REST API를 사용하지 않는다.

공식 참고 자료:
https://www.kosm.or.kr/kosm/exhibit/oceanRoad.do
https://www.kosm.or.kr/kosm/exhibit/observatory.do

핵심 디자인 원칙: 실제 국립해양과학관의 바다마중길393과 바닷속전망대의 사진 및 공간 구조를 보존한다. 가상의 등대, 원통형 해저 터널, 실제로 확인되지 않은 계단 구조를 만들지 않는다.

전체 구성:
1. THE SURFACE: 마우스 이동에 따른 물결, 클릭 파문, 수면 빛 왜곡.
2. OCEAN ROAD: 실제 바다마중길393 사진 기반 공간 탐험, 스크롤 카메라 이동.
3. DESCENDING: 실제 전망대 구조 기반 계단 하강 연출, 빛과 기포 변화.
4. THE OBSERVER: 마우스에 반응하는 물고기, 접근 및 회피, 클릭 정보 표시.
5. DISCOVERY: 숨겨진 해양생물 발견, 도감, 발견 기록.
6. MY OCEAN: 감정 선택에 따른 바다 색상 및 분위기 변화, 메시지 작성, 디지털 엽서.

핵심 인터랙션:
- Canvas 2D 기반 Water Ripple Engine.
- 마우스 좌표 및 이동 속도 추적.
- 클릭 위치에 큰 파문 생성.
- 파문 확장, 감쇠, 중첩.
- 수면의 빛 반사와 굴절 효과.
- 물고기 상태 머신: SWIMMING, CURIOUS, APPROACHING, ESCAPING, RESTING.
- GSAP ScrollTrigger를 통한 공간 이동.

기술 아키텍처:
- InteractionManager: 마우스 및 포인터 상태 관리.
- Water Engine: 파문, 수면, 햇빛, 기포.
- Ocean Journey: 바다마중길, 하강, 전망대.
- Fish Engine: 물고기 이동과 상호작용.
- Emotion Engine: 감정별 바다 테마.
- Memory Engine: 메시지와 엽서.

개발 단계:
Phase 1: Water Ripple Engine 구현 및 브라우저 테스트.
Phase 2: Ocean Road 구현.
Phase 3: Observatory Descent 구현.
Phase 4: Fish Interaction 구현.
Phase 5: Discovery & Emotion 구현.
Phase 6: Memory 및 엽서 구현.
Phase 7: 모바일, 성능, 접근성 최적화.

완료 기준:
- 마우스 이동 시 실제 물처럼 파문 발생.
- 클릭 시 큰 파문 확산.
- 파문 중첩과 자연스러운 감쇠.
- 물고기가 사용자 행동에 반응.
- 스크롤로 공간 이동 및 하강 경험 제공.
- 감정 선택에 따라 바다 변화.
- 페이지 이동 없는 Single Page Experience.
- Desktop 및 Mobile 지원.

Cursor 개발 지침:
PRD를 최우선 요구사항으로 삼는다. 첫 단계에서는 전체 페이지가 아닌 Water Ripple Engine을 독립적으로 완성한다. 각 개발 단계마다 실제 브라우저에서 테스트한다. 실제 시설과 다른 가상의 건축물은 만들지 않는다. 단순한 정보 나열형 관광지 소개 페이지로 구현하지 않는다.