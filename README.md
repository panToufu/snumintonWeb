This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## OB 신청 인원 제한

- 한 일정에 OB는 최대 4명까지 신청할 수 있습니다. 현재 OB 신청을 받는 정기 운동과 레슨에 모두 적용됩니다.
- OB는 기존과 같이 일반 정원 및 대기열과 별도로 집계합니다. 일반 부원과 게스트의 신청 방식은 유지합니다.
- 신청 화면에 규칙과 OB 신청 인원을 표시하고, 4명 이상이면 OB 신청 버튼을 비활성화합니다. 명단 새로고침으로 취소 후 빈자리를 확인할 수 있습니다.
- API가 OB 인원을 확인하며, DB 트리거가 동시 신청을 일정별로 직렬화해 초과 신청을 막습니다. 정원 초과 응답은 HTTP 409, `OB_CAPACITY_REACHED`입니다.
- 기존에 4명을 초과한 명단은 보존합니다. 추가 OB 신청은 현재 인원이 4명 미만으로 줄어든 뒤 가능합니다. 기존 신청의 출석·입금 수정은 가능합니다.

배포 전에 `supabase/migrations/20261024040533_enforce_ob_application_capacity.sql`을 해당 Supabase 프로젝트에 적용해야 합니다. **API의 사전 인원 검사만으로는 동시 신청을 막을 수 없습니다.** 제한 변경 시 `lib/application-policy.ts`와 DB 트리거의 숫자를 함께 변경하세요.

## 공지 팝업

메인 화면 좌측 상단의 알림 버튼을 누르면 공지 목록이 열리고, 항목을 선택하면 해당 공지의 상세 팝업이 표시됩니다. 아이콘 우측 상단의 파란 원형 배지는 읽음 여부와 관계없이 등록된 전체 공지 수를 표시합니다. 처음 방문하면 아직 확인하지 않은 공지 하나를 자동으로 표시하며, 확인 버튼·닫기 버튼·Escape·팝업 바깥 클릭으로 닫을 때 해당 브라우저의 `localStorage`에 공지별 확인 여부를 저장합니다. 같은 공지는 다음 방문부터 자동으로 표시하지 않습니다. 브라우저 데이터를 삭제하거나 다른 브라우저·기기를 사용하면 다시 표시될 수 있습니다.

새 공지는 `components/SiteNotice.tsx`의 `notices` 배열 앞에 추가하면 목록과 배지에 함께 반영됩니다. 기존 공지를 변경할 때는 해당 항목의 내용과 `storageKey` 버전을 함께 변경하세요. 브라우저 저장소 사용이 차단된 경우에도 공지를 읽고 닫을 수 있지만, 확인 여부는 다음 방문까지 유지되지 않을 수 있습니다.

## 버튼 반응 지연 점검 및 수정

2026-11-02 기준, 클라이언트의 모든 네트워크 요청과 해당 API 경로를 점검했습니다.

| 기능 | 확인한 문제와 처리 |
| --- | --- |
| 현장 출석 체크 | 저장 후 전체 명단을 다시 읽어야 색상이 바뀌던 구조를 제거했습니다. 즉시 표시하고 저장 중에는 해당 신청자의 조작을 막으며, 실패하면 해당 항목만 복구합니다. 다른 신청자는 계속 체크할 수 있습니다. |
| 지각콕 제출·불참비·게스트비 확인 | 출석과 동일한 전체 재조회·중복 클릭 문제를 같은 방식으로 수정했습니다. |
| 신청 정보 수정·삭제 | 저장 응답으로 해당 행을 수정하거나 제거합니다. 삭제 후 대기 순번을 다시 계산하며, 실패를 성공으로 표시하지 않습니다. |
| 일정 선택과 명단 조회 | 이전 일정의 느린 응답·오류가 새 일정 명단을 덮지 않도록 보호했습니다. 조회 중·실패·재시도 상태를 구분합니다. |
| 공개·관리자 월별/기간별 출석부 | 가장 최근 요청만 반영하고, 조회 중 표시 및 오류·재시도를 추가했습니다. |
| 일정 수정·삭제, 정기운동·행사·번개 등록 | 저장 후 전체 일정 재조회 대신 저장 결과를 반영합니다. 중복 실행을 막고 초기 일정 로딩 중 등록을 차단합니다. |
| 부원 추가·삭제, 임원진 임명·해임 | 전체 명단 재조회 대신 변경한 항목만 반영하며 중복 실행과 초기 로딩 중 변경을 막습니다. |
| 사이트 설정 | 기존 저장 중 표시를 유지하고, 렌더링 전 중복 클릭과 초기 설정 조회 중 저장을 차단합니다. |
| 공개 신청·게스트 입금 확인 후 신청 | 저장 응답의 신청자를 즉시 명단에 추가합니다. 초기 명단이 불완전했을 때만 재조회하며 중복 제출을 막습니다. 다른 일정으로 이동했다면 이전 신청 응답이 새 폼을 초기화하지 않습니다. |
| 부원 인증·임원진 로그인 | 동기적인 중복 제출 방지를 추가했습니다. 부원 인증 중에는 진행 상태를 표시하고 초기 인증 조회가 새 인증 결과를 덮지 못하게 했습니다. |
| 공지·언어 전환·입금 계좌 복사 | 로컬 상태 또는 브라우저 API를 사용하므로 전체 명단 재조회로 인한 지연 원인은 없습니다. |

출석 저장 API는 신청 내역과 일정 종류를 한 번의 관계 조회로 검증하고, 저장된 행을 응답합니다. 정상적인 출석 변경 한 번의 DB 요청은 기존 6회(인증·신청·일정·수정 + 재조회 인증·명단)에서 3회(인증·관계 조회·수정)로 줄었습니다. 서버의 세션·출석 대상 검증은 유지합니다. 별도 DB 마이그레이션은 필요하지 않습니다.

진행 중인 투표의 참여·불참·텍스트 제출 버튼에는 기존 코드상 이벤트 처리기와 저장 API가 없습니다. 이는 이번 지연과 원인이 다른 미구현 기능이며 이번 수정에 포함하지 않았습니다.

Node.js 24 이상에서 `npm test`로 느린 저장, 실패 복구, 동시 조작, 일정 전환, 오래된 응답 및 출석 API 검증 회귀 테스트를 실행할 수 있습니다. `npm run build`로 타입 검사와 프로덕션 빌드를 확인합니다. 운영 데이터 검증은 읽기 전용으로 수행했고 실제 출석·입금 기록을 변경하지 않았습니다.

## 로컬 실행

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
