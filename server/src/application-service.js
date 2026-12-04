// 출처: 과제 2 src/application-service.js (apply·cancel·approve 흐름, 상태 변경 + 이력을 한 트랜잭션으로, 정원 검사)
// 변경: 역할(STUDENT/MANAGER) 대신 모집글 소유권으로 권한 판단, 거절(사유 필수)·재신청 추가,
//       신청 마감 검사 추가, 승인 취소·자동 승급 제외(계획서 5장 권장안), BEGIN IMMEDIATE 헬퍼 사용
// 검사 순서(계획서 8장): 인증(미들웨어) → 대상 존재(404) → 권한(403) → 입력(400) → 상태·조건(409) → 저장
import { conflict, forbidden, invalidState, missing } from './errors.js';
import { inTransaction, nowIso } from './db.js';
import { readFields, text } from './validate.js';

const STATUS_LABEL = { PENDING: '승인 대기', APPROVED: '승인', REJECTED: '거절', CANCELLED: '취소' };
const rejectRules = { reason: text('거절 사유', 200) };

export function createApplicationService(db, apps, recruitments, { now = nowIso } = {}) {
  function loadRecruitment(id, at) {
    const r = recruitments.get(id, at);
    if (!r) throw missing('모집글');
    return r;
  }
  function loadApplication(id) {
    const a = apps.get(id);
    if (!a) throw missing('신청');
    return a;
  }
  // 신규 신청과 재신청이 같은 조건을 검사한다 (9장 #31)
  function assertAccepting(r) {
    if (r.status !== 'OPEN') throw conflict('RECRUITMENT_CLOSED', '종료된 모집글에는 신청할 수 없습니다.');
    if (r.isDeadlinePassed) throw conflict('DEADLINE_PASSED', '신청 마감 시각이 지났습니다.');
    if (r.isFull) throw conflict('CAPACITY_FULL', '정원이 모두 찼습니다.');
  }
  function assertPending(a, action) {
    if (a.status !== 'PENDING') throw invalidState(`‘${STATUS_LABEL[a.status]}’ 상태인 신청은 ${action}할 수 없습니다.`);
  }
  function assertRecruiter(actor, a) {
    if (a.recruiterId !== actor.id) throw forbidden('모집글 작성자만 신청을 처리할 수 있습니다.');
  }

  return {
    // 신청 또는 취소 후 재신청. 회원·모집글 쌍당 1행이라 재신청은 같은 행을 승인 대기로 되돌린다 (9장 #2)
    apply(actor, recruitmentId) {
      return inTransaction(db, () => {
        const at = now();
        const r = loadRecruitment(recruitmentId, at);
        if (r.authorId === actor.id) throw forbidden('자기 모집글에는 신청할 수 없습니다.');
        const existing = apps.find(r.id, actor.id);
        if (existing?.status === 'PENDING') throw conflict('ALREADY_APPLIED', '이미 신청해 승인을 기다리고 있습니다.');
        if (existing?.status === 'APPROVED') throw conflict('ALREADY_APPLIED', '이미 승인된 신청이 있습니다.');
        if (existing?.status === 'REJECTED') throw invalidState('거절된 신청은 다시 신청할 수 없습니다.');
        assertAccepting(r);
        if (existing) {
          apps.changeStatus(existing.id, actor.id, 'CANCELLED', 'PENDING');
          return { application: apps.get(existing.id), reapplied: true };
        }
        const id = apps.insert(r.id, actor.id);
        apps.addHistory(id, actor.id, null, 'PENDING');
        return { application: apps.get(id), reapplied: false };
      });
    },

    // 신청자 본인만, 승인 대기일 때만. 승인된 테스터는 이탈할 수 없다 (9장 #11)
    cancel(actor, id) {
      return inTransaction(db, () => {
        const a = loadApplication(id);
        if (a.userId !== actor.id) throw forbidden('본인 신청만 취소할 수 있습니다.');
        assertPending(a, '취소');
        apps.changeStatus(id, actor.id, 'PENDING', 'CANCELLED');
        return apps.get(id);
      });
    },

    // 승인: 정원 검사와 상태 변경을 한 트랜잭션으로 묶어 정원 초과를 막는다 (5장, 9장 #20)
    approve(actor, id) {
      return inTransaction(db, () => {
        const at = now();
        const a = loadApplication(id);
        assertRecruiter(actor, a);
        assertPending(a, '승인');
        const r = loadRecruitment(a.recruitmentId, at);
        if (r.status !== 'OPEN') throw conflict('RECRUITMENT_CLOSED', '종료된 모집글의 신청은 승인할 수 없습니다.');
        if (r.isDeadlinePassed) throw conflict('DEADLINE_PASSED', '신청 마감 시각이 지나 승인할 수 없습니다.');
        if (r.isFull) throw conflict('CAPACITY_FULL', `정원 ${r.capacity}명이 모두 찼습니다.`);
        apps.changeStatus(id, actor.id, 'PENDING', 'APPROVED');
        return apps.get(id);
      });
    },

    // 거절: 사유 필수, 신청자에게 표시 (9장 #30)
    reject(actor, id, body) {
      return inTransaction(db, () => {
        const a = loadApplication(id);
        assertRecruiter(actor, a);
        const { reason } = readFields(body, rejectRules);
        assertPending(a, '거절');
        apps.changeStatus(id, actor.id, 'PENDING', 'REJECTED', reason);
        return apps.get(id);
      });
    },

    // 모집글의 신청 목록: 모집자만
    listForRecruitment(actor, recruitmentId) {
      const r = loadRecruitment(recruitmentId, now());
      if (r.authorId !== actor.id) throw forbidden('모집글 작성자만 신청 목록을 볼 수 있습니다.');
      return apps.byRecruitment(r.id);
    },

    // 이 모집글에 대한 내 신청 (없으면 null)
    mine(actor, recruitmentId) {
      const r = loadRecruitment(recruitmentId, now());
      return { application: apps.find(r.id, actor.id) ?? null };
    },

    listMine: (actor) => apps.byUser(actor.id),

    // 상태 이력: 신청자 본인과 모집자만
    history(actor, id) {
      const a = loadApplication(id);
      if (a.userId !== actor.id && a.recruiterId !== actor.id) throw forbidden('신청자와 모집자만 이력을 볼 수 있습니다.');
      return apps.history(id);
    },
  };
}
