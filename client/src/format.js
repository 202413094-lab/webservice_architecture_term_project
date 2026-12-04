// 서버는 UTC ISO로 저장하고, 화면은 브라우저 시간대(한국 시간)로 보여 준다 (가정 A12)
const pad = (n) => String(n).padStart(2, '0');

export function formatDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

// <input type="datetime-local">용 'YYYY-MM-DDTHH:mm' (로컬 시간)
export function toLocalInput(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 로컬 시간 입력을 시간대가 붙은 ISO로 바꿔 서버에 보낸다
export function fromLocalInput(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

export const APPLICATION_STATUS = {
  PENDING: { text: '승인 대기', tone: 'open' },
  APPROVED: { text: '승인', tone: 'ok' },
  REJECTED: { text: '거절', tone: 'warn' },
  CANCELLED: { text: '취소', tone: 'closed' },
};

export const FEEDBACK_STATUS = {
  RECEIVED: { text: '접수', tone: 'open' },
  REVIEWING: { text: '검토 중', tone: 'review' },
  APPLIED: { text: '반영 완료', tone: 'ok' },
  ON_HOLD: { text: '반영 보류', tone: 'warn' },
};

export function statusBadges(r) {
  if (r.status === 'CLOSED') return [{ text: '종료', tone: 'closed' }];
  const badges = [{ text: '진행 중', tone: 'open' }];
  if (r.isDeadlinePassed) badges.push({ text: '신청 마감', tone: 'warn' });
  else if (r.isFull) badges.push({ text: '정원 마감', tone: 'warn' });
  else badges.push({ text: '신청 가능', tone: 'ok' });
  return badges;
}
