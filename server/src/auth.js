// 출처: 과제 2 src/auth.js (createAuth, DB 사용자 조회 미들웨어), 과제 1 backend-express/src/auth.js (Bearer 형식·만료·클레임 검사)
// 변경: role 제거(계획서 4장), 회원가입 추가, 이메일 로그인(A4), 만료 2시간(A5)
import jwt from 'jsonwebtoken';
import { AppError, conflict } from './errors.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { readFields, text, email } from './validate.js';

const ISSUER = 'game-test-feedback';
const AUDIENCE = 'game-test-feedback-api';
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;

const publicUser = (u) => ({ id: u.id, email: u.email, nickname: u.nickname });
const unauthorized = (code, message) => new AppError(401, code, message);

export function createAuth(db, secret) {
  const byEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const byId = db.prepare('SELECT * FROM users WHERE id = ?');
  const insert = db.prepare('INSERT INTO users (email, nickname, password_salt, password_hash) VALUES (?, ?, ?, ?)');

  function issue(user) {
    const accessToken = jwt.sign({}, secret, {
      algorithm: 'HS256', subject: String(user.id), issuer: ISSUER, audience: AUDIENCE, expiresIn: TOKEN_TTL_SECONDS,
    });
    return { accessToken, expiresIn: TOKEN_TTL_SECONDS, user: publicUser(user) };
  }

  return {
    signup(body) {
      const input = readFields(body, {
        email: email(),
        nickname: text('닉네임', 30),
        password: text('비밀번호', 72, { min: 8, trim: false }),
      });
      if (byEmail.get(input.email)) throw conflict('EMAIL_TAKEN', '이미 가입한 이메일입니다.');
      const { salt, hash } = hashPassword(input.password);
      try {
        const r = insert.run(input.email, input.nickname, salt, hash);
        return issue(byId.get(Number(r.lastInsertRowid)));
      } catch (error) {
        // 검사와 저장 사이에 같은 이메일이 먼저 저장된 경우 UNIQUE 제약이 막는다
        if (String(error.message).includes('UNIQUE')) throw conflict('EMAIL_TAKEN', '이미 가입한 이메일입니다.');
        throw error;
      }
    },

    login(body) {
      const input = readFields(body, {
        email: email(),
        password: text('비밀번호', 72, { trim: false }),
      });
      const user = byEmail.get(input.email);
      if (!verifyPassword(input.password, user?.password_salt, user?.password_hash)) {
        throw unauthorized('INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다.');
      }
      return issue(user);
    },

    // 보호 API 앞에 붙인다. 사용자 정보는 토큰이 아니라 DB에서 다시 읽는다.
    middleware(req, _res, next) {
      const header = req.get('Authorization') || '';
      const [scheme, token, extra] = header.split(' ');
      if (scheme !== 'Bearer' || !token || extra !== undefined) {
        return next(unauthorized('TOKEN_REQUIRED', '로그인이 필요합니다.'));
      }
      try {
        const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
        if (typeof payload !== 'object' || !/^[1-9]\d*$/.test(payload.sub ?? '') || typeof payload.exp !== 'number') throw new Error('claims');
        const user = byId.get(Number(payload.sub));
        if (!user) throw new Error('no user');
        req.user = publicUser(user);
        next();
      } catch (error) {
        next(error.name === 'TokenExpiredError'
          ? unauthorized('TOKEN_EXPIRED', '로그인이 만료되었습니다. 다시 로그인하세요.')
          : unauthorized('INVALID_TOKEN', '로그인 정보가 올바르지 않습니다. 다시 로그인하세요.'));
      }
    },
  };
}
