-- =====================================================================
-- 데모 회사 (데모 모드에서 처음 한 번만 넣음). 모든 이름과 날짜는 시험용 가상 자료입니다.
-- 날짜는 오늘을 기준으로 계산하므로 언제 열어도 최근 일정이 보입니다.
-- =====================================================================

insert into companies (id, name, settings) values
('11111111-1111-4111-8111-111111111111', '데모 회사',
 '{"leave": {"yearBasis": "calendar", "defaultDays": 12}}');

insert into departments (id, company_id, name, sort_order) values
('dddddddd-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', '경영지원팀', 1),
('dddddddd-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', '디자인팀', 2),
('dddddddd-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', '개발팀', 3);

insert into auth.users (id, email) values
('aaaaaaaa-0000-4000-8000-000000000001', 'ceo@demo.test'),
('aaaaaaaa-0000-4000-8000-000000000002', 'admin@demo.test'),
('aaaaaaaa-0000-4000-8000-000000000003', 'design.lead@demo.test'),
('aaaaaaaa-0000-4000-8000-000000000004', 'designer@demo.test'),
('aaaaaaaa-0000-4000-8000-000000000005', 'dev.lead@demo.test'),
('aaaaaaaa-0000-4000-8000-000000000006', 'developer@demo.test');

insert into members (id, company_id, user_id, name, email, department_id, position, role, hire_date, sort_order) values
('bbbbbbbb-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', '김민준', 'ceo@demo.test', 'dddddddd-0000-4000-8000-000000000001', '대표', 'owner', '2019-03-04', 1),
('bbbbbbbb-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000002', '이서연', 'admin@demo.test', 'dddddddd-0000-4000-8000-000000000001', '매니저', 'admin', '2022-07-01', 2),
('bbbbbbbb-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000003', '박지훈', 'design.lead@demo.test', 'dddddddd-0000-4000-8000-000000000002', '팀장', 'manager', '2021-01-04', 3),
('bbbbbbbb-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000004', '최유나', 'designer@demo.test', 'dddddddd-0000-4000-8000-000000000002', '디자이너', 'member', '2025-02-03', 4),
('bbbbbbbb-0000-4000-8000-000000000005', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000005', '정도윤', 'dev.lead@demo.test', 'dddddddd-0000-4000-8000-000000000003', '팀장', 'manager', '2023-05-15', 5),
('bbbbbbbb-0000-4000-8000-000000000006', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000006', '한예린', 'developer@demo.test', 'dddddddd-0000-4000-8000-000000000003', '개발자', 'member', (today() - interval '6 months')::date, 6);

insert into holidays (company_id, date, name) values
('11111111-1111-4111-8111-111111111111', make_date(extract(year from today())::int, 4, 15), '창립기념일')
on conflict do nothing;

-- 결재 흐름 예시: 사람을 바꿔 가며 실제 함수로 신청·결재합니다.
do $$
declare
  c uuid := '11111111-1111-4111-8111-111111111111';
  v jsonb;
  doc uuid;
begin
  -- 최유나: 지난달 연차 2일 → 박지훈 승인
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000004"}', false);
  v := leave_request('annual', today() - 25, 2, array['bbbbbbbb-0000-4000-8000-000000000003']::uuid[], '가족 여행');
  doc := (v ->> 'documentId')::uuid;
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}', false);
  perform document_act(doc, 'approve', '잘 다녀오세요.');

  -- 정도윤: 2주 뒤 연차 3일 → 김민준 승인
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}', false);
  v := leave_request('annual', today() + 14, 3, array['bbbbbbbb-0000-4000-8000-000000000001']::uuid[], '개인 일정');
  doc := (v ->> 'documentId')::uuid;
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}', false);
  perform document_act(doc, 'approve', null);

  -- 최유나: 다음 주 오후 반차 → 박지훈 결재 대기
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000004"}', false);
  perform leave_request('half_pm',
    (select min(d)::date from generate_series(today() + 5, today() + 15, interval '1 day') d where is_business_day(c, d::date)),
    0.5, array['bbbbbbbb-0000-4000-8000-000000000003']::uuid[], '병원 진료');

  -- 한예린: 연차 1일 → 정도윤 → 이서연 2단계 결재 대기
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000006"}', false);
  perform leave_request('annual', today() + 8, 1,
    array['bbbbbbbb-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000002']::uuid[], null);

  -- 이서연: 일반 기안 → 김민준 결재 대기
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000002"}', false);
  perform document_create_general('사무용품 구입 품의',
    '모니터 암 3개와 노트북 거치대 2개 구입을 요청합니다. 예상 금액은 42만원입니다.',
    array['bbbbbbbb-0000-4000-8000-000000000001']::uuid[]);

  perform set_config('request.jwt.claims', '', false);
