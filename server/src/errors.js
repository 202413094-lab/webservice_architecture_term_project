// 출처: 과제 2 src/errors.js (AppError, missing, forbidden, invalidState)
// 변경: 계획서 규칙별 409 코드와 400 헬퍼 추가 (가정 A9)
export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badInput = (message = '요청 형식이 올바르지 않습니다.') => new AppError(400, 'BAD_INPUT', message);
export const missing = (what = '대상') => new AppError(404, 'NOT_FOUND', `${josa(what, "을", "를")} 찾을 수 없습니다.`);
export const forbidden = (message = '이 작업을 수행할 권한이 없습니다.') => new AppError(403, 'FORBIDDEN', message);
export const conflict = (code, message) => new AppError(409, code, message);
export const invalidState = (message = '현재 상태에서는 이 작업을 수행할 수 없습니다.') => conflict('INVALID_STATE', message);

// 받침에 맞는 조사를 붙인다: josa('장르', '을', '를') → '장르를'
export function josa(word, withFinal, withoutFinal) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}${withFinal}(${withoutFinal})`;
  return word + (code % 28 ? withFinal : withoutFinal);
}
