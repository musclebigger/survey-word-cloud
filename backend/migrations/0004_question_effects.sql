-- Effects are chosen per question and are independent of the question type. The effect id is
-- an opaque reference to a presentation the frontend provides; the backend only stores it.

ALTER TABLE board_questions ADD COLUMN effect_id TEXT NOT NULL DEFAULT '';

UPDATE board_questions
SET effect_id = (SELECT b.effect_id FROM boards b WHERE b.id = board_questions.board_id);

ALTER TABLE boards DROP COLUMN effect_id;
