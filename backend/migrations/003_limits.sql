-- Soatlik hisob kunlik qatorning o'zida: har yuborishda bitta yozuv
ALTER TABLE daily_usage ADD COLUMN hour int NOT NULL DEFAULT -1, ADD COLUMN hour_n int NOT NULL DEFAULT 0;
-- Bitta odam ko'p hisob ochsa, admin ko'radi
ALTER TABLE users ADD COLUMN signup_ip text NOT NULL DEFAULT '';
CREATE INDEX users_signup_ip ON users (signup_ip) WHERE signup_ip <> '';
-- Shu brauzerdan ochilgan hisoblar (tasodifiy belgi): tasdiqlanmaganlari bitta limitni bo'lishadi
ALTER TABLE users ADD COLUMN device text NOT NULL DEFAULT '';
CREATE INDEX users_device ON users (device) WHERE device <> '';
