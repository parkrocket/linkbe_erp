import { ExternalLink } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import type { InquiryCheck, InquiryCheckStatus } from '@/lib/homepage';

// 문의 상세 · 무료 진단 결과 패널(시안 관리자PC_15-3) — linkbe.kr 무료 점검 결과 화면에서 낸 상담에 함께 온 결과 요약
// 값은 고객 브라우저가 보낸 것(서버가 칸·길이만 정리) → 글자로만 표시. 결과 다시 보기는 linkbe.kr에서 같은 주소를 새로 점검
const GRADE_TONE: Record<InquiryCheck['grade'], string> = { A: 'text-approved-fg', B: 'text-primary', C: 'text-pending-fg', D: 'text-rejected-fg', F: 'text-rejected-fg' };
const STATUS: Record<InquiryCheckStatus, { label: string; tone: BadgeTone }> = {
    bad: { label: '시급', tone: 'rejected' },
    warn: { label: '개선 권장', tone: 'pending' },
    good: { label: '양호', tone: 'approved' },
};
const scoreTone = (n: number): BadgeTone => (n >= 70 ? 'approved' : n >= 50 ? 'pending' : 'rejected');
// AI 서비스 이름(점검의 로봇 회사 → 사람들이 아는 이름)
const AI_NAME: Record<string, string> = { OpenAI: 'ChatGPT', Anthropic: 'Claude', Google: 'Gemini · 구글', Perplexity: 'Perplexity', Microsoft: 'Copilot', 네이버: '네이버' };
const SHOW_ITEMS = 5; // 시급·개선 권장 먼저 다섯 줄, 나머지 양호는 한 줄로

export function InquiryCheckPanel({ check }: { check: InquiryCheck }) {
    const total = check.counts.good + check.counts.warn + check.counts.bad;
    // 답변용 로봇만(점수에 들어가는 것) — 회사별로 모두 허용 '준비됨', 일부 '보완', 모두 막힘 '막힘'
    const ai = Object.entries(
        check.bots
            .filter(b => b.scored)
            .reduce<Record<string, boolean[]>>((m, b) => ((m[b.company] ??= []).push(b.allowed), m), {}),
    ).map(([company, allowed]) => {
        const n = allowed.filter(Boolean).length;
        const [label, tone]: [string, BadgeTone] = n === allowed.length ? ['준비됨', 'approved'] : n ? ['보완', 'pending'] : ['막힘', 'rejected'];
        return { name: AI_NAME[company] ?? company, label, tone };
    });
    const order: InquiryCheckStatus[] = ['bad', 'warn'];
    const problems = order.flatMap(s => check.items.filter(i => i.status === s));
    const goods = check.items.filter(i => i.status === 'good');
    const shown = problems.slice(0, SHOW_ITEMS);
    const again = `https://linkbe.kr/check?url=${encodeURIComponent(check.host)}`;

    return (
        <section aria-label="무료 진단 결과" className="rounded-2xl border border-line p-4">
            <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-bold">무료 진단 결과</h3>
                <p className="text-base font-bold">
                    {check.counts.good} / {total} <span className="text-sm font-semibold text-muted">양호</span>
                </p>
            </div>
            <div className="mt-3 flex flex-col gap-2.5 rounded-xl bg-surface p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                    <p className={`mr-1 text-xl font-bold ${GRADE_TONE[check.grade]}`}>
                        {check.grade} · {check.total}점
                    </p>
                    {check.scores.entity !== null && check.scores.entity < 50 && <Badge tone="rejected">엔티티 {check.scores.entity}</Badge>}
                    {check.blocking > 0 && <Badge tone="rejected">막는 스크립트 {check.blocking}</Badge>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {(['seo', 'aeo', 'geo'] as const).map(k =>
                        check.scores[k] === null ? null : (
                            <Badge key={k} tone={scoreTone(check.scores[k])}>
                                {k.toUpperCase()} {check.scores[k]}
                            </Badge>
                        ),
                    )}
                </div>
                {ai.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {ai.map(a => (
                            <Badge key={a.name} tone={a.tone}>
                                {a.name} {a.label}
                            </Badge>
                        ))}
                    </div>
                )}
                {check.top.length > 0 && <p className="font-semibold break-words">먼저 손볼 곳 : {check.top.join(' · ')}</p>}
                <p className="text-xs">
                    <a href={again} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                        {check.host} 다시 점검해 보기
                        <ExternalLink aria-hidden className="size-3" />
                    </a>
                </p>
            </div>
            {(shown.length > 0 || goods.length > 0) && (
                <ul className="mt-3 flex flex-col gap-2">
                    {shown.map(i => (
                        <li key={i.label} className="flex items-center justify-between gap-2">
                            <span className="break-words">{i.label}</span>
                            <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                        </li>
                    ))}
                    {problems.length > SHOW_ITEMS && <li className="text-xs text-faint">그 밖에 보완할 곳 {problems.length - SHOW_ITEMS}개</li>}
                    {goods.length > 0 && (
                        <li className="flex items-center justify-between gap-2">
                            <span className="break-words">
                                {goods[0].label}
                                {goods.length > 1 && ` 외 ${goods.length - 1}개`}
                            </span>
                            <Badge tone="approved">양호</Badge>
                        </li>
                    )}
                </ul>
            )}
        </section>
    );
}
