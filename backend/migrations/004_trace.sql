-- Kim, qayerdan, qaysi qurilmadan: suiiste'mol tekshirilganda javob bo'lsin. 1 yil saqlanadi
CREATE TABLE access (
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('panel','api')),
  ip text NOT NULL, device text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '', agent text NOT NULL DEFAULT '', tz text NOT NULL DEFAULT '',
  hits bigint NOT NULL DEFAULT 0,
  first_at timestamptz NOT NULL DEFAULT now(), last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, ip, device)
);
CREATE INDEX access_device ON access (device) WHERE device <> '';
CREATE INDEX access_ip ON access (ip);
CREATE INDEX access_old ON access (last_at);
-- Xavfli qurilmalar: shu qurilmadan kirib ham, hisob ochib ham bo'lmaydi
CREATE TABLE device_blocks (
  device text PRIMARY KEY, reason text NOT NULL, user_id bigint REFERENCES users ON DELETE SET NULL,
  auto boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sessions ADD COLUMN device text NOT NULL DEFAULT '';
ALTER TABLE messages ADD COLUMN ip text NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN about text NOT NULL DEFAULT '', ADD COLUMN link text NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN terms_at timestamptz;
