// ERD SVG 생성기 (server/src/schema.sql 기준). 사용: node make-erd.mjs <출력 경로>
import { writeFileSync } from 'node:fs';

const W = 420, HEAD = 40, ROW = 24, FOOT = 26;
const tables = {
  users: { x: 40, y: 40, ko: '회원', cols: [
    ['PK', 'id', 'INTEGER'], ['UK', 'email', 'TEXT · 소문자'], ['', 'nickname', 'TEXT · 1~30자'],
    ['', 'password_salt', 'TEXT · 16B hex'], ['', 'password_hash', 'TEXT · scrypt 64B hex'], ['', 'created_at', 'TEXT (UTC)'],
  ], foot: '역할 컬럼 없음 — 권한은 글 소유권으로 판단' },
  recruitments: { x: 560, y: 40, ko: '모집글', cols: [
    ['PK', 'id', 'INTEGER'], ['FK', 'author_id', '→ users.id'], ['', 'title', 'TEXT · 1~100자'],
    ['', 'game_name', 'TEXT · 1~100자'], ['', 'genre', 'TEXT · 1~30자'], ['', 'description', 'TEXT · 1~5000자'],
    ['', 'capacity', 'INTEGER · 1~1000'], ['', 'apply_deadline', 'TEXT (UTC)'], ['', 'status', 'OPEN | CLOSED'],
    ['', 'closed_at', 'TEXT · 종료 시각'], ['', 'created_at', 'TEXT (UTC)'], ['', 'updated_at', 'TEXT (UTC)'],
  ], foot: 'status = CLOSED ⇔ closed_at 있음' },
  applications: { x: 560, y: 470, ko: '참가 신청', cols: [
    ['PK', 'id', 'INTEGER'], ['FK', 'recruitment_id', '→ recruitments.id'], ['FK', 'user_id', '→ users.id'],
    ['', 'status', 'PENDING | APPROVED |\nREJECTED | CANCELLED'], ['', 'reject_reason', 'TEXT · 1~200자'],
    ['', 'created_at', 'TEXT (UTC)'], ['', 'updated_at', 'TEXT (UTC)'],
  ], foot: 'UNIQUE(recruitment_id, user_id) · REJECTED ⇔ 거절 사유 있음' },
  feedbacks: { x: 1080, y: 470, ko: '피드백', cols: [
    ['PK', 'id', 'INTEGER'], ['FK', 'recruitment_id', '→ recruitments.id'], ['FK', 'author_id', '→ users.id'],
    ['', 'content', 'TEXT · 1~5000자'], ['', 'status', 'RECEIVED | REVIEWING |\nAPPLIED | ON_HOLD | DELETED'],
    ['', 'recruiter_memo', 'TEXT · 0~1000자'], ['', 'created_at', 'TEXT (UTC)'], ['', 'updated_at', 'TEXT (UTC)'],
  ], foot: 'FK (recruitment_id, author_id) → applications' },
  status_history: { x: 40, y: 470, ko: '상태 이력', cols: [
    ['PK', 'id', 'INTEGER'], ['FK', 'application_id', '→ applications.id (또는 NULL)'], ['FK', 'feedback_id', '→ feedbacks.id (또는 NULL)'],
    ['FK', 'actor_id', '→ users.id'], ['', 'from_status', 'TEXT · 최초 생성은 NULL'], ['', 'to_status', 'TEXT'],
    ['', 'reason', 'TEXT · 0~200자'], ['', 'created_at', 'TEXT (UTC)'],
  ], foot: 'application_id · feedback_id 중 정확히 하나만 채움' },
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const out = [];
for (const [name, t] of Object.entries(tables)) {
  const rowCount = t.cols.reduce((n, c) => n + c[2].split('\n').length, 0);
  t.h = HEAD + rowCount * ROW + FOOT;
  let offset = 0;
  out.push(`<g>`);
  out.push(`<rect x="${t.x}" y="${t.y}" width="${W}" height="${t.h}" rx="8" fill="#fff" stroke="#2F5597" stroke-width="2"/>`);
  out.push(`<path d="M${t.x},${t.y + HEAD} V${t.y + 8} a8,8 0 0 1 8,-8 H${t.x + W - 8} a8,8 0 0 1 8,8 V${t.y + HEAD} Z" fill="#2F5597"/>`);
  out.push(`<text x="${t.x + 14}" y="${t.y + 26}" class="tname">${name}</text>`);
  out.push(`<text x="${t.x + W - 14}" y="${t.y + 26}" class="tko" text-anchor="end">${t.ko}</text>`);
  t.cols.forEach(([key, col, type], i) => {
    const lines = type.split('\n');
    const rowY = t.y + HEAD + offset; offset += ROW * lines.length;
    if (i % 2 === 1) out.push(`<rect x="${t.x + 2}" y="${rowY}" width="${W - 4}" height="${ROW * lines.length}" fill="#F3F6FB"/>`);
    if (key) out.push(`<text x="${t.x + 14}" y="${rowY + 17}" class="key ${key}">${key}</text>`);
    out.push(`<text x="${t.x + 50}" y="${rowY + 17}" class="col${key === 'PK' ? ' pk' : ''}">${col}</text>`);
    lines.forEach((line, j) => out.push(`<text x="${t.x + 190}" y="${rowY + 17 + j * ROW}" class="type">${esc(line)}</text>`));
  });
  const fy = t.y + HEAD + offset;
  out.push(`<line x1="${t.x}" y1="${fy}" x2="${t.x + W}" y2="${fy}" stroke="#C9D3E6"/>`);
  out.push(`<text x="${t.x + 14}" y="${fy + 18}" class="foot">${esc(t.foot)}</text>`);
  out.push(`</g>`);
}

// 관계선: 점 목록(첫 점 = 1쪽, 끝 점 = N쪽). 끝 기호는 선 방향으로 계산한다.
const unit = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dx / l, dy / l]; };
function rel(points, label, labelAt, anchor = 'middle') {
  out.push(`<polyline points="${points.map((p) => p.join(',')).join(' ')}" fill="none" stroke="#333" stroke-width="1.8"/>`);
  // 1쪽: 선 위에 짧은 막대 두 개 (정확히 하나)
  const [p0, p1] = points; const d0 = unit(p0, p1); const n0 = [-d0[1], d0[0]];
  for (const k of [9, 15]) {
    const c = [p0[0] + d0[0] * k, p0[1] + d0[1] * k];
    out.push(`<line x1="${c[0] + n0[0] * 8}" y1="${c[1] + n0[1] * 8}" x2="${c[0] - n0[0] * 8}" y2="${c[1] - n0[1] * 8}" stroke="#333" stroke-width="1.8"/>`);
  }
  // N쪽: 까마귀발
  const pe = points.at(-1), pp = points.at(-2); const de = unit(pe, pp); const ne = [-de[1], de[0]];
  const q = [pe[0] + de[0] * 16, pe[1] + de[1] * 16];
  for (const s of [-1, 0, 1]) out.push(`<line x1="${q[0]}" y1="${q[1]}" x2="${pe[0] + ne[0] * 9 * s}" y2="${pe[1] + ne[1] * 9 * s}" stroke="#333" stroke-width="1.8"/>`);
  out.push(`<text x="${labelAt[0]}" y="${labelAt[1]}" text-anchor="${anchor}" class="rel">${label}</text>`);
}

