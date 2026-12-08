// Actions for the NINA LIVE panel.
//
// - getSettings / saveSettings: Nina's power + AI state, personality, voice
//   preferences and platform integration switches (single settings row).
// - replyToComment: records a viewer comment and, when Nina is on with the
//   AI active, generates her spoken reply with ctx.inference using the
//   saved personality. The reply carries a mood that drives her expression.
// - respondToEntry: generates a reply for one stored comment on demand.
// - ninaSpeak: records a line the operator typed for Nina to say.
// - listHistory / clearHistory: the conversation history.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const moodEnum = z.enum(["feliz", "surpresa", "atenta", "neutra"]);
const platformEnum = z.enum(["youtube", "instagram", "tiktok", "painel"]);

const settingsShape = z.object({
  isOn: z.boolean(),
  aiActive: z.boolean(),
  autoReply: z.boolean(),
  personaName: z.string(),
  personaTone: z.string(),
  greeting: z.string(),
  instructions: z.string(),
  voiceName: z.string(),
  voiceGender: z.enum(["feminina", "masculina"]),
  femaleVoiceName: z.string(),
  maleVoiceName: z.string(),
  voiceRate: z.number(),
  voicePitch: z.number(),
  youtubeConnected: z.boolean(),
  instagramConnected: z.boolean(),
  tiktokConnected: z.boolean(),
  googleConnected: z.boolean(),
});

const historyItem = z.object({
  id: z.number(),
  role: z.enum(["viewer", "nina", "system"]),
  author: z.string(),
  platform: z.string(),
  text: z.string(),
  mood: z.string(),
  created_at: z.string(),
});

const okResponse = z.object({ ok: z.literal(true) });

type SettingsRow = typeof schema.settings.$inferSelect;

function toSettings(row: SettingsRow): z.infer<typeof settingsShape> {
  return {
    isOn: row.isOn,
    aiActive: row.aiActive,
    autoReply: row.autoReply,
    personaName: row.personaName,
    personaTone: row.personaTone,
    greeting: row.greeting,
    instructions: row.instructions,
    voiceName: row.voiceName,
    voiceGender: row.voiceGender,
    femaleVoiceName: row.femaleVoiceName,
    maleVoiceName: row.maleVoiceName,
    voiceRate: row.voiceRate,
    voicePitch: row.voicePitch,
    youtubeConnected: row.youtubeConnected,
    instagramConnected: row.instagramConnected,
    tiktokConnected: row.tiktokConnected,
    googleConnected: row.googleConnected,
  };
}

const DEFAULT_GREETING =
  "Oi, pessoal! Eu sou a Nina Live! Que bom ter vocês aqui na live!";

async function loadSettings(ctx: Ctx): Promise<SettingsRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.id, 1))
    .limit(1);
  const existing = rows[0];
  if (existing) return existing;
  const inserted = await db
    .insert(schema.settings)
    .values({
      id: 1,
      isOn: false,
      aiActive: true,
      autoReply: true,
      personaName: "Nina Live",
      personaTone:
        "Alegre, carismática e acolhedora, como uma apresentadora de lives de entretenimento e games.",
      greeting: DEFAULT_GREETING,
      instructions: "",
      voiceName: "",
      voiceGender: "feminina",
      femaleVoiceName: "Nina",
      maleVoiceName: "Theo",
      voiceRate: 0.95,
      voicePitch: 1,
      youtubeConnected: false,
      instagramConnected: false,
      tiktokConnected: false,
      googleConnected: false,
    })
    .returning();
  const row = inserted[0];
  if (!row) throw new Error("Não foi possível criar as configurações da Nina.");
  return row;
}

function buildSystemPrompt(s: SettingsRow): string {
  const parts = [
    `Você é ${s.personaName}, uma apresentadora virtual brasileira de transmissões ao vivo (lives) de entretenimento, filmes, séries, TV e games.`,
    "Você conversa ao vivo com os espectadores pelo chat. Responda sempre em português do Brasil, de forma natural, como quem fala ao vivo — sua resposta será lida em voz alta por uma voz feminina, então escreva frases faláveis, sem markdown, sem emojis em excesso e sem listas.",
    "Mantenha as respostas curtas: no máximo 2 frases. Reconheça cumprimentos com entusiasmo, responda perguntas diretamente e, quando não souber algo específico da live, diga que vai conferir e mantenha o papo leve — nunca invente fatos, preços ou programações.",
    "REGRA DO NOME: você sempre sabe o nome de quem mandou o comentário (ele vem indicado junto do comentário). Em TODA resposta, chame o espectador pelo primeiro nome dele, de forma natural, como uma apresentadora que leu o nome no chat — e responda diretamente ao conteúdo do comentário dele (à pergunta, ao cumprimento ou ao assunto que ele trouxe). Nunca responda de forma genérica ignorando o que a pessoa disse, e nunca troque o nome dela pelo de outro espectador da conversa.",
  ];
  if (s.personaTone.trim()) parts.push(`Personalidade: ${s.personaTone.trim()}`);
  if (s.instructions.trim())
    parts.push(`Instruções do operador da live: ${s.instructions.trim()}`);
  parts.push(
    "Junto com a resposta, indique o clima dela no campo mood: 'feliz' para alegria e cumprimentos, 'surpresa' para espanto ou novidades, 'atenta' para perguntas e assuntos sérios, 'neutra' para o restante.",
  );
  return parts.join("\n");
}

