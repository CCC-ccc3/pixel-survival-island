/**
 * 后端冒烟测试：注册 → 当前用户 → 存档写入 → 读回 → 未登录拦截。
 * 用法：node scripts/smoke-backend.mjs [baseUrl]
 */
const base = process.argv[2] ?? 'http://localhost:8080';
const stamp = Date.now().toString().slice(-6);
const account = {
  username: `naiva${stamp}`,
  email: `naiva${stamp}@example.com`,
  password: '123456',
};

const log = (title, value) => console.log(`\n== ${title}\n${value}`);

async function call(path, options = {}) {
  const res = await fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const text = await res.text();
  return { status: res.status, body: text };
}

const reg = await call('/api/auth/register', { method: 'POST', body: JSON.stringify(account) });
log(`注册 POST /api/auth/register → ${reg.status}`, reg.body.slice(0, 220));

const token = JSON.parse(reg.body).token;
const auth = { Authorization: `Bearer ${token}` };

const me = await call('/api/auth/me', { headers: auth });
log(`当前用户 GET /api/auth/me → ${me.status}`, me.body.slice(0, 200));

const anon = await call('/api/saves/current');
log(`未带 token GET /api/saves/current → ${anon.status}`, anon.body.slice(0, 160));

const before = await call('/api/saves/current', { headers: auth });
log(`无存档时 GET /api/saves/current → ${before.status}`, before.body.slice(0, 120));

const saved = await call('/api/saves/current', {
  method: 'POST',
  headers: auth,
  body: JSON.stringify({ day: 2, phase: 'day', route: 'signal', stateJson: '{"day":2,"water":2}' }),
});
log(`保存 POST /api/saves/current → ${saved.status}`, saved.body.slice(0, 200));

const again = await call('/api/saves/current', {
  method: 'POST',
  headers: auth,
  body: JSON.stringify({ day: 3, phase: 'night', route: 'signal', stateJson: '{"day":3}' }),
});
log(`覆盖保存 POST /api/saves/current → ${again.status}`, again.body.slice(0, 200));

const after = await call('/api/saves/current', { headers: auth });
log(`读回 GET /api/saves/current → ${after.status}`, after.body.slice(0, 220));

const dup = await call('/api/auth/register', { method: 'POST', body: JSON.stringify(account) });
log(`重复注册 → ${dup.status}`, dup.body.slice(0, 160));

const bad = await call('/api/auth/register', {
  method: 'POST',
  body: JSON.stringify({ username: 'a', email: 'bad', password: '123' }),
});
log(`参数不合法 → ${bad.status}`, bad.body.slice(0, 160));
