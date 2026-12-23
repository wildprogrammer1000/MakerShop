# MakerShop

[메이커샵](https://makershop.seungjuh.com) · 미니 피규어 쇼핑몰

Phase 7 (로컬) · 상품 탐색·검색·장바구니·배송비 계산, 관리자 상품·재고 관리, [회원가입](https://makershop.seungjuh.com/signup), [로그인](https://makershop.seungjuh.com/login), 비밀번호 재설정, 내 계정 관리, 관리자 추가 인증과 활동 기록을 제공합니다. 테스트 결제·대사·출고·교환·부분 환불·주문 문의를 지원하며 실제 결제·배송은 제외합니다.

- Next.js + TypeScript 정적 내보내기, Nginx
- Java 21, Spring Boot, MyBatis, Flyway, MariaDB 11.4
- GitHub Actions → GHCR → AWS Lightsail / Docker Compose

## 회원 기능

[마이페이지](http://127.0.0.1:3300/my)에서 주문, 찜, 구매 인증 후기, 쿠폰과 적립금을 확인합니다. 관리자는 회원 검색·정지, 적립금 조정, 정액 쿠폰 생성·지급, 후기 공개 설정, 공지·FAQ 편집을 할 수 있습니다. 사진은 상품과 같은 버킷의 환경별 `reviews/` 하위 경로를 사용합니다.

- 할인 후 배송비 제외 상품액의 1%를 배송 완료 시 적립합니다. 유효기간은 지급 후 365일입니다. 부분 반품 시 누적 상품액에 비례해 환불하고 사용액 복원과 구매 적립 회수를 분리합니다.
- Google 로그인은 선택 사항입니다. 로컬에서 `.env.local`에 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`을 설정하고 웹 클라이언트에 `http://127.0.0.1:3300/api/auth/google/callback`을 등록합니다. 운영 콜백은 `https://makershop.seungjuh.com/api/auth/google/callback`입니다. 기존 회원은 비밀번호 로그인 후 내 계정에서 같은 이메일로 연결합니다. 키가 없으면 버튼은 표시되지 않습니다.

## 로컬 개발

Java 21, Node.js, Docker Compose 환경에서 `./scripts/local.sh`를 실행합니다. 최초 실행 시 로컬 전용 자격 증명이 자동 생성됩니다. 기존 계정의 비밀번호는 다시 설정되지 않습니다.

- [관리자 로그인](http://127.0.0.1:3300/admin/login) → [Mailpit](http://127.0.0.1:18025) 인증 → [카테고리](http://127.0.0.1:3300/admin/categories) → [상품 등록](http://127.0.0.1:3300/admin/product)
- [상품 목록](http://127.0.0.1:3300/admin/products)에서 시리즈 및 SKU 검색, 상품 미리보기와 판매 상태 변경
- [재고 관리](http://127.0.0.1:3300/admin/inventory)에서 옵션별 입출고·품절·변경 이력 확인.
- [진열 관리](http://127.0.0.1:3300/admin/display)에서 배너 문구·연결 상품과 추천 순서 설정, [배송비 설정](http://127.0.0.1:3300/admin/settings)에서 기본 요금과 무료 배송 기준 설정
- [상품 목록](http://127.0.0.1:3300/products) → 상세 → [장바구니](http://127.0.0.1:3300/cart). 바로 구매 또는 선택 주문 → 주문서 → 결제 대기. 테스트 정보만 입력하세요. 15분 내 결제를 시작하세요. 승인 시 실재고 차감, 실패·만료 시 예약 해제, 전액 취소 확정 시 재고 복원이 적용됩니다.
- 로컬 기본 결제창: 승인 성공 / 거절 / 승인 후 응답 유실. 유실 시 중복 결제를 막고 60초 후부터 자동 조회합니다. [결제 내역](http://127.0.0.1:3300/admin/payments) · [결제 대사](http://127.0.0.1:3300/admin/reconciliation)에서 수동 조회도 가능합니다.
- 토스페이먼츠 결제창: 루트의 git 제외 파일 `.env.local`에 동일 상점의 API 개별 연동 키 `TOSS_CLIENT_KEY=test_ck_…`, `TOSS_SECRET_KEY=test_sk_…`를 설정하고 로컬 서버를 재시작합니다. 시크릿 키는 서버에서만 사용합니다. 실키는 거부하며 로컬 외에서는 키가 없으면 결제를 비활성화합니다.
- 웹훅 연동 테스트 시 결제사에 테스트 서버의 HTTPS 경로 `/api/shop/payments/webhook`을 PAYMENT_STATUS_CHANGED 대상으로 등록합니다. localhost에는 외부 웹훅이 전달되지 않습니다. PG 응답 미확정 시 재고를 임의로 풀지 않습니다. 결제 환경을 전환하기 전에 미확정 건을 먼저 처리하세요.
- [배송 관리](http://127.0.0.1:3300/admin/shipments) → 상품 준비 → 운송장 등록 → 배송 완료 또는 고객 수령 확인. 실제 택배 연동은 없으며 발송 전까지만 즉시 취소할 수 있습니다.
- [교환·반품 관리](http://127.0.0.1:3300/admin/claims) → 회수 송장 → 검수 → 환불 또는 재발송. 한 번에 한 옵션씩 신청합니다. 동일가 교환은 재고를 예약하고, 반품은 상품 단가 × 수량으로 계산합니다. 전량 반품 마지막 건에는 최초 배송비를 더합니다. 테스트 회수비는 0원입니다.
- [고객센터](http://127.0.0.1:3300/support) · [문의 답변](http://127.0.0.1:3300/admin/inquiries) · [Mailpit 주문 알림](http://127.0.0.1:18025). 실제 운영 전 사업자·반품지·배송비 정책, PG 계약과 웹훅, SMTP 수신을 별도로 점검하세요.
- [배송지](http://127.0.0.1:3300/my/addresses) · [내 주문](http://127.0.0.1:3300/my/orders) · [비회원 조회](http://127.0.0.1:3300/guest-order) (주문번호 + Mailpit 인증) · [관리자 주문 검색](http://127.0.0.1:3300/admin/orders)
- `./scripts/docs.sh`로 격리 DB에서 주문 API·권한·가격 변경·롤백, 동일 키 100회, 재고 10개에 100건 경쟁, 만료 재실행을 검증하고 API와 데이터 모델을 생성합니다.
- 로컬 웹 실행 중 `./scripts/test-orders.sh`로 임시 MariaDB·Mailpit·Spring Boot에서 회원 및 비회원 주문, 이메일 인증, 배송지 변경, 운송장 등록, 수령, 부분 환불, 문의 답변을 PC·모바일로 검증합니다.
- Chrome 및 로컬 서버 실행 후 frontend에서 `npm run test:admin-ui`, `npm run test:shop-ui`로 PC·모바일을 검사합니다. 고객 테스트는 재고가 있는 판매 상품 1개 이상이 필요하며 별도 비회원 세션에서 실행됩니다.

## 상품 이미지

- S3 `seungjuh` (ap-northeast-2): 로컬 실행 스크립트는 `makershop-local/products/`, 운영 Compose는 `makershop/products/` 아래에 JPEG를 저장합니다. 브라우저는 `https://storage.seungjuh.com/{imageKey}`에서 직접 조회합니다.
- 로컬은 AWS SDK 기본 자격 증명 체인을 사용합니다. 운영은 실행 역할 또는 비공개 환경 변수 `MAKERSHOP_AWS_ACCESS_KEY_ID`, `MAKERSHOP_AWS_SECRET_ACCESS_KEY`, 필요 시 `MAKERSHOP_AWS_SESSION_TOKEN`을 사용합니다. 업로드 권한은 해당 환경의 객체 경로에만 `s3:PutObject`를 부여하세요. 브라우저에는 AWS 키를 전달하지 않습니다.
- 기존 DB 업그레이드 전 백업하고 이전 버전의 쓰기를 중지하세요. Flyway V7~V9에서 기존 JPEG를 업로드하고 CloudFront 원본 대조 후 BLOB 컬럼을 제거합니다. 실패 시 원인과 DB 상태를 확인한 뒤 재시도합니다. 이미지 URL은 초안도 공개 접근 가능하므로 상품용 공개 이미지에만 사용합니다.

## 컨테이너 실행

Docker Compose가 설치된 환경에서 루트에 비공개 .env 파일을 만듭니다.
DB_PASSWORD, ROOT_PASSWORD에 서로 다른 임의의 비밀번호를, ADMIN_EMAIL에 관리자 연락처를 설정합니다.

```sh
PRODUCT_PREFIX=makershop-local docker compose up -d --build
curl http://127.0.0.1:13300/api/store
```

웹은 13300, API는 14200 포트를 루프백에만 바인딩합니다. DB는 내부 네트워크에서만 접근합니다.
처음 시작할 때 Flyway가 매장·계정·상품·재고·장바구니·진열·배송비 테이블을 초기화합니다.

### 인증 설정

- 로컬 HTTP 개발에만 COOKIE_SECURE=false를 사용합니다. 운영은 HTTPS와 Secure 쿠키가 기본입니다.
- SMTP_HOST, SMTP_PORT(기본 465), SMTP_USER, SMTP_PASSWORD, MAIL_FROM을 환경에 설정합니다. 로컬 격리 메일함에서만 SMTP_SSL=false(인증 없음)를 사용합니다.
- 관리자 이메일은 일반 가입·비밀번호 찾기로 등록하거나 재설정할 수 없습니다. 최초 신뢰 환경에서 ADMIN_BOOTSTRAP_PASSWORD에 20자 이상의 임의 비밀번호를 주입한 뒤 API를 시작합니다. 생성 확인 후 변수를 제거하고 컨테이너를 재생성합니다. 기존 계정은 덮어쓰지 않습니다.
- /admin/login에서 비밀번호와 같은 브라우저에서 요청한 이메일 인증번호를 입력합니다. 로그인 후 내 계정에서 비밀번호를 변경할 수 있습니다.
- 이메일 인증번호는 10분간 유효하고 5회까지 검증하며 용도별 재요청 간격은 60초입니다. 서버 재시작 시 세션과 진행 중인 인증이 종료됩니다.
- ./scripts/docs.sh 실행 시 격리된 MariaDB와 모의 메일 발송기를 사용하는 인증 통합 테스트도 수행합니다. 테스트용 EXPORT_DOCS를 운영 DB 연결에 설정하지 마세요.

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

- [관리자 UI 가이드 및 버튼 대비 테스트](docs/admin-ui.md)
