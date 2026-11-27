-- Run ONCE on an existing database (one that was created before the cart update).
-- New installs get this column from schema.sql and must NOT run this file.
ALTER TABLE products ADD COLUMN sizes TEXT NOT NULL DEFAULT '';
