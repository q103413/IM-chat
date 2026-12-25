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
