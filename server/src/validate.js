// 출처: 과제 1 backend-express/src/app.js의 fields(), 과제 2 src/app.js의 positiveId()
// 변경: 숫자·일시 필드 지원, 필드별 실패 사유를 메시지로 돌려줌
import { badInput, josa } from './errors.js';

export function positiveId(value) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
    throw badInput('ID는 양의 정수여야 합니다.');
  }
  return Number(value);
}

function plainObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badInput('JSON 객체를 보내세요.');
  return body;
}

// 허용한 필드만 받고, 각 필드를 규칙대로 검사한다. 신원·상태 같은 필드는 받지 않는다.
export function readFields(body, rules) {
  const input = plainObject(body);
  const unknown = Object.keys(input).filter((key) => !(key in rules));
  if (unknown.length) throw badInput(`허용하지 않는 필드입니다: ${unknown.join(', ')}`);
  const result = {};
  for (const [key, rule] of Object.entries(rules)) result[key] = rule(input[key], key);
  return result;
}

export const text = (label, max, { min = 1, trim = true } = {}) => (value) => {
  if (typeof value !== 'string') throw badInput(`${josa(label, "을", "를")} 입력하세요.`);
  const v = trim ? value.trim() : value;
  const length = [...v].length;
  if (length < min) throw badInput(min > 1 ? `${josa(label, "은", "는")} ${min}자 이상이어야 합니다.` : `${josa(label, "을", "를")} 입력하세요.`);
  if (length > max) throw badInput(`${josa(label, "은", "는")} ${max}자 이하여야 합니다.`);
  return v;
};

export const email = () => (value) => {
  const v = text('이메일', 254)(value).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw badInput('이메일 형식을 확인하세요.');
  return v;
};

export const integer = (label, min, max) => (value) => {
  if (typeof value !== 'number' || !Number.isInteger(value)) throw badInput(`${josa(label, "은", "는")} 정수여야 합니다.`);
  if (value < min || value > max) throw badInput(`${josa(label, "은", "는")} ${min}~${max} 사이여야 합니다.`);
  return value;
};

// 시간대가 붙은 ISO 8601 일시만 받아 UTC 'YYYY-MM-DDTHH:MM:SS.sssZ'로 바꾼다 (가정 A12)
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
export const dateTime = (label) => (value) => {
  if (typeof value !== 'string' || !ISO_WITH_ZONE.test(value)) throw badInput(`${josa(label, "을", "를")} 날짜와 시각으로 입력하세요.`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badInput(`${josa(label, "이", "가")} 올바른 날짜가 아닙니다.`);
  return date.toISOString();
};
