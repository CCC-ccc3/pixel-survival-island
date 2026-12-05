# 像素生存岛 · 接口契约（api.md）

> 前后端唯一契约。任何字段变动必须先改本文件。后端实现于 `pixel-survival-backend`，前端通过 Next.js Route Handler（`/api/*`）转发，浏览器不直接访问 Spring Boot，避免跨域。
> v4 说明：新增的**难度 `difficulty`**、**隐藏结局标记 `stayForever`** 作为可选字段随 `stateJson` 原样存取，后端不解析、不改表结构；**结局收录**完全存于浏览器 `localStorage`，不经过本契约的任何接口。

## 0. 通用约定

| 项 | 约定 |
| --- | --- |
| Base URL（前端同源） | `http://localhost:3000/api` |
| Base URL（后端直连） | `http://localhost:8080/api`，Swagger：`/swagger-ui/index.html` |
| 编码 | `Content-Type: application/json; charset=utf-8` |
| 认证 | `Authorization: Bearer <jwt>` |
| 时间格式 | ISO-8601 UTC，如 `2026-12-04T09:30:00Z` |
| 命名 | JSON 字段统一小驼峰 |

### 0.1 统一错误体

```json
{
  "timestamp": "2026-12-04T09:30:00Z",
  "status": 400,
  "error": "Bad Request",
  "message": "用户名已存在",
  "path": "/api/auth/register"
}
```

| 状态码 | 场景 |
| --- | --- |
| 400 | 参数校验失败（空字段、密码 <6 位、邮箱格式错） |
| 401 | 未携带 token / token 过期 / 密码错误 |
| 403 | token 有效但无权访问该资源（存档非本人） |
| 404 | 资源不存在（用户不存在等） |
| 204 | 请求成功但无内容（读取存档时该用户还没有存档） |
| 409 | 用户名或邮箱已被占用 |

### 0.2 JWT 载荷

```json
{ "sub": "12", "username": "naiva", "iat": 1765000000, "exp": 1765086400 }
```

`sub` 即 `user_id`。有效期 24 小时，HS256 签名，密钥来自 `.env` 的 `JWT_SECRET`。

---

## 1. 认证接口

### 1.1 注册

`POST /api/auth/register`

请求：

```json
{ "username": "naiva", "email": "naiva@example.com", "password": "123456" }
```

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| username | string | 是 | 3–20 字符，字母数字下划线，唯一 |
| email | string | 是 | 邮箱格式，唯一 |
| password | string | 是 | 6–32 字符，服务端 BCrypt 摘要后落库 |

响应 `201 Created`：

```json
{
  "token": "eyJhbGciOiJIUzI1NiJ9...",
  "user": { "id": 12, "username": "naiva", "email": "naiva@example.com", "createdAt": "2026-12-04T09:30:00Z" }
}
```

> 注册成功直接签发 token，前端可免二次登录。响应**永不返回** `passwordHash`。

错误：`409` 用户名/邮箱占用；`400` 校验失败。

### 1.2 登录

`POST /api/auth/login`

```json
{ "username": "naiva", "password": "123456" }
```

`username` 支持用户名或邮箱。

响应 `200`：同 1.1 响应体。

错误：`401` 用户名或密码错误（不区分哪个错，防用户枚举）。

### 1.3 当前用户

`GET /api/auth/me`　需认证

响应 `200`：

```json
{ "id": 12, "username": "naiva", "email": "naiva@example.com", "createdAt": "2026-12-04T09:30:00Z" }
```

错误：`401` token 缺失/失效。

### 1.4 退出

`POST /api/auth/logout`　需认证

响应 `204 No Content`。

> JWT 无状态，服务端仅校验 token 有效；前端负责清除本地 token。若需强制失效，扩展为 token 黑名单（Redis 或 `revoked_tokens` 表）。

---

## 2. 存档接口

### 2.1 数据结构

```json
{
  "id": 8,
  "day": 3,
  "phase": "day",
  "route": "signal",
  "stateJson": "{\"day\":3,\"phase\":\"day\",\"food\":4,...}",
  "updatedAt": "2026-12-04T09:35:00Z"
}
```

| 字段 | 说明 |
| --- | --- |
| id | 存档主键 |
| day | 1–13，冗余字段，供菜单直接展示，不必解析 stateJson（12 天流程，第 12 夜结算后 `day` 进位到 13 再判定） |
| phase | `day` / `night` / `ending` |
| route | `signal` / `raft` / `null` |
| stateJson | 完整 `GameState` 序列化字符串（结构见 2.4），原样存取，后端不解析业务 |
| updatedAt | 最后保存时间 |

### 2.2 读取当前存档

`GET /api/saves/current`　需认证

响应 `200`：见 2.1 结构。
错误：`404` 该用户暂无存档（前端据此置灰"继续游戏"）。

### 2.3 保存（新建或覆盖）

`POST /api/saves/current`　需认证

请求：

```json
{
  "day": 3,
  "phase": "day",
  "route": "signal",
  "stateJson": "{\"day\":3,...}"
}
```

| 字段 | 类型 | 必填 | 约束 |
| --- | --- | --- | --- |
| day | int | 是 | 1–13（v3.0 为 12 天；第 12 夜结算后 `day` 为 13 再判定，故上限 13） |
| phase | string | 是 | `day`/`night`/`ending` |
| route | string\|null | 否 | `signal`/`raft`/null |
| stateJson | string | 是 | ≤ 64KB，必须能通过前端 `GameState` 类型校验 |

