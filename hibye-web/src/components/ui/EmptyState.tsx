import { Check, Inbox, Search } from 'lucide-react';
import { Button } from './Button';

type Props = {
    message: string; // 제목(한 줄)
    desc?: string; // 아래 설명
    // empty: 아직 없음, done: 처리할 것이 없음(초록 체크), search: 검색 결과 없음(물음표)
    tone?: 'empty' | 'done' | 'search';
    action?: { label: string; onClick: () => void };
    compact?: boolean; // 작은 카드·알림 패널 안
};

const ICON = { empty: Inbox, done: Check, search: Search };
const CIRCLE = { empty: 'bg-surface text-muted', done: 'bg-approved-bg text-approved-fg', search: 'bg-surface text-muted' };

// 데이터가 없을 때의 안내(피그마 '관리자PC_47_빈_목록'·'48_검색_결과_없음') — 원 아이콘 + 제목 + 설명 + 버튼
export function EmptyState({ message, desc, tone = 'empty', action, compact = false }: Props) {
    const Icon = ICON[tone];
    return (
        <div className={`flex flex-col items-center text-center ${compact ? 'gap-1.5 py-6' : 'gap-2 py-12'}`}>
            <span aria-hidden className={`grid place-items-center rounded-full ${CIRCLE[tone]} ${compact ? 'size-9' : 'size-11'}`}>
                <Icon className={compact ? 'size-4' : 'size-5'} />
            </span>
            <p className={`font-bold text-ink ${compact ? 'text-sm' : 'mt-1 text-[17px]'}`}>{message}</p>
            {desc && <p className="text-[13px] text-muted">{desc}</p>}
            {action && (
                <Button variant="secondary" className="mt-2 px-5 py-2 text-[13px]" onClick={action.onClick}>
                    {action.label}
                </Button>
            )}
        </div>
    );
}

// 검색 결과 없음 — "'키워드' 검색 결과가 없어요" + 검색 조건 초기화
export function NoResults({ query, desc = '다른 단어로 다시 찾아보거나 조건을 넓혀 보세요.', onReset }: { query: string; desc?: string; onReset: () => void }) {
    return <EmptyState tone="search" message={`'${query}' 검색 결과가 없어요`} desc={desc} action={{ label: '검색 조건 초기화', onClick: onReset }} />;
}
