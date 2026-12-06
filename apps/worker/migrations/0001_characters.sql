CREATE TABLE characters (
  character_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unique_name TEXT NOT NULL COLLATE NOCASE,
  series TEXT NOT NULL,
  image_url TEXT
) STRICT;

CREATE UNIQUE INDEX characters_unique_name ON characters (unique_name);
