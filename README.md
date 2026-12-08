# 휴가 신청 페이지

직원들이 GitHub Pages의 한 페이지에서 휴가 일정을 확인하고 희망 휴가를 제출하는 프로젝트입니다. 데이터는 Supabase(회사 계정 infinique.kr 프로젝트)에 저장합니다.

Employees can check and submit vacation periods from one GitHub Pages screen. Data is stored in Supabase (infinique.kr project).

## 사용 방식

1. 이름 버튼을 누릅니다. 이름 아래에 이번 연차 기간의 남은 일수(`잔여 N일`)가 표시됩니다.
2. `안씀` 또는 휴가 일수를 누릅니다. 남은 일수보다 긴 일수는 누를 수 없습니다.
3. 휴가를 쓰는 경우 달력에서 시작일을 누릅니다. 날짜를 누르면 해당 구간이 바로 추가됩니다.
4. 선택 내용이 맞으면 `저장`을 누릅니다.
5. 페이지 아래 `직원별 연차 현황`에서 각자의 연차·사용·잔여 일수를 확인합니다.

`안씀`을 저장하면 해당 이름의 기존 휴가 일정이 삭제됩니다.
`선택해제`는 지금 고른 이름·일수·날짜와 저장하지 않은 구간만 해제합니다. 저장된 휴가 기록은 지우지 않습니다.
휴가 일수는 주말과 법정 공휴일을 제외한 근무일 기준으로 계산됩니다.

## 연차 계산 (근로기준법 제60조, 입사일 기준)

| 근속 | 연차 | 사용 기한 |
| :---: | :---: | :---: |
| 1년 미만 | 매월 개근 시 1일, 최대 11일 | 입사 1년이 되는 날까지 |
| 1년 이상 | 15일 | 생긴 날부터 1년 |
| 3년 이상 | 16일, 이후 2년마다 1일 추가 | 생긴 날부터 1년 |
| 최대 | 25일 | 생긴 날부터 1년 |

- 연차 기간은 입사일부터 1년 단위입니다. 휴가는 시작일이 속한 연차 기간에서 차감됩니다.
- 입사일은 공개하지 않습니다. 관리자 화면에서만 보고 바꿀 수 있으며, 신청 페이지는 서버가 계산한 연차 기간(시작·끝·일수)만 받습니다.
- 1년 미만 기간에는 그날까지 생긴 일수만큼만 쓸 수 있습니다(오늘 이후 일정 기준).
- 매월 개근을 가정합니다.
- 입사일이 없는 사람은 달력 연도별로 `vacation_settings.max_days`(현재 12일)를 적용합니다.

## 파일 구성

- `index.html`: 화면 마크업 (신청 패널, 달력, 직원별 연차 현황, 연차 기준 안내)
- `style.css`: 화면 스타일
- `script.js`: 달력 렌더링, 날짜 선택, 연차 계산, Supabase 조회·저장
- `logo.svg`: 좌상단 로고 자리(임시). 실제 로고 파일로 바꾸면 됩니다.
- `admin.html`, `admin.js`: 관리자 화면 (https://infinique.co.kr/vacation/admin.html)

## 화면 기능

- 우측 상단 `따라하기`: 이름 → 일수 → 시작일 → 구간 확인 → 저장 → 연차 현황 순서로 강조하며 안내합니다. 강조된 곳을 직접 누르면 다음 단계로 넘어갑니다.
- 우측 상단 `?`: 사용 방법 안내창을 엽니다.
- `직원별 연차 현황`, `연차 기준 안내`는 제목을 눌러 접고 펼 수 있습니다(처음에는 접힌 상태).

## 관리자 화면

- 처음 열면 관리자 비밀번호를 직접 정합니다(6자 이상, 한 번만). 이후에는 관리자 화면에서만 바꿀 수 있습니다.
- 사람 추가, 빼기·다시 넣기, 이름·색상·입사일 수정, 순서 변경이 가능합니다.
- 뺀 사람의 휴가 기록은 지우지 않고 남겨 둡니다. 다시 넣으면 그대로 보입니다.
- 비밀번호는 Supabase `vacation_admin` 테이블에 해시로 저장되며 공개 접근이 막혀 있습니다.
- `code.gs`: 이전 Google Sheets 방식의 Apps Script (현재 사용하지 않음, 참고용)

## Supabase 구성

프로젝트: `infinique.kr` (`umzfjxrrotvwcmurzduz`)

| 테이블 | 내용 |
| :---: | :---: |
| `vacation_members` | 이름·색상·순서·입사일(`hire_date`). `active`를 끄면 화면에서 빠집니다. |
| `vacation_settings` | `max_days` 입사일이 없는 사람의 연간 일수 (현재 12) |
| `vacation_periods` | 저장된 휴가 구간 |
| `vacation_status` | `안씀` 선택 여부 |
| `vacation_holidays` | 근무일 계산에서 빼는 법정 공휴일 (2025~2028) |

신청 페이지는 `vacation_data`, `vacation_save`, `vacation_clear` 함수로만 읽고 씁니다. 입사일·인원 변경은 관리자 비밀번호가 필요한 `vacation_admin_*` 함수로만 할 수 있습니다. 이름·일수·겹침·연차 기간별 합계·1년 미만 발생 일수 검증은 함수 안에서 처리합니다. 테이블에 직접 쓰는 것은 막혀 있습니다.

인원 추가·제외, 공휴일 추가는 Supabase 대시보드의 Table Editor에서 바로 바꾸면 되고 코드 수정이나 재배포가 필요 없습니다. 2029년 이후 공휴일은 해마다 추가해야 합니다.

## 배포

- 주소: https://infinique.co.kr/vacation/ (관리자: https://infinique.co.kr/vacation/admin.html)
- 저장소 `infinique618/va`의 `main` 브랜치에 올리면 GitHub Pages(https://infinique618.github.io/va/)에 반영되고, Cloudflare Worker `vacation`이 `infinique.co.kr/vacation*` 요청을 이 GitHub Pages로 연결합니다.
- GitHub Pages 주소나 예전 주소(mindfiber.github.io/va)로 들어오면 infinique.co.kr/vacation으로 이동합니다.
