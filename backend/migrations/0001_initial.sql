CREATE TABLE host_sessions (
    token TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);
CREATE TABLE events (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
);
CREATE TABLE questions (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id),
    prompt TEXT NOT NULL,
    is_open INTEGER NOT NULL CHECK (is_open IN (0, 1))
);
CREATE UNIQUE INDEX current_question ON questions(event_id) WHERE is_open = 1;
CREATE TABLE submissions (
    id INTEGER PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES questions(id),
    guest_id TEXT NOT NULL,
    UNIQUE (question_id, guest_id)
);
CREATE TABLE submission_keywords (
    submission_id INTEGER NOT NULL REFERENCES submissions(id),
    word TEXT NOT NULL,
    original TEXT NOT NULL,
    PRIMARY KEY (submission_id, word)
);
