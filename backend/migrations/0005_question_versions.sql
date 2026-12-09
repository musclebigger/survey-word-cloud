-- Versioned questions. Publishing creates a new version of a board's questions; earlier versions
-- and their answers stay stored, only the current version is shown.
--
-- A question's position is now unique per (board, version), and SQLite cannot alter constraints,
-- so the question tables are rebuilt. Migrations run inside a transaction with foreign keys on,
-- so the new tables are filled first and the old ones dropped leaf-first: by the time a parent is
-- dropped its children are gone, so no ON DELETE CASCADE fires. Renaming then points the foreign
-- keys of the new tables at the final names.

ALTER TABLE boards ADD COLUMN version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE board_questions_v (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    position INTEGER NOT NULL,
    prompt TEXT NOT NULL,
    question_type TEXT NOT NULL
        CHECK (question_type IN ('open_text', 'single_choice', 'multiple_choice', 'true_false')),
    effect_id TEXT NOT NULL,
    UNIQUE (board_id, version, position)
);

CREATE TABLE question_options_v (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES board_questions_v(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    label TEXT NOT NULL,
    UNIQUE (question_id, position)
);

CREATE TABLE answers_v (
    id INTEGER PRIMARY KEY,
    question_id TEXT NOT NULL REFERENCES board_questions_v(id) ON DELETE CASCADE,
    guest_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (question_id, guest_id)
);

CREATE TABLE answer_texts_v (
    answer_id INTEGER NOT NULL REFERENCES answers_v(id) ON DELETE CASCADE,
    text_key TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (answer_id, text_key)
);

CREATE TABLE answer_options_v (
    answer_id INTEGER NOT NULL REFERENCES answers_v(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL REFERENCES question_options_v(id) ON DELETE CASCADE,
    PRIMARY KEY (answer_id, option_id)
);

INSERT INTO board_questions_v (id, board_id, version, position, prompt, question_type, effect_id)
SELECT id, board_id, 1, position, prompt, question_type, effect_id FROM board_questions;
INSERT INTO question_options_v (id, question_id, position, label)
SELECT id, question_id, position, label FROM question_options;
INSERT INTO answers_v (id, question_id, guest_id, created_at)
SELECT id, question_id, guest_id, created_at FROM answers;
INSERT INTO answer_texts_v (answer_id, text_key, text)
SELECT answer_id, text_key, text FROM answer_texts;
INSERT INTO answer_options_v (answer_id, option_id)
SELECT answer_id, option_id FROM answer_options;

DROP TABLE answer_texts;
DROP TABLE answer_options;
DROP TABLE answers;
DROP TABLE question_options;
DROP TABLE board_questions;

ALTER TABLE board_questions_v RENAME TO board_questions;
ALTER TABLE question_options_v RENAME TO question_options;
ALTER TABLE answers_v RENAME TO answers;
ALTER TABLE answer_texts_v RENAME TO answer_texts;
ALTER TABLE answer_options_v RENAME TO answer_options;

CREATE INDEX board_questions_by_version ON board_questions(board_id, version);
CREATE INDEX answer_options_by_option ON answer_options(option_id);
