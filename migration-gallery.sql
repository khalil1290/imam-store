-- Run ONCE on an existing database (one that already has the sizes column).
-- New installs get these columns from schema.sql and must NOT run this file.
ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN colours TEXT NOT NULL DEFAULT '';
UPDATE products SET images = image WHERE images = '' AND image IS NOT NULL;
