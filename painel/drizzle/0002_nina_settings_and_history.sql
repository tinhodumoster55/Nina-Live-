DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY,
  is_on INTEGER NOT NULL DEFAULT 0,
  ai_active INTEGER NOT NULL DEFAULT 1,
  auto_reply INTEGER NOT NULL DEFAULT 1,
  persona_name TEXT NOT NULL DEFAULT 'Nina Live',
  persona_tone TEXT NOT NULL DEFAULT '',
  greeting TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  voice_name TEXT NOT NULL DEFAULT '',
  voice_rate REAL NOT NULL DEFAULT 1,
  voice_pitch REAL NOT NULL DEFAULT 1.1,
  youtube_connected INTEGER NOT NULL DEFAULT 0,
  instagram_connected INTEGER NOT NULL DEFAULT 0,
  tiktok_connected INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'painel',
  text TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
