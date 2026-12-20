# MakerShop 관리자 UI 가이드

관리자 화면은 [AdminShell](../frontend/src/app/admin/workspace.tsx)과 [공통 스타일](../frontend/src/app/admin/workspace.css)을 사용한다. 쇼핑몰의 로그인·회원가입 폼과 관리자 콘텐츠는 일부 구조를 공유한다. 스타일 파일의 로드 순서에 의존하지 않는다.

## 동작별 패턴

| 목적 | 마크업 | 예시 |
| --- | --- | --- |
| 데이터 변경 | `<button type="submit">저장</button>` | 저장, 추가, 재고 조정 |
| 주요 페이지 이동 | `<a className="cta" href="/admin/product">상품 등록</a>` | 상품 등록 |
| 보조 동작 | `<button className="plain" type="button">미리보기</button>` | 미리보기, 옵션 추가 |
| 탐색 | 사이드바 링크 + `aria-current="page"` | 현재 메뉴 |
| 아이콘만 있는 버튼 | `type="button"`과 동작을 설명하는 `aria-label` | 메뉴 열기·닫기 |

## 색상과 상태

- 주요 버튼은 `--accent` 배경과 `--action-text` 글자를 한 쌍으로 지정한다. 호버는 `--action-hover`, 누르는 동안은 `--action-pressed`를 사용한다. 보조 동작은 밝은 바탕에서만 투명 배경과 `--ink`를 사용한다.
- 비활성 버튼은 실제 `disabled` 속성을 사용한다. `--disabled-text`와 `--disabled-bg`를 지정하고 전체 투명도로 흐리게 만들지 않는다. 텍스트형 보조 버튼의 배경은 투명하게 유지한다.
- 모든 상태에서 실제 배경과 텍스트의 명도 대비는 4.5:1 이상으로 유지한다. 색상만으로 품절·오류·진행 상태를 표시하지 않는다. 키보드 포커스에는 최소 2px 외곽선을 남긴다.
- 폼 버튼과 링크형 버튼은 같은 규칙에서 색상을 관리한다. `.ms-admin button { color: inherit }`처럼 폼까지 포함하는 초기화 규칙은 금지한다. 내비게이션 초기화는 사이드바와 상단 바로 한정한다. 개별 화면에서는 배치·간격만 조정한다.

## 검증

1. 로컬 개발 서버를 실행하고 Chrome이 설치된 환경에서 `cd frontend && npm run test:admin-ui`를 실행한다. [회귀 테스트](../frontend/tests/admin-ui.mjs)는 API를 모의 처리하고 실제 브라우저의 계산된 스타일을 검사한다. 관리자 비밀번호나 DB 변경은 필요 없다.
2. 데스크톱 1360px, 모바일 390px에서 기본·호버·누름·비활성 상태와 가로 넘침을 확인한다. 새 관리 화면은 해당 경로와 로딩 완료 기준을 테스트에 추가한다.
3. Tab 키로 이동하며 포커스 외곽선, 긴 문구 잘림, 메뉴 열기·닫기를 확인한다. 배경 이미지나 그라데이션은 자동 대비 검사 범위 밖이므로 별도 확인한다.
