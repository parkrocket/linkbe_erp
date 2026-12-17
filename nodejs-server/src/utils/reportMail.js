// 개선안 리포트 발송 메일(피그마 Mail 20 · 613:95373) — 메일 프로그램은 CSS 파일을 못 읽어 표·인라인 스타일로
// 값은 모두 escapeHtml(고객 이름·사이트 주소가 들어감). 링크는 서버가 만든 주소만
const esc = v =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const FONT = "-apple-system,BlinkMacSystemFont,'Pretendard','Apple SD Gothic Neo','Malgun Gothic',sans-serif";

// r = { name, host, total, potential, count, viewUrl, consultUrl, company: { name, ceo, bizNo, address, tel, email },
//       contact: { label, lines }(사이트 설정 — 대표 또는 담당자 연락처), senderName(서명·보내는 이름) }
exports.reportMail = r => {
    const c = r.company;
    const subject = `[링크비] ${r.host} 개선안 리포트가 도착했어요`;
    const stat = (label, value, color = '#0A0A0B') =>
        `<td width="33%" style="padding:0 4px"><div style="background:#F4F4F5;border-radius:12px;padding:16px">` +
        `<div style="font-size:12px;color:#71717A">${esc(label)}</div>` +
        `<div style="margin-top:6px;font-size:22px;font-weight:700;color:${color}">${esc(value)}</div></div></td>`;
    const html = `<!doctype html><html lang="ko"><body style="margin:0;padding:24px 12px;background:#EBEBE7;font-family:${FONT};color:#0A0A0B">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0A0A0B;padding:28px 40px;font-size:22px;font-weight:700;color:#fff">Linkbe<span style="display:inline-block;width:7px;height:7px;margin-left:8px;border-radius:50%;background:#4D5BFF;vertical-align:middle"></span></td></tr>
<tr><td style="padding:40px 40px 32px">
<h1 style="margin:0;font-size:20px;line-height:1.4">${esc(r.name)}님, 개선안 리포트를 보내 드려요.</h1>
<p style="margin:16px 0 0;font-size:15px;line-height:1.7;color:#3F3F46">${esc(r.host)} 정밀 진단을 마쳤어요. 항목별 수정안 ${esc(r.count)}개와 바로 붙여 넣는 코드, 개선 문안을 리포트에 담았어요.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr>
${stat('지금 점수', r.total ?? '-')}${stat('모두 적용하면', r.potential ?? '-', '#4D5BFF')}${stat('고칠 항목', `${r.count}개`)}
</tr></table>
<a href="${esc(r.viewUrl)}" style="display:inline-block;margin-top:20px;background:#4D5BFF;color:#fff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 24px;border-radius:12px">리포트 보기 (PDF 포함)</a>
<div style="margin-top:20px;background:#FEF7DC;border-radius:12px;padding:18px 20px">
<div style="font-size:15px;font-weight:700">리포트를 보고 고치는 것까지 맡기고 싶다면</div>
<div style="margin-top:6px;font-size:13px;line-height:1.6;color:#3F3F46">리포트를 함께 보며 무엇부터 고칠지 정리해 드려요. 아래 버튼에서 편한 시간을 골라 주세요.</div>
<a href="${esc(r.consultUrl)}" style="display:inline-block;margin-top:10px;font-size:14px;font-weight:700;color:#9A6200;text-decoration:none">프로젝트 상담 신청 &rarr;</a>
</div>
<p style="margin:20px 0 0;font-size:13px;color:#71717A">리포트는 링크에서 언제든 다시 보고 PDF로 저장할 수 있어요.</p>
<div style="margin-top:20px;padding-top:20px;border-top:1px solid #E4E4E7">
<div style="font-size:14px;font-weight:700">${esc(r.senderName)}</div>
<div style="margin-top:4px;font-size:12px;color:#71717A">${r.contact.lines.map(esc).join(' · ')} · 이 메일에 답장하면 ${esc(c.name)}로 바로 가요.</div>
</div>
</td></tr>
<tr><td style="background:#F4F4F2;padding:24px 40px;font-size:12px;line-height:1.7;color:#71717A">문의는 ${esc(c.tel)} 또는 ${esc(c.email)}로 연락해 주세요.<br><span style="font-size:11px;color:#A1A1AA">${esc(c.name)} · 대표 ${esc(c.ceo)} · 사업자등록번호 ${esc(c.bizNo)} · ${esc(c.address)}</span></td></tr>
</table></td></tr></table></body></html>`;
    const text = [
        `${r.name}님, 개선안 리포트를 보내 드려요.`,
        '',
        `${r.host} 정밀 진단을 마쳤어요. 항목별 수정안 ${r.count}개와 바로 붙여 넣는 코드, 개선 문안을 리포트에 담았어요.`,
        `지금 점수 ${r.total ?? '-'} · 모두 적용하면 ${r.potential ?? '-'} · 고칠 항목 ${r.count}개`,
        '',
        `▶ 리포트 보기(PDF 저장 가능): ${r.viewUrl}`,
        `▶ 고치는 것까지 맡기고 싶다면 프로젝트 상담 신청: ${r.consultUrl}`,
        '',
        r.senderName,
        `${r.contact.lines.join(' · ')} · 이 메일에 답장하면 ${c.name}로 바로 가요.`,
    ].join('\n');
    return { subject, html, text };
};
