-- Murojaat va tasdiqlash so'roviga biriktirilgan fayllar. Diskka emas, bazaga: hech qachon ishga tushmaydi
CREATE TABLE files (
  id text PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image','pdf','text')),
  name text NOT NULL, size int NOT NULL, data bytea NOT NULL,
  ticket_id bigint REFERENCES tickets ON DELETE CASCADE,
  verify boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX files_ticket ON files (ticket_id) WHERE ticket_id IS NOT NULL;
CREATE INDEX files_user ON files (user_id) WHERE verify;
CREATE INDEX files_old ON files (created_at);
-- Hisob turi: loyihalar soni shunga qarab
ALTER TABLE users ADD COLUMN kind text NOT NULL DEFAULT 'person' CHECK (kind IN ('person','yatt','mchj')),
  ADD COLUMN kind_ask text NOT NULL DEFAULT '' CHECK (kind_ask IN ('','person','yatt','mchj')),
  ADD COLUMN org text NOT NULL DEFAULT '', ADD COLUMN stir text NOT NULL DEFAULT '';
CREATE INDEX users_kind_ask ON users (id) WHERE kind_ask <> '';
