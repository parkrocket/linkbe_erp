// 상단 통합 검색 — 서버 GET /api/search 응답 모양과 화면 계산
export type SearchItem = { id: number; title: string; sub: string; badge?: string; href: string };
export type SearchGroup = { key: 'inquiries' | 'contracts' | 'orders' | 'members' | 'clients' | 'staff'; label: string; total: number; items: SearchItem[] };

// 배지 글자 → 색(서버가 보내는 한국어 상태 이름 기준, 없는 이름은 회색)
export const BADGE_TONE: Record<string, 'pending' | 'approved' | 'rejected' | 'info' | 'neutral'> = {
    신규: 'info',
    '처리 중': 'pending',
    완료: 'approved',
    '결제 대기': 'neutral',
    '입금 대기': 'pending',
    '입금 완료': 'info',
    취소: 'rejected',
    탈퇴: 'neutral',
    재직: 'approved',
    '승인 대기': 'pending',
    비활성: 'neutral',
    거절: 'rejected',
};

// 서버와 같은 규칙: 앞뒤 공백 빼고 2~50자
export const canSearch = (q: string) => {
    const n = q.trim().length;
    return n >= 2 && n <= 50;
};

// ↑↓ 이동 순서 — 묶음 순서대로 한 줄로 펼침(묶음 키를 붙여 id가 겹쳐도 구분)
export const flatItems = (groups: SearchGroup[]) => groups.flatMap(g => g.items.map(item => ({ ...item, group: g.key })));
