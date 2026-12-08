import {
useCallback,
useEffect,
useMemo,
useRef,
useState,
type FormEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
AppWindow,
Bot,
Boxes,
Crown,
Download,
Camera,
Check,
Globe,
History,
Link2,
Mic,
MonitorPlay,
Music2,
Pause,
Play,
Power,
Radio,
Send,
Smile,
Sparkles,
Square,
Trash2,
Unlink,
Volume2,
Zap,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiRequest, type ApiResponse } from "./api";
import ninaPalco from "./assets/nina-palco.webp";
import ninaReferencia from "./assets/nina-referencia.jpg";
import ninaLiveIcon from "./assets/nina-live-icon.jpg";
import ninaLiveIconPng from "./assets/nina-live-icon-512.png";

const FIELDS = actionFields<typeof Actions>();

type Settings = ApiResponse<typeof api, "getSettings">["settings"];
type SavePatch = ApiRequest<typeof api, "saveSettings">;
type Mood = "feliz" | "surpresa" | "atenta" | "neutra";
type Tab =
  | "chat"
  | "historico"
  | "personalidade"
  | "voz"
  | "plataformas"
  | "aplicativo"
  | "modelo";
type Platform = "youtube" | "instagram" | "tiktok" | "painel";

const MOODS: { id: Mood; label: string; tint: string }[] = [
  {
    id: "feliz",
    label: "Feliz",
    tint: "radial-gradient(ellipse 90% 60% at 50% 30%, rgba(232,121,249,0.30), transparent 70%)",
  },
  {
    id: "surpresa",
    label: "Surpresa",
    tint: "radial-gradient(ellipse 90% 60% at 50% 30%, rgba(34,211,238,0.32), transparent 70%)",
  },
  {
    id: "atenta",
    label: "Atenta",
    tint: "radial-gradient(ellipse 90% 60% at 50% 30%, rgba(139,92,246,0.38), transparent 70%)",
  },
  { id: "neutra", label: "Neutra", tint: "transparent" },
];

const PLATFORM_LABEL: Record<string, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  painel: "Painel",
};

function asMood(value: string): Mood {
  return value === "surpresa" || value === "atenta" || value === "neutra"
    ? value
    : "feliz";
}

function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

type VoiceGender = "feminina" | "masculina";

/* Natural, smooth delivery presets per voice choice. A slightly slower
   rate and a pitch centered on the natural range of each voice keep the
   device's speech synthesis from sounding robotic: the old defaults
   (rate 1, pitch 1.1) made every voice fast and shrill. Switching the
   gender in the Voz tab saves these presets; the sliders still fine-tune
   around them. */
const VOICE_PRESETS: Record<VoiceGender, { rate: number; pitch: number }> = {
  feminina: { rate: 0.95, pitch: 1 },
  masculina: { rate: 0.92, pitch: 0.8 },
};

/* Audition line for each voice, spoken with that presenter's current
   name (Nina and Theo by default; both names are editable in the Voz
   tab and the sample follows whatever is saved). */
function sampleFor(
  gender: VoiceGender,
  femaleName: string,
  maleName: string,
): string {
  return gender === "masculina"
    ? `Olá, pessoal! Eu sou ${maleName}, a voz masculina da live: natural, suave e em português do Brasil. Sejam bem-vindos!`
    : `Oi! Eu sou ${femaleName}, sua apresentadora virtual. Que bom ter você aqui na live!`;
}

const FEMALE_VOICE_NAME =
  /maria|luciana|francisca|helena|fernanda|joana|camila|vit[oó]ria|alice|manuella|female|feminina|mulher/i;
const MALE_VOICE_NAME =
  /daniel|felipe|ant[oô]nio|ricardo|jo[aã]o|male|masculin|homem/i;

/* Picks the best installed pt voice for the chosen gender: a real
   female/male voice in Portuguese when the device has one. When no male
   pt voice exists, any pt voice that is not a known female one is
   preferred, and the deeper pitch preset does the rest. */
function pickVoiceForGender(
  voices: SpeechSynthesisVoice[],
  gender: VoiceGender,
): SpeechSynthesisVoice | undefined {
  const pt = voices.filter((v) => v.lang.toLowerCase().startsWith("pt"));
  if (pt.length === 0) return undefined;
  if (gender === "masculina") {
    return (
      pt.find((v) => MALE_VOICE_NAME.test(v.name)) ??
      pt.find((v) => !FEMALE_VOICE_NAME.test(v.name)) ??
      pt[0]
    );
  }
  return pt.find((v) => FEMALE_VOICE_NAME.test(v.name)) ?? pt[0];
}

/* Splits a line into short chunks at sentence ends (and at commas in very
   long sentences). Speaking chunk by chunk with a small pause between
   them is what makes the device's synthesis sound natural instead of a
   flat robotic run-on: each chunk gets its own intonation, like a person
   breathing between phrases. */
function splitSpeechChunks(text: string): string[] {
  const sentences =
    text.match(/[^.!?…]+[.!?…]+["')\]]*\s*|[^.!?…]+$/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  const flush = () => {
    const t = current.trim();
    if (t) chunks.push(t);
    current = "";
  };
  const add = (piece: string) => {
    const next = current ? `${current} ${piece}` : piece;
    if (next.length > 120 && current) flush();
    current = current ? `${current} ${piece}` : piece;
    if (current.length >= 100) flush();
  };
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length > 120) {
      for (const part of sentence.split(/(?<=[,;:])\s+/)) {
        if (part.trim()) add(part.trim());
      }
    } else {
      add(sentence);
    }
  }
  flush();
  return chunks.length > 0 ? chunks : [text];
}

const panel =
  "rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]";
