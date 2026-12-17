const nodemailer = require('nodemailer');

// 메일 발송 — SMTP_HOST가 없고 운영이 아니면 본문을 콘솔에만 출력(로컬 개발용)
// bcc(선택): 보낸 사람 사본 등 — 받는 사람에게 안 보임
// fromName(선택): 보내는 이름(기본 링크비) · replyTo(선택): 답장 받을 주소
// html(선택): 꾸민 본문 — 함께 보내는 text는 HTML을 못 여는 메일 프로그램용
exports.sendMail = async ({ to, bcc, subject, text, html, fromName, replyTo }) => {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
    if (!SMTP_HOST) {
        if (process.env.NODE_ENV === 'production') throw new Error('SMTP not configured');
        console.log(`[mail:dev] to=${to}\n${subject}\n${text}`);
        return;
    }
    const port = Number(SMTP_PORT);
    const transport = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    // 보내는 이름은 메일 머리에 들어가므로 따옴표·역슬래시·줄바꿈을 뺌(머리 주입 방지)
    const name = String(fromName || '링크비').replace(/["\\\r\n]/g, '');
    await transport.sendMail({ from: `"${name}" <${SMTP_USER}>`, to, ...(bcc && { bcc }), ...(replyTo && { replyTo }), subject, text, ...(html && { html }) });
};
