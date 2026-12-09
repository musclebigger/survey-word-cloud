DROP INDEX current_question;
CREATE INDEX open_questions_by_event ON questions(event_id, is_open);
ALTER TABLE questions ADD COLUMN question_set TEXT;
