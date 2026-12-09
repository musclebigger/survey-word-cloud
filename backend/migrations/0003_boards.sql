-- Boards: an effect bound to an ordered list of typed questions. Every board has its own
-- participant link (QR) and projector screen. Replaces event-level question sets.

ALTER TABLE events ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;

CREATE TABLE boards (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    effect_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'closed')),
    created_at INTEGER NOT NULL
);
CREATE INDEX boards_by_event ON boards(event_id);

CREATE TABLE board_questions (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    prompt TEXT NOT NULL,
    question_type TEXT NOT NULL
        CHECK (question_type IN ('open_text', 'single_choice', 'multiple_choice', 'true_false')),
    UNIQUE (board_id, position)
);

CREATE TABLE question_options (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES board_questions(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    label TEXT NOT NULL,
    UNIQUE (question_id, position)
);

CREATE TABLE answers (
    id INTEGER PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES board_questions(id) ON DELETE CASCADE,
    guest_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (question_id, guest_id)
);

-- Open-text answers. text_key is the normalized grouping key (trimmed, whitespace-collapsed,
-- lowercased); text keeps what the participant typed.
CREATE TABLE answer_texts (
    answer_id INTEGER NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
    text_key TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (answer_id, text_key)
);

-- Choice answers: one row per selected option.
CREATE TABLE answer_options (
    answer_id INTEGER NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL REFERENCES question_options(id) ON DELETE CASCADE,
    PRIMARY KEY (answer_id, option_id)
);
CREATE INDEX answer_options_by_option ON answer_options(option_id);

-- Lossless migration of legacy data: every question set (or standalone question) becomes a
-- board on the 3D blocks effect, keeping question and answer ids.
INSERT INTO boards (id, event_id, title, effect_id, status, created_at)
SELECT COALESCE(q.question_set, q.id), q.event_id, e.name, 'blocks',
       CASE WHEN MAX(q.is_open) = 1 THEN 'open' ELSE 'closed' END, 0
FROM questions q
JOIN events e ON e.id = q.event_id
GROUP BY COALESCE(q.question_set, q.id)
ORDER BY MIN(q.rowid);

INSERT INTO board_questions (id, board_id, position, prompt, question_type)
SELECT id,
       COALESCE(question_set, id),
       ROW_NUMBER() OVER (PARTITION BY COALESCE(question_set, id) ORDER BY rowid) - 1,
       prompt,
       'open_text'
FROM questions;

INSERT INTO answers (id, question_id, guest_id, created_at)
SELECT id, question_id, guest_id, 0 FROM submissions;

INSERT OR IGNORE INTO answer_texts (answer_id, text_key, text)
SELECT submission_id, lower(word), original FROM submission_keywords;

DROP TABLE submission_keywords;
DROP TABLE submissions;
DROP INDEX open_questions_by_event;
DROP TABLE questions;