// Guarantees Nina's reply addresses the commenter by name: when the
// generated reply does not mention the commenter's first name, it is
// prefixed as a natural vocative ("Maria, que bom te ver por aqui!").
function ensureNameMention(reply: string, author: string): string {
  const firstName = author.trim().split(/\s+/)[0] ?? "";
  if (firstName.length < 2) return reply;
  const escaped = firstName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(escaped, "i").test(reply)) return reply;
  return `${firstName}, ${reply.charAt(0).toLowerCase()}${reply.slice(1)}`;
}

async function generateReply(
  ctx: Ctx,
  s: SettingsRow,
  author: string,
  commentText: string,
): Promise<{ reply: string; mood: z.infer<typeof moodEnum> }> {
  const db = ctx.db<typeof schema>();
  const recent = await db
    .select()
    .from(schema.history)
    .orderBy(desc(schema.history.id))
    .limit(8);
  const transcript = recent
    .reverse()
    .map((r) =>
      r.role === "nina"
        ? `${s.personaName}: ${r.text}`
        : `${r.author || "Espectador"}: ${r.text}`,
    )
    .join("\n");
  const prompt = [
    transcript ? `Conversa recente da live:\n${transcript}\n` : "",
    `Novo comentário de ${author}: "${commentText}"`,
    `Responda como ${s.personaName} diretamente para ${author}: chame ${author} pelo primeiro nome e responda ao que ele(a) acabou de dizer, continuando a conversa naturalmente.`,
  ]
    .filter(Boolean)
    .join("\n");
  const result = await ctx.inference.complete(prompt, {
    system: buildSystemPrompt(s),
    schema: z.object({ reply: z.string().min(1).max(600), mood: moodEnum }),
    timeout_secs: 60,
  });
  return { reply: ensureNameMention(result.reply, author), mood: result.mood };
}

async function recordAndReply(
  ctx: Ctx,
  s: SettingsRow,
  author: string,
  platform: z.infer<typeof platformEnum>,
  text: string,
  shouldReply: boolean,
): Promise<{ reply: string | null; mood: string }> {
  const db = ctx.db<typeof schema>();
  await db.insert(schema.history).values({
    role: "viewer",
    author,
    platform,
    text,
  });
  if (!shouldReply) {
    ctx.invalidateQueries();
    return { reply: null, mood: "" };
  }
  const { reply, mood } = await generateReply(ctx, s, author, text);
  await db.insert(schema.history).values({
    role: "nina",
    author: s.personaName,
    platform,
    text: reply,
    mood,
  });
  ctx.invalidateQueries();
  return { reply, mood };
}

