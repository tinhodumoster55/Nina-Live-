// Drizzle schema for the NINA LIVE panel.
//
// Two tables:
// - settings: a single row (id = 1) with Nina's power/AI state, personality,
//   voice preferences and platform integration switches.
// - history: every viewer comment and every Nina reply/line, newest first
//   when listed. This is the panel's conversation history.

import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  isOn: integer("is_on", { mode: "boolean" }).notNull().default(false),
  aiActive: integer("ai_active", { mode: "boolean" }).notNull().default(true),
  autoReply: integer("auto_reply", { mode: "boolean" }).notNull().default(true),
  personaName: text("persona_name").notNull().default("Nina Live"),
  personaTone: text("persona_tone").notNull().default(""),
  greeting: text("greeting").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  voiceName: text("voice_name").notNull().default(""),
  voiceGender: text("voice_gender", { enum: ["feminina", "masculina"] })
    .notNull()
    .default("feminina"),
  femaleVoiceName: text("female_voice_name").notNull().default("Nina"),
  maleVoiceName: text("male_voice_name").notNull().default("Theo"),
  voiceRate: real("voice_rate").notNull().default(0.95),
  voicePitch: real("voice_pitch").notNull().default(1),
  youtubeConnected: integer("youtube_connected", { mode: "boolean" })
    .notNull()
    .default(false),
  instagramConnected: integer("instagram_connected", { mode: "boolean" })
    .notNull()
    .default(false),
  tiktokConnected: integer("tiktok_connected", { mode: "boolean" })
    .notNull()
    .default(false),
  googleConnected: integer("google_connected", { mode: "boolean" })
    .notNull()
    .default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const history = sqliteTable("history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["viewer", "nina", "system"] }).notNull(),
  author: text("author").notNull().default(""),
  platform: text("platform").notNull().default("painel"),
  text: text("text").notNull(),
  mood: text("mood").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
