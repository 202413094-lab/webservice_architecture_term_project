// 피드백 업무 규칙. 새로 설계한 부분 (계획서 7장 그림 2, 8장 Feedbacks, 9장 #3·#4·#9·#10·#14·#18·#22·#25·#27)
// 검사 순서(계획서 8장): 인증(미들웨어) → 대상 존재(404) → 권한(403) → 입력(400) → 상태·조건(409) → 저장
import { badInput, conflict, forbidden, invalidState, missing } from './errors.js';
import { inTransaction, nowIso } from './db.js';
import { readFields, text } from './validate.js';

export const FEEDBACK_STATUS_LABEL = {
  RECEIVED: '접수', REVIEWING: '검토 중', APPLIED: '반영 완료', ON_HOLD: '반영 보류', DELETED: '삭제',
};
// 모집자가 할 수 있는 처리 상태 전이 (그림 2). 그 밖의 전이는 모두 거절한다.
// ‘검토 중’ → ‘접수’ 되돌리기 없음(#10), ‘반영 보류’ → ‘검토 중’ 재검토 허용(#9)
const RECRUITER_TRANSITIONS = {
  RECEIVED: ['REVIEWING'],
  REVIEWING: ['APPLIED', 'ON_HOLD'],
  ON_HOLD: ['REVIEWING'],
  APPLIED: [],
};

const contentRules = { content: text('피드백 내용', 5000) };
const memoRules = { memo: text('메모', 1000, { min: 0 }) };
const statusRules = {
  status: (value) => {
    if (!['REVIEWING', 'APPLIED', 'ON_HOLD'].includes(value)) {
      throw badInput('처리 상태는 REVIEWING, APPLIED, ON_HOLD 중 하나여야 합니다.');
    }
    return value;
  },
};

export function createFeedbackService(db, feedbacks, applications, recruitments, { now = nowIso } = {}) {
  function loadRecruitment(id) {
    const r = recruitments.get(id, now());
    if (!r) throw missing('모집글');
    return r;
  }
  // ‘삭제’ 상태는 DB에만 남기고 누구에게도 없는 것으로 다룬다 (#25)
  function loadFeedback(id) {
    const f = feedbacks.get(id);
    if (!f || f.status === 'DELETED') throw missing('피드백');
    return f;
  }
  function assertAuthor(actor, f, action) {
    if (f.authorId !== actor.id) throw forbidden(`피드백 작성자만 ${action}할 수 있습니다.`);
  }
  function assertRecruiter(actor, f) {
    if (f.recruiterId !== actor.id) throw forbidden('모집글 작성자만 피드백을 처리할 수 있습니다.');
  }
  // 작성자의 수정·삭제: 글 종료 전, ‘접수’에서만 (그림 2, #22)
  function assertEditable(f, action) {
    if (f.recruitmentStatus !== 'OPEN') throw conflict('RECRUITMENT_CLOSED', `종료된 모집글의 피드백은 ${action}할 수 없습니다.`);
    if (f.status !== 'RECEIVED') throw invalidState(`‘${FEEDBACK_STATUS_LABEL[f.status]}’ 상태인 피드백은 ${action}할 수 없습니다. ‘접수’ 상태에서만 가능합니다.`);
  }

  return {
    // 제출: 같은 모집글의 승인 테스터만, 글 종료 전에만. 한 사람이 여러 건 제출 가능 (#3·#18)
    submit(actor, recruitmentId, body) {
      return inTransaction(db, () => {
        const r = loadRecruitment(recruitmentId);
        if (r.authorId === actor.id) throw forbidden('모집자는 자기 글에 피드백을 제출할 수 없습니다.');
        if (applications.find(r.id, actor.id)?.status !== 'APPROVED') {
          throw forbidden('이 모집글에서 승인된 테스터만 피드백을 제출할 수 있습니다.');
        }
        const { content } = readFields(body, contentRules);
        if (r.status !== 'OPEN') throw conflict('RECRUITMENT_CLOSED', '종료된 모집글에는 피드백을 제출할 수 없습니다.');
        return feedbacks.get(feedbacks.insert(r.id, actor.id, content));
      });
    },

    // 목록: 모집자는 전체, 그 밖의 회원은 자기 피드백만 (#14). ‘삭제’는 빠진다 (#25)
    list(actor, recruitmentId) {
      const r = loadRecruitment(recruitmentId);
      return r.authorId === actor.id ? feedbacks.byRecruitment(r.id) : feedbacks.byRecruitmentAndAuthor(r.id, actor.id);
    },

    // 단건 조회: 작성자와 모집자만 (#14)
    get(actor, id) {
      const f = loadFeedback(id);
      if (f.authorId !== actor.id && f.recruiterId !== actor.id) throw forbidden('피드백 작성자와 모집자만 볼 수 있습니다.');
      return f;
    },

    edit(actor, id, body) {
      return inTransaction(db, () => {
        const f = loadFeedback(id);
        assertAuthor(actor, f, '수정');
        const { content } = readFields(body, contentRules);
        assertEditable(f, '수정');
        feedbacks.setContent(id, content);
        return feedbacks.get(id);
      });
    },

    // 삭제: 행은 남기고 상태만 ‘삭제’로 바꾼다 (그림 2)
    remove(actor, id) {
      inTransaction(db, () => {
        const f = loadFeedback(id);
        assertAuthor(actor, f, '삭제');
        assertEditable(f, '삭제');
        feedbacks.changeStatus(id, actor.id, 'RECEIVED', 'DELETED');
      });
    },

    // 처리 상태 변경: 모집자만. 글 종료 후에도 가능 (#22)
    changeStatus(actor, id, body) {
      return inTransaction(db, () => {
        const f = loadFeedback(id);
        assertRecruiter(actor, f);
        const { status } = readFields(body, statusRules);
        if (!RECRUITER_TRANSITIONS[f.status].includes(status)) {
          throw invalidState(`‘${FEEDBACK_STATUS_LABEL[f.status]}’에서 ‘${FEEDBACK_STATUS_LABEL[status]}’ 상태로 바꿀 수 없습니다.`);
        }
        feedbacks.changeStatus(id, actor.id, f.status, status);
        return feedbacks.get(id);
      });
    },

    // 메모: 모집자가 ‘검토 중’에서만 작성·수정. 결정 후에는 고정, 재검토로 돌아오면 다시 수정 가능 (#27)
    // 빈 문자열을 보내면 메모를 지운다
    setMemo(actor, id, body) {
      return inTransaction(db, () => {
        const f = loadFeedback(id);
        assertRecruiter(actor, f);
        const { memo } = readFields(body, memoRules);
        if (f.status !== 'REVIEWING') throw invalidState('메모는 ‘검토 중’ 상태에서만 작성·수정할 수 있습니다.');
        feedbacks.setMemo(id, memo || null);
        return feedbacks.get(id);
      });
    },

    // 내 활동: 내가 쓴 피드백 전체 (‘삭제’ 제외)
    listMine: (actor) => feedbacks.byAuthor(actor.id),

    history(actor, id) {
      const f = loadFeedback(id);
      if (f.authorId !== actor.id && f.recruiterId !== actor.id) throw forbidden('피드백 작성자와 모집자만 이력을 볼 수 있습니다.');
      return feedbacks.history(id);
    },
  };
}