const T = tables;
const bottom = (t) => t.y + t.h;
rel([[460, 100], [560, 100]], '작성', [510, 90]);
rel([[460, 190], [510, 190], [510, 560], [560, 560]], '신청', [518, 380], 'start');
rel([[770, bottom(T.recruitments)], [770, 470]], '신청 받음', [782, (bottom(T.recruitments) + 470) / 2 + 5], 'start');
rel([[980, 560], [1080, 560]], '피드백', [1030, 548]);
rel([[560, 650], [460, 650]], '상태 변경', [510, 640]);
rel([[250, bottom(T.users)], [250, 470]], '처리자', [262, (bottom(T.users) + 470) / 2 + 5], 'start');
const yb = Math.max(bottom(T.feedbacks), bottom(T.status_history), bottom(T.applications)) + 40;
rel([[1290, bottom(T.feedbacks)], [1290, yb], [250, yb], [250, bottom(T.status_history)]], '상태 변경', [800, yb - 8]);

const width = 1540, height = yb + 60;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="'Malgun Gothic','맑은 고딕',sans-serif">
<!-- ERD: server/src/schema.sql 기준 (docs/diagrams/make-erd 스크립트로 생성) -->
<style>
  .tname { font-size: 17px; font-weight: bold; fill: #fff; font-family: Consolas, 'Malgun Gothic', monospace; }
  .tko { font-size: 15px; fill: #DCE6F5; }
  .col { font-size: 14px; fill: #222; font-family: Consolas, 'Malgun Gothic', monospace; }
  .col.pk { font-weight: bold; text-decoration: underline; }
  .type { font-size: 12.5px; fill: #666; }
  .key { font-size: 11.5px; font-weight: bold; }
  .key.PK { fill: #B8860B; } .key.FK { fill: #2F5597; } .key.UK { fill: #7A3E9D; }
  .foot { font-size: 12px; fill: #2F5597; font-style: italic; }
  .rel { font-size: 13.5px; font-weight: bold; fill: #333; }
  .note { font-size: 12.5px; fill: #444; }
</style>
<rect width="${width}" height="${height}" fill="#fff"/>
${out.join('\n')}
<text x="40" y="${height - 22}" class="note">PK 기본키 · FK 외래키 · UK 유일 | 선 끝: 막대 두 개 = 1, 까마귀발 = N | 모든 FK는 ON DELETE RESTRICT (신청 기록이 있는 모집글은 삭제 불가)</text>
<text x="${width - 40}" y="${height - 22}" text-anchor="end" class="note">feedbacks의 recruitment_id · author_id는 recruitments · users도 각각 참조 (선 생략)</text>
</svg>
`;
writeFileSync(process.argv[2], svg);
console.log(width, height);
