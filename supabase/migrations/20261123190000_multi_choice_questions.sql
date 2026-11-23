-- Additive support for multiple-select questions (kind = 'multi_choice', issue #186).
-- Existing choice/text/code rows, published snapshots, attempts, and lesson_answers
-- keep working unchanged. No new tables, so existing dsuc_api grants and RLS policies
-- cover the new column.
ALTER TABLE dsuc.questions
  DROP CONSTRAINT questions_kind_check,
  ADD CONSTRAINT questions_kind_check CHECK (kind IN ('choice', 'multi_choice', 'text', 'code'));

-- Store multi_choice learner answers as a JSONB array of option ids while keeping
-- legacy text `answer` NOT NULL for backward compatibility with older artifacts.
ALTER TABLE dsuc.lesson_answers
  ADD COLUMN answer_json jsonb
    CONSTRAINT lesson_answers_answer_json_array CHECK (answer_json IS NULL OR jsonb_typeof(answer_json) = 'array');