end $$;

-- 캘린더·게시판·문서함·경비 정산 예시
do $$
declare
  c uuid := '11111111-1111-4111-8111-111111111111';
  v jsonb;
  post uuid;
  folder uuid;
  d1 date := (select min(d)::date from generate_series(today() + 2, today() + 9, interval '1 day') d where is_business_day(c, d::date));
begin
  -- 최고 관리자: 회사 일정, 필독 공지, 문서함 폴더
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000001"}', false);
  perform event_save(null, '전체 회의', d1, d1, 'company', '월간 매출 점검');
  perform event_save(null, '연말 대청소', today() + 16, today() + 16, 'company', null);
  v := post_save(null, 'notice', '연말 영업시간 안내',
    '12. 24.과 12. 31.은 오후 8시에 마감합니다. 마감 정리는 평소보다 30분 일찍 시작해 주세요.', true, true);
  perform post_save(null, 'notice', '위생 점검 체크리스트 갱신', '주방 위생 점검표가 새 양식으로 바뀌었습니다. 문서함 근무 규정 폴더를 확인해 주세요.', false, false);
  folder := (folder_save(null, '근무 규정', null) ->> 'id')::uuid;
  perform file_upload(folder, '근무 수칙.txt', 'text/plain', 120,
    replace(encode(convert_to('출근은 영업 시작 30분 전까지 합니다.' || chr(10) || '마감 후 가스 밸브와 냉장고 온도를 확인합니다.', 'UTF8'), 'base64'), chr(10), ''));
  perform folder_save(null, '디자인 자료', 'dddddddd-0000-4000-8000-000000000002');

  -- 박지훈: 부서 일정
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000003"}', false);
  perform event_save(null, '메뉴판 시안 회의', today() + 4, today() + 4, 'department', null);

  -- 최유나: 자유 게시글, 경비 신청(박지훈 결재 대기)
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000004"}', false);
  post := (post_save(null, 'free', '근처 점심 맛집 공유해요', '골목 끝 국숫집이 새로 열었어요. 점심 회전이 빨라서 좋습니다.') ->> 'id')::uuid;
  perform expense_request('거래처 미팅',
    jsonb_build_array(
      jsonb_build_object('date', today() - 3, 'category', '식대', 'description', '거래처 점심', 'amount', 46000),
      jsonb_build_object('date', today() - 2, 'category', '교통비', 'description', '택시', 'amount', 12800)
    ),
    array['bbbbbbbb-0000-4000-8000-000000000003']::uuid[],
    jsonb_build_array(jsonb_build_object('name', '영수증.txt', 'mime', 'text/plain', 'size', 30,
      'data', replace(encode(convert_to('점심 46,000원 / 택시 12,800원', 'UTF8'), 'base64'), chr(10), ''))));

  -- 정도윤: 댓글
  perform set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-4000-8000-000000000005"}', false);
  perform comment_add(post, '저도 가 봤는데 비빔국수가 맛있어요.');

  perform set_config('request.jwt.claims', '', false);
end $$;
