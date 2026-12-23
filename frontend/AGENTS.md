<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## MakerShop UI 변경 규칙

- 관리자 화면을 변경하기 전에 [관리자 UI 가이드](../docs/admin-ui.md)를 읽는다.
- 관리자 버튼은 공통 스타일을 사용하고, 화면별로 배경색 또는 글자색만 덮어쓰지 않는다.
- 관리자 UI를 수정하면 로컬 서버를 실행한 상태로 frontend에서 `npm run test:admin-ui`를 실행한다. 새 화면의 주요 동작도 테스트 목록에 추가한다.
