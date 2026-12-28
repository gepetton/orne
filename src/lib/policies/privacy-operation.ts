import { contactEmail } from '../contact'

export const supabaseAuthNotice = 'Supabase Pte. Ltd.는 Google·카카오 소셜 로그인 과정에서 인증 식별자, 로그인 제공자가 전달하는 계정 정보와 인증 세션을 처리합니다. 인증 요청 시 HTTPS를 통해 정보가 전달되며, 오르네의 Supabase Auth 프로젝트 기본 리전은 일본 도쿄(ap-northeast-1)입니다. Supabase 개인정보 문의는 privacy@supabase.com에서 접수합니다.'
export const supabaseBackupNotice = 'Supabase Auth 프로젝트는 Free 플랜을 사용하며 Supabase의 정기 프로젝트 DB 백업이 제공되지 않습니다.'
export const visitCountNotice = '방문자 수와 많이 본 화면을 세기 위해 Vercel Web Analytics를 사용합니다. 쿠키는 사용하지 않으며, 접속 요청 정보로 만든 하루짜리 식별값으로 방문자를 구분합니다. 방문 시각, 화면 주소(쿼리 제외), 이전 페이지 주소, 대략적인 지역, 기기와 브라우저 종류가 전달됩니다. 이 통계는 회원 정보와 연결하지 않습니다. 통계 화면에서는 최근 1개월의 기록을 볼 수 있습니다. Vercel은 이보다 오래 보관할 수 있습니다.'
export const visitCountSource = { label: 'Vercel Web Analytics의 개인정보 안내', href: 'https://vercel.com/docs/analytics/privacy-policy' }

export const privacyOperationNotice = {
  title: '현재 운영 정보',
  paragraphs: [
    `개인정보 문의와 열람·정정·삭제·처리정지 요청은 운영자가 ${contactEmail}에서 직접 접수합니다. 요청 내용과 본인 또는 대리 권한을 확인하는 데 필요한 최소한의 정보만 알려 주세요. 비밀번호, 인증 코드, 주민등록번호는 보내지 마세요.`,
    supabaseAuthNotice,
    '소셜 로그인은 오르네 회원가입 동의 전에 진행되므로 가입을 마치지 않아도 인증 시스템에 계정 정보가 남을 수 있습니다. 소셜 로그인 없이 공개 마켓을 이용할 수 있습니다.',
    '웹 화면은 Vercel이 전달합니다. 프로젝트의 기본 함수 실행 지역은 미국 워싱턴 D.C.이며, Hobby 플랜의 함수 실행 로그 보유 기준은 1시간입니다. 콘텐츠 전송 접속 지점은 접속 환경에 따라 달라집니다. 함수 실행 로그와 기타 보안·지원 기록은 각각 보유 기준이 적용됩니다.',
    visitCountNotice,
    '오르네 회원 데이터베이스는 Oracle Cloud의 대한민국 춘천 리전에 있으며 일일 백업을 수행합니다. 운영 서버에서 지정된 일일 백업 파일만 수정 시각 기준 7일 초과 정리 대상입니다. 별도 백업은 각각의 보유 기준을 따릅니다.',
    supabaseBackupNotice,
    '문의 메일은 Lark Mail에서 수신합니다. Gmail로 자동 전달하는 설정이 켜져 있으면 발신 주소, 제목, 본문과 첨부가 Gmail에서도 처리될 수 있습니다.',
  ],
  sources: [
    { label: 'Vercel 함수 지역 안내', href: 'https://vercel.com/docs/functions/configuring-functions/region' },
    { label: 'Vercel 함수 로그 안내', href: 'https://vercel.com/docs/logs/runtime#limits' },
    visitCountSource,
    { label: 'Supabase 데이터 처리 지역 안내', href: 'https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq' },
    { label: 'Supabase 플랜별 백업 안내', href: 'https://supabase.com/docs/guides/platform/backups' },
  ],
}
