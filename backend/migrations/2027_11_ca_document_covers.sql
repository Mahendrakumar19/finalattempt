-- Cover images for the Current Affairs PDF library (magazines, practice PDFs, notes).
-- The backend also adds this column itself the first time it uses the table; running this first is harmless.
-- Run once on the server. If it says "Duplicate column name 'cover_url'", the column is already there.

ALTER TABLE current_affair_documents ADD COLUMN cover_url VARCHAR(500) NULL AFTER orbit_url;
