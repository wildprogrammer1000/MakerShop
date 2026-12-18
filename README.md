# MakerShop

[메이커샵](https://makershop.seungjuh.com) · 미니 피규어 쇼핑몰

현재 단계는 오픈 준비 페이지와 매장 정보 API입니다. 주문·결제·회원 계정 기능은 아직 없습니다.

- Next.js + TypeScript 정적 내보내기, Nginx
- Java 21, Spring Boot, MyBatis, Flyway, MariaDB 11.4
- GitHub Actions → GHCR → AWS Lightsail / Docker Compose

## 로컬 실행

Docker Compose가 설치된 환경에서 루트에 비공개 .env 파일을 만듭니다.
DB_PASSWORD, ROOT_PASSWORD에 서로 다른 임의의 비밀번호를, ADMIN_EMAIL에 관리자 연락처를 설정합니다.

```sh
docker compose up -d --build
curl http://127.0.0.1:13300/api/store
```

웹은 13300, API는 14200 포트를 루프백에만 바인딩합니다. DB는 내부 네트워크에서만 접근합니다.
처음 시작할 때 Flyway가 매장 설정을 초기화합니다.

## 배포

main 푸시 시 Actions가 실제 MariaDB와 API, 웹을 함께 검증하고 커밋 SHA 태그로 두 이미지를 게시합니다.
운영 반영은 수동입니다. GHCR 읽기 권한으로 인증한 서버에서 compose.yaml과 .env를 준비한 뒤 실행합니다.

```sh
export TAG=$(git rev-parse HEAD) # 로컬에서 배포할 SHA를 확인하고 서버에서는 해당 값을 직접 지정
docker compose pull api web
docker compose up -d --no-build
```

호스트 Nginx 설정은 [infra/makershop.conf](infra/makershop.conf) 참고.

## [프로젝트 문서](https://makershop.seungjuh.com/docs)

PR과 main 빌드에서 웹 이미지를 만들기 전에 [문서 추출 스크립트](scripts/docs.sh)를 실행합니다.
운영 DB 대신 빈 MariaDB 컨테이너에 Flyway를 적용하며, 스키마 메타데이터만 추출합니다.
Springdoc은 테스트 클래스패스에서만 실행됩니다. 공개 API의 요약과 예시는 컨트롤러와 DTO에 작성하세요.
실제 고객 정보, 비밀번호, 토큰을 예시나 커밋 제목에 넣지 마세요.

- API와 컬럼, 외래 키, Compose 의존성, 페이지 목록은 매번 전체를 재생성합니다.
- 최근 25개 커밋에서 추가/수정/삭제된 파일 수와 GitHub 링크를 표시합니다.
- 결정 근거는 [ADR 목록](docs/adr.json)에 기록합니다. 문자열 검사는 참고용이며 의미상 타당성을 보장하지 않습니다.
  또는 커밋 메시지 끝에 빈 줄 뒤 다음 형식의 한 줄을 넣으면 ADR로 자동 수집합니다.
  `ADR: 제목 | 배경 | 결정 | 장단점`
- 설계 의도가 바뀌면 과거 ADR은 보존하고 대체 결정을 기록합니다. 요청 흐름 개요는 라우팅 변경 시 함께 검토합니다.
- [OpenAPI JSON](https://makershop.seungjuh.com/openapi.json)과 문서는 같은 웹 이미지에 포함됩니다.
  운영 서버에는 해당 이미지 배포 시 함께 반영됩니다. 별도의 문서 서버나 배포는 없습니다.

로컬 재생성에는 JDK 21, Docker Compose, Node.js 22와 Git 이력이 필요합니다.
아래 작업은 저장소에 포함된 초기 미리보기 데이터를 현재 소스 기준으로 덮어씁니다.

```sh
./scripts/docs.sh
cd frontend && npm ci && npm run build
```
