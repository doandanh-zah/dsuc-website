-- Additive authoring options. Existing rows and published snapshots keep their
-- behaviour: shuffles default off, every question is used, no solution stored.
-- Existing grants and api_runtime_all policies on these tables already cover the
-- new columns; no new table, so no new grant/policy is introduced here.
ALTER TABLE dsuc.questions
  ADD COLUMN shuffle_options boolean NOT NULL DEFAULT false;
ALTER TABLE dsuc.tests
  ADD COLUMN shuffle_questions boolean NOT NULL DEFAULT false,
  ADD COLUMN questions_per_attempt integer
    CONSTRAINT tests_questions_per_attempt_positive CHECK (questions_per_attempt IS NULL OR questions_per_attempt >= 1);
-- Admin-only reference solution; never copied to a publication or learner DTO.
ALTER TABLE dsuc.exercises
  ADD COLUMN solution_files jsonb
    CONSTRAINT exercises_solution_files_object CHECK (solution_files IS NULL OR jsonb_typeof(solution_files) = 'object');
