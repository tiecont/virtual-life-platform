-- Allow operators to discard unwanted Pet concepts directly without revision notes.
ALTER TABLE pet_review_images
  DROP CONSTRAINT pet_review_images_status_check,
  ADD CONSTRAINT pet_review_images_status_check CHECK (status IN ('pending','approved','revise','rejected'));

ALTER TABLE pet_review_history
  DROP CONSTRAINT pet_review_history_status_check,
  ADD CONSTRAINT pet_review_history_status_check CHECK (status IN ('pending','approved','revise','rejected'));
