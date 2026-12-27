CREATE TABLE IF NOT EXISTS people(
 id serial PRIMARY KEY, handle text UNIQUE NOT NULL, name text NOT NULL, avatar int NOT NULL,
 hash text NOT NULL DEFAULT '', demo boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS rooms(
 id serial PRIMARY KEY, title text NOT NULL, kind text NOT NULL DEFAULT 'group',
 pair text UNIQUE, owner int REFERENCES people, icon text NOT NULL DEFAULT 'users',
 notice text NOT NULL DEFAULT '', created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS members(
 uid int REFERENCES people ON DELETE CASCADE, room int REFERENCES rooms ON DELETE CASCADE,
 seen bigint NOT NULL DEFAULT 0, pinned boolean DEFAULT false, muted boolean DEFAULT false,
 PRIMARY KEY (uid,room)
);
CREATE INDEX IF NOT EXISTS by_room ON members(room);
CREATE TABLE IF NOT EXISTS messages(
 id bigserial PRIMARY KEY, room int REFERENCES rooms ON DELETE CASCADE, sender int REFERENCES people,
 body text NOT NULL, kind text NOT NULL DEFAULT 'text', client text NOT NULL,
 at timestamptz NOT NULL DEFAULT clock_timestamp(), reply bigint REFERENCES messages,
 bytes int NOT NULL DEFAULT 0, mime text NOT NULL DEFAULT '', edited boolean NOT NULL DEFAULT false,
 UNIQUE (sender,client)
);
CREATE INDEX IF NOT EXISTS timeline ON messages(room,id DESC);
CREATE INDEX IF NOT EXISTS attachments ON messages(room,id DESC) WHERE kind IN ('image','file');
CREATE TABLE IF NOT EXISTS blobs(
 id bigint PRIMARY KEY REFERENCES messages ON DELETE CASCADE, data bytea NOT NULL
);
CREATE TABLE IF NOT EXISTS stars(
 uid int REFERENCES people ON DELETE CASCADE, msg bigint REFERENCES messages ON DELETE CASCADE,
 PRIMARY KEY (uid,msg)
);
CREATE TABLE IF NOT EXISTS reactions(
 uid int REFERENCES people ON DELETE CASCADE, msg bigint REFERENCES messages ON DELETE CASCADE,
 emoji text NOT NULL, PRIMARY KEY (uid,msg,emoji)
);
CREATE INDEX IF NOT EXISTS reactions_for_message ON reactions(msg);
CREATE INDEX IF NOT EXISTS message_time ON messages(at);
CREATE TABLE IF NOT EXISTS assistant_turns (
 id bigserial PRIMARY KEY, uid int NOT NULL REFERENCES people ON DELETE CASCADE,
 scope text NOT NULL, prompt text NOT NULL, answer text NOT NULL, at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_history ON assistant_turns(uid,scope,id DESC);
CREATE TABLE IF NOT EXISTS video_calls (
 id bigserial PRIMARY KEY, room int NOT NULL REFERENCES rooms ON DELETE CASCADE,
 caller int NOT NULL REFERENCES people ON DELETE CASCADE, callee int NOT NULL REFERENCES people ON DELETE CASCADE,
 outgoing text NOT NULL, incoming text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'ringing',
 started timestamptz NOT NULL DEFAULT now(), connected timestamptz, ended timestamptz,
 caller_until timestamptz NOT NULL DEFAULT now()+interval '40 seconds',
 callee_until timestamptz NOT NULL DEFAULT now()+interval '40 seconds',
 CHECK(caller<>callee)
);
CREATE INDEX IF NOT EXISTS open_calls ON video_calls(caller,callee) WHERE ended IS NULL;
CREATE INDEX IF NOT EXISTS call_history ON video_calls(room,id DESC);
