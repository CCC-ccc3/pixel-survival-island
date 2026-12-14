-- 像素生存岛 · MySQL 8 建库建表脚本
-- 执行：mysql -uroot -p < db/schema-mysql.sql
-- 后端默认就连这个库（application-mysql.yml）；Hibernate 使用 ddl-auto=validate，只校验不建表，
-- 所以表结构以本文件为准，改动实体后记得同步这里。
--
-- 说明：day 是 MySQL / H2 的保留字，这里用 cur_day 存天数，API 字段仍叫 day。

CREATE DATABASE IF NOT EXISTS pixel_survival
  DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

USE pixel_survival;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(32) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- (user_id, slot_no) 唯一：每个账号三个槽位，同槽重复保存直接覆盖
CREATE TABLE IF NOT EXISTS saves (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  slot_no INT NOT NULL DEFAULT 1,
  state_json TEXT NOT NULL,
  cur_day INT NOT NULL,
  phase VARCHAR(10) NOT NULL,
  route VARCHAR(10) NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  UNIQUE KEY uk_saves_user_slot (user_id, slot_no),
  CONSTRAINT fk_saves_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- 结局收录：每个账号每个结局一条，(user_id, ending_id) 唯一。
-- ending_id 由前端剧本定义（如 rescue / island_forever），后端只校验格式，不维护枚举。
CREATE TABLE IF NOT EXISTS ending_unlocks (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  ending_id VARCHAR(32) NOT NULL,
  unlocked_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uk_ending_unlocks_user_ending (user_id, ending_id),
  CONSTRAINT fk_ending_unlocks_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- 对局历史：结局时间线。每打完一局记一条，允许重复结局 id。
CREATE TABLE IF NOT EXISTS run_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  slot_no INT NOT NULL DEFAULT 1,
  ending_id VARCHAR(32) NOT NULL,
  cur_day INT NOT NULL,
  alive_count INT NOT NULL,
  difficulty VARCHAR(10) NOT NULL,
  route VARCHAR(10) NULL,
  finished_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY idx_run_history_user_time (user_id, finished_at),
  CONSTRAINT fk_run_history_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- ---------------------------------------------------------------- 从 v4.4 升级
-- 已经建过旧版单槽存档表的库，按这个顺序执行（新库直接跑上面的建表语句即可）：
--   -- user_id 上的唯一索引被外键占用，必须先摘外键再删索引，最后一起加回来
--   ALTER TABLE saves DROP FOREIGN KEY fk_saves_user;
--   ALTER TABLE saves DROP INDEX user_id;
--   ALTER TABLE saves ADD COLUMN slot_no INT NOT NULL DEFAULT 1 AFTER user_id,
--                     ADD UNIQUE KEY uk_saves_user_slot (user_id, slot_no),
--                     ADD CONSTRAINT fk_saves_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE;
--   -- 再执行上面 run_history 的 CREATE TABLE