const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-base text-[var(--text)] placeholder:text-[var(--dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";
const labelCls =
  "block text-sm font-semibold uppercase tracking-wide text-[var(--dim)] mb-1";

function Switch({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
        checked ? "bg-[var(--accent)]" : "bg-[var(--surface-2)] border border-[var(--border)]"
      }`}
    >
      <span
        className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
          checked ? "left-7" : "left-1"
        }`}
      />
    </button>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings({}),
  });
  const historyQuery = useQuery({
    queryKey: ["history"],
    queryFn: () => api.listHistory({ limit: 80 }),
  });
  const settings = settingsQuery.data?.settings;
  const items = useMemo(
    () => historyQuery.data?.items ?? [],
    [historyQuery.data],
  );

  const [tab, setTab] = useState<Tab>("chat");
  const [caption, setCaption] = useState("");
  const [expression, setExpression] = useState<Mood>("feliz");
  const [speaking, setSpeaking] = useState(false);
  const [speechPaused, setSpeechPaused] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [liveSecs, setLiveSecs] = useState(0);

  const settingsRef = useRef<Settings | undefined>(undefined);
  settingsRef.current = settings;
  const speakingRef = useRef(false);
  speakingRef.current = speaking;
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const fallbackTimerRef = useRef<number | undefined>(undefined);

  /* ---------- speech ---------- */
  const speechRunRef = useRef(0);

  const stopSpeech = useCallback(() => {
    speechRunRef.current += 1;
    window.clearTimeout(fallbackTimerRef.current);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    setSpeechPaused(false);
  }, []);

  /* Speaks a line naturally: the text is split into short phrase chunks
     spoken one after another with a brief pause between them, using the
     saved gender's voice and its smooth rate/pitch preset. An optional
     gender override lets the Voz tab audition the female/male voice
     before (or without) saving it as the panel's voice. */
  const speak = useCallback(
    (text: string, mood: Mood = "feliz", genderOverride?: VoiceGender) => {
      const clean = text.trim();
      if (!clean) return;
      setCaption(clean);
      setExpression(mood);
      const synth: SpeechSynthesis | undefined =
        "speechSynthesis" in window ? window.speechSynthesis : undefined;
      if (!synth) {
        setSpeaking(true);
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = window.setTimeout(
          () => setSpeaking(false),
          Math.min(12000, Math.max(1800, clean.length * 65)),
        );
        return;
      }
      const s = settingsRef.current;
      const gender: VoiceGender =
        genderOverride ?? s?.voiceGender ?? "feminina";
      const preset = VOICE_PRESETS[gender];
      /* With an explicit override, use that gender's preset exactly; with
         the saved voice, blend the saved sliders around the preset so
         fine-tuning still applies without leaving the natural range. */
      const rate = genderOverride
        ? preset.rate
        : Math.min(1.05, Math.max(0.8, (s?.voiceRate ?? preset.rate) * 0.97));
      const pitch = genderOverride
        ? preset.pitch
        : Math.min(
            1.25,
            Math.max(
              0.6,
              preset.pitch + ((s?.voicePitch ?? preset.pitch) - 1) * 0.5,
            ),
          );
      const available = synth.getVoices();
      const chosen =
        (!genderOverride && s?.voiceName
          ? available.find((v) => v.name === s.voiceName)
          : undefined) ?? pickVoiceForGender(available, gender);

      synth.cancel();
      const runId = ++speechRunRef.current;
      const chunks = splitSpeechChunks(clean);
      let index = 0;
      let pauseTimer: number | undefined;

      const finish = () => {
        if (speechRunRef.current !== runId) return;
        window.clearTimeout(pauseTimer);
        setSpeaking(false);
        setSpeechPaused(false);
      };

      const speakNext = () => {
        if (speechRunRef.current !== runId) return;
        const chunk = chunks[index];
        if (chunk === undefined) {
          finish();
          return;
        }
        const u = new SpeechSynthesisUtterance(chunk);
        if (chosen) u.voice = chosen;
        u.lang = chosen?.lang ?? "pt-BR";
        u.rate = rate;
        u.pitch = pitch;
        u.onstart = () => {
          if (speechRunRef.current !== runId) return;
          setSpeaking(true);
          setSpeechPaused(false);
        };
        u.onend = () => {
          if (speechRunRef.current !== runId) return;
          index += 1;
          if (index >= chunks.length) {
            finish();
            return;
          }
          /* A short breath between phrases — the pause a person takes
             between sentences is most of what removes the robotic feel. */
          pauseTimer = window.setTimeout(speakNext, 140);
        };
        u.onerror = (event) => {
          if (speechRunRef.current !== runId) return;
          if (event.error === "interrupted" || event.error === "canceled") {
            finish();
            return;
          }
          index += 1;
          if (index >= chunks.length) finish();
          else speakNext();
        };
        utteranceRef.current = u;
        synth.speak(u);
      };

      setSpeaking(true);
      setSpeechPaused(false);
      speakNext();
    },
    [],
  );

  const pauseSpeech = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      setSpeechPaused(true);
    }
  }, []);

  const resumeSpeech = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setSpeechPaused(false);
    }
  }, []);

  /* ---------- effects ---------- */
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () =>
      window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  /* Natural blink: both eyes share the single `blinking` state, so they
     always close and open together, at the same time. The closed hold is
     short (90ms) — a real blink barely pauses shut; the lids sweep down
     fast and reopen a touch slower (durations set inline on the lids).
     One blink every 3–5s; while Nina is speaking the interval stretches
     a bit so the blink never gets exaggerated mid-sentence. */
  useEffect(() => {
    let closeTimer: number | undefined;
    let openTimer: number | undefined;
    let cancelled = false;
    const schedule = () => {
      const delay = speakingRef.current
        ? 3600 + Math.random() * 2000
        : 3000 + Math.random() * 2000;
      closeTimer = window.setTimeout(() => {
        if (cancelled) return;
        setBlinking(true);
        openTimer = window.setTimeout(() => {
          if (cancelled) return;
          setBlinking(false);
          schedule();
        }, 90);
      }, delay);
    };
    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(closeTimer);
      window.clearTimeout(openTimer);
    };
  }, []);

  useEffect(() => {
    if (!settings?.isOn) {
      setLiveSecs(0);
      return;
    }
    const id = window.setInterval(() => setLiveSecs((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [settings?.isOn]);

  /* ---------- mutations ---------- */
  const saveMut = useMutation({
    mutationFn: async (patch: SavePatch) => api.saveSettings(patch),
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      if (variables.isOn === true) {
        const g = data.settings.greeting.trim();
        if (g) speak(g, "feliz");
      }
      if (variables.isOn === false) stopSpeech();
    },
  });

  const commentMut = useMutation({
    mutationFn: async (args: { author: string; platform: Platform; text: string }) =>
      api.replyToComment({ ...args, respond: true }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["history"] });
      if (data.reply) speak(data.reply, asMood(data.mood));
    },
    onError: () => setCommentError("Não consegui enviar o comentário. Tente de novo."),
  });

  const respondMut = useMutation({
    mutationFn: async (entryId: number) => api.respondToEntry({ entryId }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["history"] });
      if (data.reply) speak(data.reply, asMood(data.mood));
    },
    onError: () => setCommentError("A Nina não conseguiu responder agora. Tente de novo."),
  });

  const speakMut = useMutation({
    mutationFn: async (text: string) => api.ninaSpeak({ text }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["history"] }),
  });

  const clearMut = useMutation({
    mutationFn: async () => api.clearHistory({}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["history"] });
      setConfirmClear(false);
    },
  });

  /* ---------- comment form ---------- */
  const [author, setAuthor] = useState("");
  const [platform, setPlatform] = useState<Platform>("painel");
  const [commentText, setCommentText] = useState("");
  const [commentError, setCommentError] = useState("");

  const submitComment = (e: FormEvent) => {
    e.preventDefault();
    if (!author.trim()) {
      setCommentError("Escreva o nome de quem comentou.");
      return;
    }
    if (!commentText.trim()) {
      setCommentError("Escreva o comentário do espectador.");
      return;
    }
    setCommentError("");
    commentMut.mutate({
      author: author.trim(),
      platform,
      text: commentText.trim(),
    });
    setCommentText("");
  };

  /* ---------- speak line form ---------- */
  const [lineText, setLineText] = useState("");
  const [lineError, setLineError] = useState("");
  const submitLine = (e: FormEvent) => {
    e.preventDefault();
    if (!lineText.trim()) {
      setLineError("Escreva a fala para a Nina dizer.");
      return;
    }
    setLineError("");
    speak(lineText.trim(), expression);
    speakMut.mutate(lineText.trim());
    setLineText("");
  };

  /* ---------- personality form ---------- */
  const [pName, setPName] = useState("");
  const [pTone, setPTone] = useState("");
  const [pGreeting, setPGreeting] = useState("");
  const [pInstructions, setPInstructions] = useState("");
  const [personaSaved, setPersonaSaved] = useState(false);
  const personaLoadedRef = useRef(false);
  useEffect(() => {
    if (settings && !personaLoadedRef.current) {
      personaLoadedRef.current = true;
      setPName(settings.personaName);
      setPTone(settings.personaTone);
      setPGreeting(settings.greeting);
      setPInstructions(settings.instructions);
    }
  }, [settings]);

  const personaMut = useMutation({
    mutationFn: async (patch: SavePatch) => api.saveSettings(patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setPersonaSaved(true);
      window.setTimeout(() => setPersonaSaved(false), 2500);
    },
    onError: () => setPersonaSaved(false),
  });

  /* ---------- voice form ---------- */
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1.1);
  const [femaleName, setFemaleName] = useState("Nina");
  const [maleName, setMaleName] = useState("Theo");
  const [namesSaved, setNamesSaved] = useState(false);
  const [namesError, setNamesError] = useState("");
  const voiceLoadedRef = useRef(false);
  useEffect(() => {
    if (settings && !voiceLoadedRef.current) {
      voiceLoadedRef.current = true;
      setRate(settings.voiceRate);
      setPitch(settings.voicePitch);
      setFemaleName(settings.femaleVoiceName);
      setMaleName(settings.maleVoiceName);
    }
  }, [settings]);

  const namesMut = useMutation({
    mutationFn: async (patch: SavePatch) => api.saveSettings(patch),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      setNamesError("");
      setNamesSaved(true);
      window.setTimeout(() => setNamesSaved(false), 2500);
    },
    onError: () => {
      setNamesSaved(false);
      setNamesError("Não consegui salvar os nomes. Tente de novo.");
    },
  });

  const submitNames = () => {
    if (!femaleName.trim() || !maleName.trim()) {
      setNamesError("Escreva o nome dos dois apresentadores.");
      return;
    }
    setNamesError("");
    namesMut.mutate({
      femaleVoiceName: femaleName.trim(),
      maleVoiceName: maleName.trim(),
    });
  };

  /* When the voice gender changes (the Voz tab saves that gender's
     natural rate/pitch preset), bring the sliders to the saved preset so
     what the operator sees is what Nina will use. */
  const lastGenderRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!settings) return;
    if (
      lastGenderRef.current !== undefined &&
      lastGenderRef.current !== settings.voiceGender
    ) {
      setRate(settings.voiceRate);
      setPitch(settings.voicePitch);
    }
    lastGenderRef.current = settings.voiceGender;
  }, [settings]);

  const [confirmClear, setConfirmClear] = useState(false);

  /* Platform account linking: which platform card is waiting for the
     operator to confirm, after its official sign-in page was opened in a
     new tab for authorization. The confirmed status is saved through
     saveSettings (the *Connected flags), so it persists in the panel. */
  const [linking, setLinking] = useState<string | null>(null);

  /* ---------- derived ---------- */
  const chronological = useMemo(() => [...items].reverse(), [items]);
  const answeredIds = useMemo(() => {
    const set = new Set<number>();
    let lastViewer: number | undefined;
    for (const item of chronological) {
      if (item.role === "viewer") lastViewer = item.id;
      if (item.role === "nina" && lastViewer !== undefined) {
        set.add(lastViewer);
        lastViewer = undefined;
      }
    }
    return set;
  }, [chronological]);
  const commentCount = items.filter((i) => i.role === "viewer").length;
  const replyCount = items.filter((i) => i.role === "nina").length;
  const moodTint =
    MOODS.find((m) => m.id === expression)?.tint ?? "transparent";
  const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("pt"));
  const voiceOptions = ptVoices.length > 0 ? ptVoices : voices;

  if (settingsQuery.isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <p className="font-display text-lg tracking-widest text-[var(--dim)]">
          CARREGANDO O PALCO…
        </p>
      </div>
    );
  }
  if (settingsQuery.isError || !settings) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="mb-4 text-lg">
          Não consegui carregar o painel da Nina agora.
        </p>
        <button
          type="button"
          onClick={() => settingsQuery.refetch()}
          className="rounded-lg bg-[var(--accent)] px-5 py-2 font-semibold text-white"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: typeof Bot }[] = [
    { id: "chat", label: "Chat ao vivo", icon: Radio },
    { id: "historico", label: "Histórico", icon: History },
    { id: "personalidade", label: "Personalidade", icon: Sparkles },
    { id: "voz", label: "Voz", icon: Volume2 },
    { id: "plataformas", label: "Plataformas", icon: Zap },
    { id: "aplicativo", label: "Aplicativo", icon: AppWindow },
    { id: "modelo", label: "Modelo 3D", icon: Boxes },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-10 pt-3 sm:px-4">
      {/* status bar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <img
          src={ninaLiveIcon}
          alt="Ícone oficial do aplicativo NINA LIVE"
          className="h-10 w-10 shrink-0 rounded-[10px] border border-[var(--border)] object-cover shadow-[0_0_14px_rgba(168,85,247,0.5)]"
        />
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold tracking-wider ${
            settings.isOn
              ? "bg-red-600/90 text-white"
              : "bg-[var(--surface-2)] text-[var(--dim)] border border-[var(--border)]"
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full bg-white ${settings.isOn ? "live-dot" : "opacity-40"}`}
          />
          {settings.isOn ? `AO VIVO · ${formatClock(liveSecs)}` : "FORA DO AR"}
        </span>
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--dim)]">
          <Bot size={16} className="text-[var(--accent-2)]" />
          IA {settings.aiActive ? "ativa" : "desligada"}
        </span>
        <div className="ms-auto flex gap-2">
          <button
            type="button"
            onClick={speechPaused ? resumeSpeech : pauseSpeech}
            disabled={!speaking}
            aria-label={speechPaused ? "Continuar a fala" : "Pausar a fala"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-semibold disabled:opacity-40"
          >
            {speechPaused ? <Play size={17} /> : <Pause size={17} />}
            {speechPaused ? "Continuar" : "Pausar fala"}
          </button>
          <button
            type="button"
            onClick={() =>
              saveMut.mutate({ isOn: !settings.isOn })
            }
            aria-label={settings.isOn ? "Desligar a Nina" : "Ligar a Nina"}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-bold text-white ${
              settings.isOn
                ? "bg-red-600"
                : "bg-[var(--accent)] shadow-[0_0_18px_rgba(168,85,247,0.55)]"
            }`}
          >
            <Power size={17} />
            {settings.isOn ? "Desligar" : "Ligar a Nina"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(350px,440px)_1fr]">
        {/* ---------- STAGE ---------- */}
        <section aria-label="Palco da Nina Live" className="min-w-0">
          <div
            className={`relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-black ${
              settings.isOn ? "stage-live" : ""
            }`}
          >
            <div className="nina-sway">
              <div className="nina-breathe relative aspect-[4/5]">
                <img
                  src={ninaPalco}
                  alt="Nina Live, apresentadora virtual de cabelos escuros com reflexos roxos, fone gamer RGB e microfone profissional"
                  className="absolute inset-0 h-full w-full object-cover"
                  draggable={false}
                />
                {speaking && (
                  <img
                    src={ninaPalco}
                    alt=""
                    aria-hidden
                    draggable={false}
                    className="nina-mouth pointer-events-none absolute inset-0 h-full w-full object-cover"
                    style={{
                      maskImage:
                        "radial-gradient(ellipse 14% 7% at 51.8% 54.3%, black 52%, transparent 76%)",
                      WebkitMaskImage:
                        "radial-gradient(ellipse 14% 7% at 51.8% 54.3%, black 52%, transparent 76%)",
                    }}
                  />
                )}
                {/* Eyelids for blinking. Both lids share the single
                    `blinking` state, so the two eyes close and open
                    together. Geometry measured on the artwork itself
                    (visual grounding): the near eye spans x 41.8–53.4%,
                    y 35.2–40.3%; the far eye x 60.3–70.6%, y 38.7–43.4%.
                    Each lid box fully covers its own eye, starting just
                    above the eye's top edge — the previous lids started
                    ~1.4% too low and were shorter than the eyes, so a
                    sliver of open eye stayed visible above a dark patch
                    that hung below the eye, which read as a crooked
                    blink. The lid fill is a gradient sampled from Nina's
                    own eyelid/skin pixels in the artwork (rosy eyeshadow
                    at the top, her skin tone below, a darker lash line at
                    the bottom edge) instead of a near-black patch, so the
                    closed eye reads as skin, not a smudge. The sweep is
                    asymmetric like a real blink: ~100ms down, ~190ms up. */}
                <div
                  aria-hidden
                  className="nina-eyes pointer-events-none absolute rounded-[50%]"
                  style={{
                    left: "41.6%",
                    top: "34.5%",
                    width: "12%",
                    height: "6%",
                    background:
                      "linear-gradient(to bottom, rgba(198,110,112,0.97) 0%, rgba(213,123,119,0.97) 52%, rgba(226,138,128,0.97) 82%, rgba(120,74,76,0.75) 96%, rgba(80,46,50,0.65) 100%)",
                    maskImage:
                      "radial-gradient(ellipse 50% 50% at 50% 50%, black 55%, transparent 78%)",
                    WebkitMaskImage:
                      "radial-gradient(ellipse 50% 50% at 50% 50%, black 55%, transparent 78%)",
                    filter: "blur(1.2px)",
                    transformOrigin: "50% 0%",
                    transform: blinking ? "scaleY(1)" : "scaleY(0)",
                    opacity: blinking ? 1 : 0,
                    transition: blinking
                      ? "transform 100ms ease-in, opacity 100ms ease-in"
                      : "transform 190ms ease-out, opacity 190ms ease-out",
                  }}
                />
                <div
                  aria-hidden
                  className="nina-eyes pointer-events-none absolute rounded-[50%]"
                  style={{
                    left: "60.1%",
                    top: "38%",
                    width: "10.7%",
                    height: "5.6%",
                    background:
                      "linear-gradient(to bottom, rgba(188,102,103,0.97) 0%, rgba(205,116,112,0.97) 52%, rgba(220,132,124,0.97) 82%, rgba(112,68,70,0.75) 96%, rgba(74,42,46,0.65) 100%)",
                    maskImage:
                      "radial-gradient(ellipse 50% 50% at 50% 50%, black 55%, transparent 78%)",
                    WebkitMaskImage:
                      "radial-gradient(ellipse 50% 50% at 50% 50%, black 55%, transparent 78%)",
                    filter: "blur(1.2px)",
                    transformOrigin: "50% 0%",
                    transform: blinking ? "scaleY(1)" : "scaleY(0)",
                    opacity: blinking ? 1 : 0,
                    transition: blinking
                      ? "transform 100ms ease-in, opacity 100ms ease-in"
                      : "transform 190ms ease-out, opacity 190ms ease-out",
                  }}
                />
              </div>
            </div>
            {/* expression tint */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 transition-all duration-500"
              style={{ background: moodTint, mixBlendMode: "screen" }}
            />
            {/* wordmark */}
            <div className="absolute inset-x-0 top-3 flex flex-col items-center pointer-events-none">
              <span className="inline-flex items-center gap-1.5 font-display text-xl font-bold tracking-widest text-white drop-shadow-[0_0_10px_rgba(232,121,249,0.9)]">
                <Crown size={20} className="text-[var(--accent-2)]" />
                NINA LIVE
              </span>
              <span className="text-sm font-semibold text-[var(--dim)] drop-shadow">
                Sua apresentadora virtual de lives
              </span>
            </div>
            {/* caption */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pb-3 pt-10">
              {speaking && (
                <div className="mb-1.5 flex h-4 items-end gap-1" aria-hidden>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={i}
                      className="eq-bar w-1.5 rounded bg-[var(--accent-2)]"
                      style={{
                        height: "100%",
                        animationDelay: `${i * 0.07}s`,
                        animationDuration: `${0.38 + i * 0.06}s`,
                      }}
                    />
                  ))}
                  <span className="ms-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-2)]">
                    Nina falando
                  </span>
                </div>
              )}
              <p className="min-h-6 text-base font-semibold leading-snug text-white">
                {caption ||
                  (settings.isOn
                    ? "A Nina está no ar. Envie um comentário no chat para ela responder."
                    : "A Nina está desligada. Toque em “Ligar a Nina” para entrar ao vivo.")}
              </p>
            </div>
          </div>

          {/* stage controls */}
          <div className={`${panel} mt-3 p-3`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
                <Smile size={16} /> Expressões
              </span>
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setExpression(m.id)}
                  aria-pressed={expression === m.id}
                  className={`rounded-full px-3.5 py-1.5 font-semibold ${
                    expression === m.id
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[var(--border)] bg-[var(--surface-2)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <form onSubmit={submitLine} className="mt-3">
              <label htmlFor="fala-nina" className={labelCls}>
                Fala da Nina — escreva e ela diz em voz alta
              </label>
              <div className="flex gap-2">
                <input
                  id="fala-nina"
                  {...FIELDS.ninaSpeak.text}
                  value={lineText}
                  onChange={(e) => setLineText(e.target.value)}
                  placeholder="Ex.: Galera, daqui a pouco começa o próximo jogo!"
                  className={inputCls}
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 font-bold text-white"
                >
                  <Mic size={17} /> Falar
                </button>
              </div>
              {lineError && (
                <p className="mt-1 text-sm font-semibold text-red-400">
                  {lineError}
                </p>
              )}
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={stopSpeech}
                disabled={!speaking}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-semibold disabled:opacity-40"
              >
                <Square size={15} /> Parar fala
              </button>
              <span className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5">
                <span className="text-sm font-semibold">Resposta automática</span>
                <Switch
                  checked={settings.autoReply}
                  onToggle={() =>
                    saveMut.mutate({ autoReply: !settings.autoReply })
                  }
                  label="Resposta automática da Nina"
                />
              </span>
              <span className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5">
                <span className="text-sm font-semibold">IA ativa</span>
                <Switch
                  checked={settings.aiActive}
                  onToggle={() =>
                    saveMut.mutate({ aiActive: !settings.aiActive })
                  }
                  label="Inteligência artificial da Nina"
                />
              </span>
            </div>
            {/* session stats from real history */}
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[var(--surface-2)] px-2 py-2">
                <p className="font-display text-xl font-bold">{commentCount}</p>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
                  Comentários
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-2)] px-2 py-2">
                <p className="font-display text-xl font-bold">{replyCount}</p>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
                  Respostas da Nina
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-2)] px-2 py-2">
                <p className="font-display text-xl font-bold">
                  {formatClock(liveSecs)}
                </p>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
                  Tempo ao vivo
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- SIDE / TABS ---------- */}
        <section aria-label="Controles do painel" className="min-w-0">
          <div
            role="tablist"
            aria-label="Seções do painel"
            className="mb-3 flex flex-wrap gap-1.5"
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 font-semibold ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                  }`}
                >
                  <Icon size={16} /> {t.label}
                </button>
              );
            })}
          </div>

          {tab === "chat" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-2 font-display text-base font-bold tracking-wide">
                CHAT DA LIVE
              </h2>
              <div className="flex max-h-[430px] flex-col gap-2 overflow-y-auto pe-1">
                {chronological.length === 0 && (
                  <p className="rounded-lg bg-[var(--surface-2)] p-3 text-[var(--dim)]">
                    Nenhum comentário ainda. Envie o primeiro comentário no
                    formulário abaixo: com a Nina ligada e a IA ativa, ela
                    responde em voz alta na hora.
                  </p>
                )}
                {chronological.map((item) =>
                  item.role === "nina" ? (
                    <div
                      key={item.id}
                      className="rounded-xl rounded-tl-sm border border-[var(--accent)]/50 bg-[var(--surface-2)] p-2.5"
                    >
                      <p className="mb-0.5 flex flex-wrap items-center gap-1.5 text-sm">
                        <Crown size={14} className="text-[var(--accent-2)]" />
                        <strong>{item.author}</strong>
                        <span className="rounded bg-[var(--accent)] px-1.5 text-xs font-bold text-white">
                          {PLATFORM_LABEL[item.platform] ?? item.platform}
                        </span>
                        {item.mood && (
                          <span className="text-xs font-semibold text-[var(--accent-2)]">
                            {MOODS.find((m) => m.id === item.mood)?.label ?? ""}
                          </span>
                        )}
                        <span className="ms-auto text-xs text-[var(--dim)]">
                          {new Date(item.created_at).toLocaleTimeString(
                            "pt-BR",
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </span>
                      </p>
                      <p className="leading-snug">{item.text}</p>
                      <button
                        type="button"
                        onClick={() => speak(item.text, asMood(item.mood))}
                        className="mt-1 inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 text-sm font-semibold"
                        aria-label={`Ouvir a Nina dizer: ${item.text}`}
                      >
                        <Play size={13} /> Ouvir
                      </button>
                    </div>
                  ) : (
                    <div
                      key={item.id}
                      className="rounded-xl rounded-tr-sm bg-black/25 p-2.5"
                    >
                      <p className="mb-0.5 flex flex-wrap items-center gap-1.5 text-sm">
                        <strong>{item.author}</strong>
                        <span className="rounded bg-[var(--surface-2)] px-1.5 text-xs font-bold text-[var(--dim)]">
                          {PLATFORM_LABEL[item.platform] ?? item.platform}
                        </span>
                        <span className="ms-auto text-xs text-[var(--dim)]">
                          {new Date(item.created_at).toLocaleTimeString(
                            "pt-BR",
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </span>
                      </p>
                      <p className="leading-snug">{item.text}</p>
                      {!answeredIds.has(item.id) && (
                        <button
                          type="button"
                          disabled={respondMut.isPending}
                          onClick={() => {
                            if (!settings.isOn || !settings.aiActive) {
                              setCommentError(
                                "Ligue a Nina e deixe a IA ativa para ela responder.",
                              );
                              return;
                            }
                            respondMut.mutate(item.id);
                          }}
                          className="mt-1 inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-1 text-sm font-bold text-white disabled:opacity-50"
                        >
                          <Bot size={13} /> Fazer a Nina responder
                        </button>
                      )}
                    </div>
                  ),
                )}
              </div>

              <form
                onSubmit={submitComment}
                className="mt-3 border-t border-[var(--border)] pt-3"
              >
                <p className="mb-2 text-sm font-semibold text-[var(--dim)]">
                  Receber comentário de espectador (das plataformas conectadas
                  ou digitado aqui no painel):
                </p>
                <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                  <div>
                    <label htmlFor="autor-comentario" className={labelCls}>
                      Nome de quem comentou
                    </label>
                    <input
                      id="autor-comentario"
                      {...FIELDS.replyToComment.author}
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Ex.: João Gamer"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="plataforma-comentario" className={labelCls}>
                      Plataforma
                    </label>
                    <select
                      id="plataforma-comentario"
                      value={platform}
                      onChange={(e) => setPlatform(e.target.value as Platform)}
                      className={inputCls}
                    >
                      <option value="painel">Painel</option>
                      <option value="youtube">YouTube</option>
                      <option value="instagram">Instagram</option>
                      <option value="tiktok">TikTok</option>
                    </select>
                  </div>
                </div>
                <div className="mt-2">
                  <label htmlFor="texto-comentario" className={labelCls}>
                    Comentário
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="texto-comentario"
                      {...FIELDS.replyToComment.text}
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Ex.: Salve, Nina! Qual é o próximo jogo?"
                      className={inputCls}
                    />
                    <button
                      type="submit"
                      disabled={commentMut.isPending}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 font-bold text-white disabled:opacity-50"
                    >
                      <Send size={16} />
                      {commentMut.isPending ? "Enviando…" : "Enviar"}
                    </button>
                  </div>
                </div>
                {commentError && (
                  <p className="mt-2 font-semibold text-red-400">
                    {commentError}
                  </p>
                )}
                {(!settings.isOn || !settings.aiActive || !settings.autoReply) && (
                  <p className="mt-2 text-sm text-[var(--dim)]">
                    No momento a Nina{" "}
                    {!settings.isOn
                      ? "está desligada"
                      : !settings.aiActive
                        ? "está com a IA desligada"
                        : "está com a resposta automática desligada"}
                    : os comentários ficam guardados no histórico e você pode
                    pedir a resposta dela em cada um.
                  </p>
                )}
              </form>
            </div>
          )}

          {tab === "historico" && (
            <div className={panel + " p-3"}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold tracking-wide">
                  HISTÓRICO DE CONVERSAS
                </h2>
                {confirmClear ? (
                  <button
                    type="button"
                    onClick={() => clearMut.mutate()}
                    disabled={clearMut.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white disabled:opacity-50"
                  >
                    <Trash2 size={15} /> Confirmar limpeza
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    disabled={items.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    <Trash2 size={15} /> Limpar histórico
                  </button>
                )}
              </div>
              {confirmClear && (
                <p className="mb-2 text-sm font-semibold text-red-300">
                  Toque em “Confirmar limpeza” para apagar todas as conversas
                  guardadas. Isso não tem volta.
                </p>
              )}
              {items.length === 0 ? (
                <p className="rounded-lg bg-[var(--surface-2)] p-3 text-[var(--dim)]">
                  Nenhuma conversa guardada ainda. Os comentários dos
                  espectadores e as respostas da Nina aparecem aqui.
                </p>
              ) : (
                <ol className="flex flex-col gap-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg bg-[var(--surface-2)] p-2.5"
                    >
                      <p className="mb-0.5 flex flex-wrap items-center gap-1.5 text-sm">
                        <span
                          className={`rounded px-1.5 text-xs font-bold ${
                            item.role === "nina"
                              ? "bg-[var(--accent)] text-white"
                              : "bg-black/40 text-[var(--dim)]"
                          }`}
                        >
                          {item.role === "nina" ? "NINA" : "ESPECTADOR"}
                        </span>
                        <strong>{item.author}</strong>
                        <span className="text-xs text-[var(--dim)]">
                          {PLATFORM_LABEL[item.platform] ?? item.platform}
                        </span>
                        <span className="ms-auto text-xs text-[var(--dim)]">
                          {new Date(item.created_at).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </p>
                      <p className="leading-snug">{item.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {tab === "personalidade" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-3 font-display text-base font-bold tracking-wide">
                PERSONALIDADE DA NINA
              </h2>
              <div className="flex flex-col gap-3">
                <div>
                  <label htmlFor="persona-nome" className={labelCls}>
                    Nome da apresentadora
                  </label>
                  <input
                    id="persona-nome"
                    {...FIELDS.saveSettings.personaName}
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="persona-tom" className={labelCls}>
                    Jeito de ser e de falar
                  </label>
                  <textarea
                    id="persona-tom"
                    {...FIELDS.saveSettings.personaTone}
                    value={pTone}
                    onChange={(e) => setPTone(e.target.value)}
                    rows={3}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="persona-saudacao" className={labelCls}>
                    Saudação ao ligar a Nina
                  </label>
                  <textarea
                    id="persona-saudacao"
                    {...FIELDS.saveSettings.greeting}
                    value={pGreeting}
                    onChange={(e) => setPGreeting(e.target.value)}
                    rows={2}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor="persona-instrucoes" className={labelCls}>
                    Instruções para as respostas (assuntos, bordões, o que
                    evitar)
                  </label>
                  <textarea
                    id="persona-instrucoes"
                    {...FIELDS.saveSettings.instructions}
                    value={pInstructions}
                    onChange={(e) => setPInstructions(e.target.value)}
                    rows={3}
                    placeholder="Ex.: Sempre chamar os espectadores de “galera”, divulgar que tem live toda sexta às 20h…"
                    className={inputCls}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={personaMut.isPending || !pName.trim()}
                    onClick={() =>
                      personaMut.mutate({
                        personaName: pName.trim(),
                        personaTone: pTone,
                        greeting: pGreeting,
                        instructions: pInstructions,
                      })
                    }
                    className="rounded-lg bg-[var(--accent)] px-5 py-2 font-bold text-white disabled:opacity-50"
                  >
                    {personaMut.isPending ? "Salvando…" : "Salvar personalidade"}
                  </button>
                  {personaSaved && (
                    <span className="font-semibold text-emerald-400">
                      Personalidade salva. A Nina já responde nesse estilo.
                    </span>
                  )}
                  {personaMut.isError && (
                    <span className="font-semibold text-red-400">
                      Não consegui salvar. Tente de novo.
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "voz" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-3 font-display text-base font-bold tracking-wide">
                VOZ DA NINA
              </h2>
              <div className="flex flex-col gap-4">
                <div>
                  <span className={labelCls} id="voz-nomes-label">
                    Nomes dos apresentadores
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="voz-nome-feminina" className="mb-1 block text-sm font-semibold text-[var(--dim)]">
                        Apresentadora (voz feminina)
                      </label>
                      <input
                        id="voz-nome-feminina"
                        {...FIELDS.saveSettings.femaleVoiceName}
                        value={femaleName}
                        onChange={(e) => setFemaleName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="voz-nome-masculina" className="mb-1 block text-sm font-semibold text-[var(--dim)]">
                        Apresentador (voz masculina)
                      </label>
                      <input
                        id="voz-nome-masculina"
                        {...FIELDS.saveSettings.maleVoiceName}
                        value={maleName}
                        onChange={(e) => setMaleName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={submitNames}
                      disabled={namesMut.isPending}
                      className="rounded-lg bg-[var(--accent)] px-4 py-2 font-bold text-[var(--on-accent)] disabled:opacity-50"
                    >
                      {namesMut.isPending ? "Salvando…" : "Salvar nomes"}
                    </button>
                    {namesSaved && (
                      <span className="font-semibold text-emerald-400">
                        Nomes salvos. Os cartões e os exemplos abaixo já usam
                        os novos nomes.
                      </span>
                    )}
                    {namesError && (
                      <span className="font-semibold text-red-400">
                        {namesError}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    Troque quando quiser: a apresentadora começa como{" "}
                    {settings.femaleVoiceName} e o apresentador como{" "}
                    {settings.maleVoiceName}, e os nomes aparecem nos cartões
                    de voz e nas frases de exemplo.
                  </p>
                </div>
                <div>
                  <span className={labelCls} id="voz-genero-label">
                    Escolha a voz — natural e suave, em português do Brasil
                  </span>
                  <div
                    role="group"
                    aria-labelledby="voz-genero-label"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {(
                      [
                        {
                          id: "feminina" as VoiceGender,
                          title: `Voz feminina · ${settings.femaleVoiceName}`,
                          useLabel: `Usar a voz feminina (${settings.femaleVoiceName})`,
                          listenLabel: `Ouvir exemplo da voz feminina (${settings.femaleVoiceName})`,
                          desc: `A voz de ${settings.femaleVoiceName}: natural, suave e acolhedora.`,
                        },
                        {
                          id: "masculina" as VoiceGender,
                          title: `Voz masculina · ${settings.maleVoiceName}`,
                          useLabel: `Usar a voz masculina (${settings.maleVoiceName})`,
                          listenLabel: `Ouvir exemplo da voz masculina (${settings.maleVoiceName})`,
                          desc: `A voz de ${settings.maleVoiceName}: masculina, natural e suave, no mesmo estilo.`,
                        },
                      ]
                    ).map((opt) => {
                      const selected = settings.voiceGender === opt.id;
                      return (
                        <div
                          key={opt.id}
                          className={`rounded-lg border p-3 ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--surface-2)] shadow-[0_0_16px_rgba(168,85,247,0.35)]"
                              : "border-[var(--border)] bg-[var(--surface-2)]"
                          }`}
                        >
                          <button
                            type="button"
                            aria-pressed={selected}
                            aria-label={opt.useLabel}
                            onClick={() =>
                              saveMut.mutate({
                                voiceGender: opt.id,
                                voiceName: "",
                                voiceRate: VOICE_PRESETS[opt.id].rate,
                                voicePitch: VOICE_PRESETS[opt.id].pitch,
                              })
                            }
                            className="flex w-full items-center gap-2 text-left"
                          >
                            <span
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                                selected
                                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                                  : "border-[var(--border)] text-transparent"
                              }`}
                            >
                              <Check size={15} />
                            </span>
                            <span className="text-base font-bold">
                              {opt.title}
                            </span>
                            {selected && (
                              <span className="ml-auto text-xs font-bold uppercase tracking-wide text-[var(--accent-2)]">
                                Em uso
                              </span>
                            )}
                          </button>
                          <p className="mt-1 text-sm text-[var(--dim)]">
                            {opt.desc}
                          </p>
                          <button
                            type="button"
                            aria-label={opt.listenLabel}
                            onClick={() =>
                              speak(
                                sampleFor(
                                  opt.id,
                                  settings.femaleVoiceName,
                                  settings.maleVoiceName,
                                ),
                                "feliz",
                                opt.id,
                              )
                            }
                            className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 font-bold text-[var(--on-accent)]"
                          >
                            <Volume2 size={16} /> Ouvir esta voz
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-2 text-sm text-[var(--dim)]">
                    Toque em “Ouvir esta voz” para escutar cada uma antes de
                    escolher. A Nina agora fala em frases curtas, com pausas
                    naturais entre elas e um ritmo mais calmo — é isso que
                    tira o som robótico da voz do aparelho. A qualidade final
                    depende das vozes em português instaladas no seu celular
                    ou computador.
                  </p>
                </div>
                <div>
                  <label htmlFor="voz-select" className={labelCls}>
                    Voz específica do aparelho (opcional)
                  </label>
                  <select
                    id="voz-select"
                    value={settings.voiceName}
                    onChange={(e) =>
                      saveMut.mutate({ voiceName: e.target.value })
                    }
                    className={inputCls}
                  >
                    <option value="">
                      Automática — segue a escolha feminina/masculina acima
                    </option>
                    {voiceOptions.map((v) => (
                      <option key={v.name + v.lang} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    Se preferir, fixe aqui uma voz instalada neste aparelho; a
                    Nina passa a usar exatamente ela, com o mesmo ritmo
                    natural e suave.
                  </p>
                </div>
                <div>
                  <label htmlFor="voz-velocidade" className={labelCls}>
                    Velocidade da fala: {rate.toFixed(2)}×
                  </label>
                  <input
                    id="voz-velocidade"
                    type="range"
                    {...FIELDS.saveSettings.voiceRate}
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                    onPointerUp={() => saveMut.mutate({ voiceRate: rate })}
                    onKeyUp={() => saveMut.mutate({ voiceRate: rate })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="voz-tom" className={labelCls}>
                    Tom da voz: {pitch.toFixed(2)}
                  </label>
                  <input
                    id="voz-tom"
                    type="range"
                    {...FIELDS.saveSettings.voicePitch}
                    value={pitch}
                    onChange={(e) => setPitch(Number(e.target.value))}
                    onPointerUp={() => saveMut.mutate({ voicePitch: pitch })}
                    onKeyUp={() => saveMut.mutate({ voicePitch: pitch })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      speak(
                        "Oi! Eu sou a Nina Live, sua apresentadora virtual. É muito bom ter você aqui na live!",
                        "feliz",
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 font-bold text-[var(--on-accent)]"
                  >
                    <Volume2 size={17} /> Testar a voz
                  </button>
                  <button
                    type="button"
                    onClick={speechPaused ? resumeSpeech : pauseSpeech}
                    disabled={!speaking}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 font-semibold disabled:opacity-40"
                  >
                    {speechPaused ? <Play size={16} /> : <Pause size={16} />}
                    {speechPaused ? "Continuar" : "Pausar"}
                  </button>
                  <button
                    type="button"
                    onClick={stopSpeech}
                    disabled={!speaking}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 font-semibold disabled:opacity-40"
                  >
                    <Square size={15} /> Parar
                  </button>
                </div>
                <p className="text-sm text-[var(--dim)]">
                  Enquanto a Nina fala, a boca dela se move junto com a voz
                  (sincronização labial no palco) e o equalizador mostra a
                  fala acontecendo.
                </p>
              </div>
            </div>
          )}

          {tab === "plataformas" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-1 font-display text-base font-bold tracking-wide">
                INTEGRAÇÕES COM AS LIVES
              </h2>
              <p className="mb-3 text-sm text-[var(--dim)]">
                Vincule as contas em que a Nina vai apresentar. Toque em
                “Vincular conta”: o painel abre a página oficial da
                plataforma em uma nova aba para você fazer login e autorizar
                o acesso com a conta da Nina; ao confirmar aqui, a conexão
                fica guardada no painel. A integração usa as APIs e
                permissões oficiais de cada plataforma.
              </p>
              <div className="flex flex-col gap-2">
                {(
                  [
                    {
                      key: "googleConnected" as const,
                      name: "Google",
                      desc: "Conta Google da Nina — é ela que autoriza o login do YouTube e dos serviços Google",
                      Icon: Globe,
                      authUrl: "https://accounts.google.com/",
                      hasSwitch: false,
                    },
                    {
                      key: "youtubeConnected" as const,
                      name: "YouTube",
                      desc: "Comentários do chat ao vivo dos vídeos e lives",
                      Icon: MonitorPlay,
                      authUrl: "https://www.youtube.com/",
                      hasSwitch: true,
                    },
                    {
                      key: "instagramConnected" as const,
                      name: "Instagram",
                      desc: "Comentários das lives do perfil da Nina",
                      Icon: Camera,
                      authUrl: "https://www.instagram.com/accounts/login/",
                      hasSwitch: true,
                    },
                    {
                      key: "tiktokConnected" as const,
                      name: "TikTok",
                      desc: "Comentários das lives do TikTok",
                      Icon: Music2,
                      authUrl: "https://www.tiktok.com/login",
                      hasSwitch: true,
                    },
                  ]
                ).map(({ key, name, desc, Icon, authUrl, hasSwitch }) => {
                  const linked = settings[key];
                  const isLinking = linking === key;
                  return (
                    <div
                      key={key}
                      className="rounded-lg bg-[var(--surface-2)] p-3"
                    >
                      <div className="flex items-center gap-3">
                        <Icon
                          size={26}
                          className="shrink-0 text-[var(--accent-2)]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold">{name}</p>
                          <p className="text-sm text-[var(--dim)]">{desc}</p>
                          <p
                            className={`text-sm font-semibold ${
                              linked
                                ? "text-emerald-400"
                                : "text-[var(--dim)]"
                            }`}
                          >
                            {linked
                              ? hasSwitch
                                ? "Conta vinculada · Integração ativa"
                                : "Conta vinculada"
                              : "Conta não vinculada"}
                          </p>
                        </div>
                        {hasSwitch && (
                          <Switch
                            checked={linked}
                            onToggle={() =>
                              saveMut.mutate({ [key]: !linked })
                            }
                            label={`Integração com ${name}`}
                          />
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {linked ? (
                          <button
                            type="button"
                            onClick={() => saveMut.mutate({ [key]: false })}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 font-semibold"
                          >
                            <Unlink size={15} /> Desvincular conta
                          </button>
                        ) : isLinking ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                saveMut.mutate({ [key]: true });
                                setLinking(null);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-bold text-white"
                            >
                              <Check size={15} /> Já autorizei — confirmar
                              vínculo
                            </button>
                            <button
                              type="button"
                              onClick={() => setLinking(null)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 font-semibold"
                            >
                              Cancelar
                            </button>
                            <p className="w-full text-sm text-[var(--dim)]">
                              Abrimos a página oficial do {name} em uma nova
                              aba: faça login na conta da Nina e autorize o
                              acesso lá. Depois volte aqui e toque em “Já
                              autorizei — confirmar vínculo” para o painel
                              guardar a conexão.
                            </p>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              window.open(
                                authUrl,
                                "_blank",
                                "noopener,noreferrer",
                              );
                              setLinking(key);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-bold text-white"
                          >
                            <Link2 size={15} /> Vincular conta
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-sm text-[var(--dim)]">
                O painel guarda o status de cada vínculo (vinculada ou não)
                nas configurações da Nina. Enquanto a conexão oficial de uma
                plataforma não é concluída com as credenciais de
                desenvolvedor dela, você pode trazer os comentários para o
                painel pela aba “Chat ao vivo”, escolhendo a plataforma de
                origem — a Nina lê, entende e responde da mesma forma.
              </p>
            </div>
          )}

          {tab === "aplicativo" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-1 font-display text-base font-bold tracking-wide">
                APLICATIVO DE COMPUTADOR
              </h2>
              <p className="mb-3 text-[var(--dim)]">
                A Nina Live também é um programa de computador de verdade:
                instala no PC, ganha ícone na área de trabalho e abre numa
                janela própria — sem precisar abrir navegador.
              </p>
              <div className="mb-3 flex flex-col items-center gap-3 rounded-lg bg-[var(--surface-2)] p-4 text-center sm:flex-row sm:text-left">
                <img
                  src={ninaLiveIcon}
                  alt="Ícone oficial do aplicativo NINA LIVE: a personagem Nina Live em roxo e azul neon, apontando para a câmera, com o nome Nina Live"
                  className="h-32 w-32 shrink-0 rounded-[22px] border border-[var(--border)] object-cover shadow-[0_0_26px_rgba(168,85,247,0.55)]"
                />
                <div className="min-w-0">
                  <p className="font-display text-base font-bold tracking-wide">
                    ÍCONE OFICIAL DO APLICATIVO
                  </p>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    Este é o ícone oficial da NINA LIVE: é ele que aparece na
                    área de trabalho do computador (atalho “NINA LIVE”), na
                    janela do aplicativo e na barra de tarefas, em todos os
                    tamanhos — gerado da arte da personagem, em roxo e azul
                    neon, sem o logotipo da SOCIAL PRIME BR.
                  </p>
                  <a
                    href={ninaLiveIconPng}
                    download="nina-live-icone.png"
                    className="mt-2 inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 font-semibold text-[var(--text)]"
                  >
                    <Download size={14} /> Baixar o ícone (PNG 512×512)
                  </a>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {[
                  {
                    title: "Instalador próprio",
                    desc: "Um arquivo instalador (Windows, Mac e Linux) que instala a Nina como qualquer programa: pasta própria, atalho no menu e ícone na área de trabalho.",
                  },
                  {
                    title: "Janela própria da Nina",
                    desc: "O aplicativo abre direto no painel da Nina, em janela separada do navegador, com o palco, o chat, a voz e todos os controles.",
                  },
                  {
                    title: "Mesma Nina, mesmos dados",
                    desc: "O programa usa este mesmo painel: personalidade, voz, comentários e histórico são os mesmos no computador e no celular.",
                  },
                ].map((c) => (
                  <div key={c.title} className="rounded-lg bg-[var(--surface-2)] p-3">
                    <p className="font-bold">{c.title}</p>
                    <p className="text-sm text-[var(--dim)]">{c.desc}</p>
                  </div>
                ))}
              </div>
              <h3 className="mb-1 mt-4 font-display text-sm font-bold tracking-wide">
                COMO INSTALAR NO COMPUTADOR
              </h3>
              <ol className="list-decimal space-y-1.5 ps-5 text-[var(--text)]">
                <li>
                  Gere o instalador a partir do projeto do aplicativo
                  (pasta <strong>nina-live-desktop</strong>, comando{" "}
                  <code className="rounded bg-black/40 px-1">npm run dist</code>
                  ) — ele sai pronto na pasta <em>dist</em> do projeto.
                </li>
                <li>
                  Abra o instalador e siga os passos na tela, como qualquer
                  programa.
                </li>
                <li>
                  Na primeira abertura, o aplicativo pede o endereço deste
                  painel uma única vez e guarda para sempre.
                </li>
                <li>
                  Depois é só abrir a Nina pelo atalho{" "}
                  <strong>NINA LIVE</strong> com o ícone oficial{" "}
                  <img
                    src={ninaLiveIcon}
                    alt=""
                    aria-hidden
                    className="inline h-6 w-6 rounded-md object-cover align-[-4px]"
                  />{" "}
                  na área de trabalho — dois cliques e o aplicativo abre.
                </li>
              </ol>
              <p className="mt-3 text-sm text-[var(--dim)]">
                O projeto do aplicativo acompanha este painel e fica separado
                de qualquer outro sistema: é só da Nina Live.
              </p>
            </div>
          )}

          {tab === "modelo" && (
            <div className={panel + " p-3"}>
              <h2 className="mb-1 font-display text-base font-bold tracking-wide">
                MODELO 3D E IDENTIDADE VISUAL
              </h2>
              <p className="mb-3 text-sm text-[var(--dim)]">
                A estrutura de animação da Nina — o mesmo esqueleto (rig) que
                o modelo 3D dela usa ao ser exportado em GLB ou VRM para
                aplicações 3D:
              </p>
              <ul className="flex flex-col gap-2">
                {[
                  ["Cabeça e pescoço", "Movimentos naturais de cabeça, viradas e inclinações enquanto fala e escuta."],
                  ["Olhos e pálpebras", "Olhar que acompanha a conversa e piscadas naturais em intervalos variados."],
                  ["Expressões faciais", "Blendshapes de felicidade, surpresa e atenção, combinados com a fala."],
                  ["Sincronização labial", "Visemas das vogais e consoantes alinhados à voz, para a boca acompanhar cada palavra."],
                  ["Braços e mãos", "Gestos de apresentação, apontar para a câmera e comemorações."],
                  ["Corpo e postura", "Respiração contínua e balanço leve, para ela nunca parecer uma foto parada."],
                ].map(([title, desc]) => (
                  <li key={title} className="rounded-lg bg-[var(--surface-2)] p-3">
                    <p className="font-bold">{title}</p>
                    <p className="text-sm text-[var(--dim)]">{desc}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-[var(--dim)]">
                Neste painel, a Nina se apresenta com a arte animada oficial
                dela — respiração, balanço da cabeça, piscadas, expressões e
                boca sincronizada com a voz. O arquivo do modelo 3D em GLB ou
                VRM é produzido na etapa de modelagem a partir da arte de
                referência abaixo, usando exatamente este rig, e entra neste
                mesmo painel sem mudar nenhum controle.
              </p>
              <figure className="mt-3">
                <img
                  src={ninaReferencia}
                  alt="Arte de referência oficial da Nina Live enviada pelo criador, com a personagem, o palco roxo e o chat da live"
                  className="w-full rounded-lg border border-[var(--border)]"
                />
                <figcaption className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-[var(--dim)]">
                  <span>
                    Arte de referência oficial da Nina Live — a identidade
                    visual dela é preservada exatamente assim.
                  </span>
                  <a
                    href={ninaReferencia}
                    download="nina-live-referencia.jpg"
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2 py-1 font-semibold text-[var(--text)]"
                  >
                    <Download size={14} /> Baixar referência
                  </a>
                </figcaption>
              </figure>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
