# MakerShop

[메이커샵](https://makershop.seungjuh.com) · 3D 프린터로 직접 출력한 미니 피규어 쇼핑몰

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
