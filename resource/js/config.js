/* =========================================================
   Supabase 연결 설정 (모든 페이지 공통)
   - 출석 전용 Supabase 프로젝트 (hgnn-youth-attendance). 온라인 주보와 DB를 같이 쓰지 않음
   - publishable 키는 공개되어도 괜찮은 키. 테이블은 RLS 로 막혀 있고 att_ 함수만 호출 가능
   - secret, service_role 키는 절대 넣지 않음
========================================================= */
const SUPABASE_URL = 'https://jmrmpwvvgvalfygtdiis.supabase.co';
const SUPABASE_KEY = 'sb_publishable_vIcrCz5aqjBRVQ6ygOzlhw_Lv52k6MO';
