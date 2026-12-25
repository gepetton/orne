# 오르네 프런트엔드 작업 지침

## 구조

React와 TypeScript를 사용하며 Vite로 빌드한다. 화면과 관련 CSS는 `src/features/<기능>/`, 여러 기능에서 쓰는 UI·차트·거래 컴포넌트는 `src/shared/`에 둔다. 데이터 접근과 도메인 로직은 `src/lib/`, 정적 파일과 라이선스는 `public/`에 둔다. Vercel 진입점은 `middleware.ts`다.

## 스타일

레이아웃과 요소는 JSX의 Tailwind 유틸리티를 우선하고 반복되는 구성은 React 컴포넌트로 재사용한다. 문맥·상태에 따라 달라지는 CSS는 기존 선택자 범위와 계층을 유지한다. 유틸리티보다 앞서는 별도 계층을 추가하지 않는다. 색은 토큰을 사용하고 `npm run style:fix`와 `npm run style:check`로 확인한다. 유틸리티로 바꿀 수 있는 선언이 간단한 선택자에 새로 생기면 `style:check`가 막으니 JSX로 옮기고, 꼭 CSS여야 하면 그 줄 위에 `/* css-only: 이유 */`를 적는다.

## 개발과 검증

- Node.js 22.12 이상에서 `npm ci`로 잠금 파일의 의존성을 설치하고 `npm run dev`로 실행한다.
- `npm run typecheck`, `npm run lint`, `npm run build`를 실행한다.
- 전체 브라우저 설정은 GitHub Actions의 수동 `Full browser tests`에서 실행한다. 로컬 검증은 단일 스펙 파일을 `--workers=1`로 실행하는 범위까지 허용한다.
- 기본 브라우저 설정은 루트 `playwright.config.ts`, 따로 서버와 환경 변수를 띄우는 묶음 설정은 `tests/config/<묶음>.config.ts`에 둔다. 묶음 하나는 `npx playwright test --config tests/config/<묶음>.config.ts <스펙>`, Actions에서는 `configuration` 입력에 `<묶음>.config.ts`를 넣는다. Vercel middleware가 쓰는 보조 코드는 `edge/`에 둔다.
- 변경 전후에 Git 상태를 확인하고 다른 작업자의 변경을 보존한다. 화면 수정 시 PC·모바일 적용 범위를 확인한다.
- 금액과 수량의 원본 정밀도를 계산과 요청에서 보존한다. 지연·결측·권한 오류를 임의의 시세나 영점으로 바꾸지 않는다.
- 키와 토큰, 개인 계정, 내부 운영 기록을 공개 저장소에 포함하지 않는다. 정적 자산은 출처와 사용 조건을 확인한다.

## 배포

원격 main에 커밋된 소스로만 운영 배포한다. 해당 커밋의 깨끗한 체크아웃에서 CI 통과를 확인하고 배포 ID와 커밋을 대조한다. 운영 점검 모드는 별도 승인으로 변경한다.