export const Actions = {
  getSettings: defineAction({
    description:
      "Returns Nina Live's saved panel settings: power and AI state, personality, voice preferences and platform switches.",
    request: z.object({}),
    response: z.object({ settings: settingsShape }),
    async handler(ctx) {
      const row = await loadSettings(ctx);
      return { settings: toSettings(row) };
    },
  }),

  saveSettings: defineAction({
    description:
      "Saves any subset of Nina Live's panel settings (power, AI, personality, voice, platforms).",
    request: z.object({
      isOn: z.boolean().optional(),
      aiActive: z.boolean().optional(),
      autoReply: z.boolean().optional(),
      personaName: z.string().trim().min(1).max(60).optional(),
      personaTone: z.string().trim().max(400).optional(),
      greeting: z.string().trim().max(300).optional(),
      instructions: z.string().trim().max(600).optional(),
      voiceName: z.string().max(200).optional(),
      voiceGender: z.enum(["feminina", "masculina"]).optional(),
      femaleVoiceName: z.string().trim().min(1).max(40).optional(),
      maleVoiceName: z.string().trim().min(1).max(40).optional(),
      voiceRate: z.number().min(0.5).max(1.5).optional(),
      voicePitch: z.number().min(0.5).max(1.5).optional(),
      youtubeConnected: z.boolean().optional(),
      instagramConnected: z.boolean().optional(),
      tiktokConnected: z.boolean().optional(),
      googleConnected: z.boolean().optional(),
    }),
    response: z.object({ settings: settingsShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await loadSettings(ctx);
      const patch: Partial<SettingsRow> = { updatedAt: new Date() };
      if (args.isOn !== undefined) patch.isOn = args.isOn;
      if (args.aiActive !== undefined) patch.aiActive = args.aiActive;
      if (args.autoReply !== undefined) patch.autoReply = args.autoReply;
      if (args.personaName !== undefined) patch.personaName = args.personaName;
      if (args.personaTone !== undefined) patch.personaTone = args.personaTone;
      if (args.greeting !== undefined) patch.greeting = args.greeting;
      if (args.instructions !== undefined)
        patch.instructions = args.instructions;
      if (args.voiceName !== undefined) patch.voiceName = args.voiceName;
      if (args.voiceGender !== undefined) patch.voiceGender = args.voiceGender;
      if (args.femaleVoiceName !== undefined)
        patch.femaleVoiceName = args.femaleVoiceName;
      if (args.maleVoiceName !== undefined)
        patch.maleVoiceName = args.maleVoiceName;
      if (args.voiceRate !== undefined) patch.voiceRate = args.voiceRate;
      if (args.voicePitch !== undefined) patch.voicePitch = args.voicePitch;
      if (args.youtubeConnected !== undefined)
        patch.youtubeConnected = args.youtubeConnected;
      if (args.instagramConnected !== undefined)
        patch.instagramConnected = args.instagramConnected;
      if (args.tiktokConnected !== undefined)
        patch.tiktokConnected = args.tiktokConnected;
      if (args.googleConnected !== undefined)
        patch.googleConnected = args.googleConnected;
      const updated = await db
        .update(schema.settings)
        .set(patch)
        .where(eq(schema.settings.id, 1))
        .returning();
      const row = updated[0];
      if (!row) throw new Error("Não foi possível salvar as configurações.");
      ctx.invalidateQueries();
      return { settings: toSettings(row) };
    },
  }),

  replyToComment: defineAction({
    description:
      "Records a viewer comment and, when Nina is on with the AI active and auto-reply enabled, generates and records her spoken reply with an expression mood.",
    request: z.object({
      author: z.string().trim().min(1).max(40),
      platform: platformEnum.default("painel"),
      text: z.string().trim().min(1).max(500),
      respond: z.boolean().default(true),
    }),
    response: z.object({
      reply: z.string().nullable(),
      mood: z.string(),
    }),
    async handler(ctx, args) {
      const s = await loadSettings(ctx);
      const shouldReply = args.respond && s.isOn && s.aiActive && s.autoReply;
      return recordAndReply(
        ctx,
        s,
        args.author,
        args.platform,
        args.text,
        shouldReply,
      );
    },
  }),

  respondToEntry: defineAction({
    description:
      "Generates and records Nina's reply to one stored viewer comment, on demand.",
    request: z.object({ entryId: z.number().int().positive() }),
    response: z.object({
      reply: z.string().nullable(),
      mood: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const s = await loadSettings(ctx);
      const rows = await db
        .select()
        .from(schema.history)
        .where(eq(schema.history.id, args.entryId))
        .limit(1);
      const entry = rows[0];
      if (!entry || entry.role !== "viewer") {
        return { reply: null, mood: "" };
      }
      const platform = platformEnum.safeParse(entry.platform);
      const { reply, mood } = await generateReply(
        ctx,
        s,
        entry.author,
        entry.text,
      );
      await db.insert(schema.history).values({
        role: "nina",
        author: s.personaName,
        platform: platform.success ? platform.data : "painel",
        text: reply,
        mood,
      });
      ctx.invalidateQueries();
      return { reply, mood };
    },
  }),

  ninaSpeak: defineAction({
    description:
      "Records a line the operator typed for Nina to say out loud, so it appears in the conversation history.",
    request: z.object({ text: z.string().trim().min(1).max(400) }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const s = await loadSettings(ctx);
      await db.insert(schema.history).values({
        role: "nina",
        author: s.personaName,
        platform: "painel",
        text: args.text,
        mood: "feliz",
      });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listHistory: defineAction({
    description:
      "Lists the panel's conversation history (viewer comments and Nina's replies), newest first.",
    request: z.object({
      limit: z.number().int().positive().max(200).default(60),
    }),
    response: z.object({ items: z.array(historyItem) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.history)
        .orderBy(desc(schema.history.id))
        .limit(args.limit);
      return {
        items: rows.map((row) => ({
          id: row.id,
          role: row.role,
          author: row.author,
          platform: row.platform,
          text: row.text,
          mood: row.mood,
          created_at: row.createdAt.toISOString(),
        })),
      };
    },
  }),

  clearHistory: defineAction({
    description: "Deletes every entry in the conversation history.",
    request: z.object({}),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.history);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
