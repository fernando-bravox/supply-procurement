-- Run once on an existing database; legacy unowned records stay inaccessible.
ALTER TABLE requisitions ADD COLUMN owner_id CHAR(32) NULL, ADD INDEX(owner_id);
