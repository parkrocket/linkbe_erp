// 로그인 2단계 인증(피그마 41) — 6칸 번호 입력 계산

// 칸 하나에 들어온 값 → 6칸. 숫자만, 여러 글자(붙여넣기·이미 찬 칸에 입력)는 그 칸부터 차례로, 넘치면 버림. 비우면 그 칸만 지움
export function fillDigits(prev: string[], index: number, input: string): string[] {
    const next = [...prev];
    const digits = input.replace(/\D/g, '');
    if (!input) next[index] = '';
    for (let i = 0; i < digits.length && index + i < next.length; i++) next[index + i] = digits[i];
    return next;
}

// 남은 초 → 'mm:ss'
export const mmss = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
