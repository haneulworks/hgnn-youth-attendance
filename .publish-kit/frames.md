# 페이지 ↔ 디자인 목록

디자인 자료가 없습니다(`designSource: none`). 화면 구성은 `ATTENDANCE.md` 3장(디자인 방향)과 4장(함수, 문구)을 기준으로 합니다. 한 파일에 여러 화면이 있으면 화면 영역(id)을 같이 적습니다.

| 코드 | 페이지 | 사이트 경로 | 마크업 파일 | 화면 영역 | 페이지 스타일 파일 | 단계 | 비고 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A01 | 학생 출석 입력 | /index.html | index.html | `#view-form`, `#view-notice`, `#view-loading` | resource/scss/_main.scss | 3 | 디자인 확인 대상. 폼은 유효한 QR이 있어야 열림 |
| A02 | 학생 비밀번호 변경 | /index.html | index.html | `#view-pin` (예정) | resource/scss/_main.scss | 4 | 건너뛰기 버튼 없음 |
| A03 | 학생 출석 완료 | /index.html | index.html | `#view-done` (예정) | resource/scss/_main.scss | 4 | 체크 애니메이션, reduced-motion 생략 |
| A04 | 태블릿 QR | /qr.html | qr.html | | resource/scss/_sub.scss | 4 | 멀리서 읽히는 글자 |
| A05 | 관리자 로그인 | /admin/index.html | admin/index.html | | resource/scss/_sub.scss | 5 | supabase-js 이메일 로그인 |
| A06 | 관리자 오늘의 출석 | /admin/index.html | admin/index.html | | resource/scss/_sub.scss | 5 | 숫자 먼저, 표 다음. 모바일은 한 줄 목록 |
| A07 | 관리자 학생 관리 | /admin/index.html | admin/index.html | | resource/scss/_sub.scss | 5 | '비밀번호 변경 전' 표시 |
| A08 | 관리자 출석 설정 | /admin/index.html | admin/index.html | | resource/scss/_sub.scss | 5 | 기능 노출 켜고 끄기 |
| A09 | 학생 출석 현황 | /status.html | status.html | | resource/scss/_main.scss | 6 (2차) | 기본 꺼짐 |
| A10 | 관리자 출석 통계·그룹 | /admin/index.html | admin/index.html | | resource/scss/_sub.scss | 6 (2차) | 기본 꺼짐 |
