// 엑셀 내려받기 — CSV(UTF-8 BOM이라 엑셀에서 한글이 바로 열림). 화면의 지금 필터 그대로
export type CsvCell = string | number | null | undefined;

// 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감쌈. 엑셀 수식으로 읽히는 =+-@ 시작 글자는 앞에 '를 붙임(CSV 수식 주입 방지)
const cell = (v: CsvCell) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (head: string[], rows: CsvCell[][]) => '﻿' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');

export function downloadCsv(filename: string, head: string[], rows: CsvCell[][]) {
    const url = URL.createObjectURL(new Blob([toCsv(head, rows)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 페이지로 나뉜 목록을 100건씩 끝까지 — fetchPage(page) → { items, total }
export async function fetchAll<T>(fetchPage: (page: number) => Promise<{ items: T[]; total: number }>, max = 5000): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; out.length < max; page++) {
        const { items, total } = await fetchPage(page);
        out.push(...items);
        if (!items.length || out.length >= total) break;
    }
    return out.slice(0, max);
}