行为：按 `user_id` 查现有记录 → 有则更新，无则插入（`UNIQUE(user_id)` + 事务），`user_id` 一律取自 JWT，忽略请求体中的任何用户标识。

响应 `200`：见 2.1 结构（含 `updatedAt`）。

错误：`400` 字段非法 / `401` 未认证。

### 2.4 stateJson 结构（GameState）

```json
{
  "version": 3,
  "difficulty": "normal",
  "day": 3,
  "phase": "day",
  "route": "signal",
  "captain": "naiwa",
  "crew": [
    { "id": "naiwa", "morale": 77, "hp": 10, "alive": true, "fatigue": 1, "saved": false, "fled": false, "statuses": {} },
    { "id": "naifen", "morale": 58, "hp": 8, "alive": true, "fatigue": 2, "saved": false, "fled": false, "statuses": { "injury": true } },
    { "id": "nacha", "morale": 61, "hp": 10, "alive": true, "fatigue": 0, "saved": false, "fled": false, "statuses": {} }
  ],
  "food": 12,
  "water": 11,
  "stamina": 11,
  "bandage": 2,
  "inventory": { "wood": 2, "vine": 0, "mirror": 1 },
  "shelter": true,
  "stayForever": false,
  "signalProgress": 1,
  "raftProgress": 0,
  "signalStable": false,
  "raftReinforced": false,
  "signalDamaged": false,
  "raftDamaged": false,
  "nightWatch": null,
  "lastAssigned": ["naifen"],
  "seed": 1738283921,
  "rngCalls": 37,
  "log": [
    { "id": "1-day-1", "day": 1, "phase": "day", "kind": "action", "title": "林子比看上去慷慨", "text": "奶粉钻进树林里翻找……", "deltas": [{ "label": "食物", "value": 3 }] }
  ],
  "endingId": null
}
```

> `log` 仅保留最近 80 条（`SCORE.maxLog`），防止 stateJson 超出 64KB。
> 士气与生命不再存在根级：`morale` / `hp` / `injury` / `flags` 一律下沉到 `crew[i]`，根级只保留团队资源与主线字段。
> v4 两个**可选**字段：`difficulty` 取 `easy` / `normal` / `hard`，老存档缺省时前端 `difficultyOf()` 兜底为 `normal`；`stayForever` 是隐藏结局标记，缺省视为 `false`。两者都在 `stateJson` 内部，后端只做字符串透传，不改表、不加列。

### 2.5 删除存档（扩展）

`DELETE /api/saves/current`　需认证 → `204`。当前 UI 未使用，接口预留。

### 2.6 v4 本地数据（不经后端）

| 数据 | 存储位置 | 键 | 说明 |
| --- | --- | --- | --- |
| 结局收录 | 浏览器 `localStorage` | `psi.endingCollection.v1` | `[{ id, at }]`，只增不减；`/ending` 页在 `describeEnding()` 之后调用 `unlockEnding(view.id)` 写入。与账号、存档、后端完全无关，换账号 / 清存档 / 重开浏览器都保留 |
| 音频偏好 | 浏览器 `localStorage` | `psi-audio-v1` | `muted` / `volume`（v3.2 已有） |

因此「结局收录」不产生任何 HTTP 请求，也没有对应的接口或数据库字段；跨设备同步属扩展项。

---

## 3. 前端转发层

`game-frontend/src/app/api/[...path]/route.ts` 把 `/api/*` 原样转发到 `${BACKEND_URL}/api/*`：

- 透传 `Authorization`、`Content-Type`；
- 透传上游状态码与响应体；
- 上游不可达时返回 `503` + `{"error":"BACKEND_UNREACHABLE"}`，前端 `api.ts` 捕获后切换到**本地演示模式**（localStorage 存用户与存档），并在界面右上角显示"本地演示模式"角标；
- 后端恢复后下一次请求自动回到真实接口，无需重启前端。

环境变量：

| 文件 | 变量 | 示例 |
| --- | --- | --- |
| `game-frontend/.env.local` | `BACKEND_URL` | `http://localhost:8080` |
| `pixel-survival-backend/.env` | `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` `DB_PASSWORD` `JWT_SECRET` `SERVER_PORT` `CORS_ORIGINS` | 见 `.env.example` |

---

## 4. 数据库

MySQL 8，库名 `pixel_survival`，建库建表脚本 `pixel-survival-backend/db/schema-mysql.sql`（`mysql -uroot -p < db/schema-mysql.sql` 一次执行完）。

```sql
CREATE TABLE users (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE saves (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL UNIQUE,
  state_json TEXT NOT NULL,
  cur_day INT NOT NULL,
  phase VARCHAR(10) NOT NULL,
  route VARCHAR(10) NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  CONSTRAINT fk_saves_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

`UNIQUE(user_id)` 保证"每个用户一条当前存档，重复保存覆盖"。

天数列表名是 `cur_day`：`day` 是 MySQL / H2 的保留字，直接当列名会报语法错；对外的 JSON 字段仍叫 `day`。

Hibernate 侧配 `ddl-auto=validate`，只校验实体与表结构是否一致，不自动改表——表结构以脚本为准。需要免安装环境时可用 `--spring.profiles.active=h2` 切到内嵌 H2 文件库（`ddl-auto=update`，自动建表）。
