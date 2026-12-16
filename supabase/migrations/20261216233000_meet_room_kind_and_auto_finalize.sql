-- DSUC Meet V2: add room_kind ('availability' | 'exam' | 'busy') and auto_finalize flag.
-- Existing rooms default to 'availability' with auto_finalize = true.

ALTER TABLE dsuc.meet_rooms
  ADD COLUMN IF NOT EXISTS room_kind text NOT NULL DEFAULT 'availability'
    CHECK (room_kind IN ('availability', 'exam', 'busy')),
  ADD COLUMN IF NOT EXISTS auto_finalize boolean NOT NULL DEFAULT true;
