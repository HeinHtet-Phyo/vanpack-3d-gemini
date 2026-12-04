import express, { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { createHash, randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { GEMINI_CONFIG } from './src/config/gemini.ts';
import { buildDetectionPrompt, DETECTION_CONFIG } from './src/config/detectionPrompt.ts';
import { RateLimiter, DailyCap, validateImages, clientKey, withTimeout } from './server/guards.ts';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GEMINI_MODEL = GEMINI_CONFIG.MODEL_NAME;
const GEMINI_IMAGE_MODEL = GEMINI_CONFIG.IMAGE_MODEL_NAME;
const GEMINI_TTS_MODEL = GEMINI_CONFIG.TTS_MODEL_NAME;

const SAMPLE_ROOM_THEMES = [
  'student bedroom',
  'studio flat',
  'living room',
  'kitchen',
  'home office',
  'hallway with boxes',
  'bedroom with wardrobe',
  'living room with bookshelf and TV',
  'flatshare bedroom',
  'small dining area',
] as const;

const VOICE_LANGUAGES = ['English', 'Polish', 'Romanian', 'Spanish', 'Portuguese', 'Burmese'] as const;

/** Minimal surface of the Gemini SDK we use, so tests can inject a fake. */
export type GeminiLike = Pick<GoogleGenAI, 'models'>;

export interface AppOptions {
  /** Returns a Gemini client, or null when no API key is configured (demo mode). */
  gemini?: () => GeminiLike | null;
  /** Gemini calls allowed per client IP per minute (default env RATE_LIMIT_PER_MIN or 10). */
  ratePerMinute?: number;
  /** Gemini calls allowed per UTC day across all users (default env DAILY_GEMINI_CALLS or 200). */
  dailyCalls?: number;
  /** Per-call timeout in ms (default env GEMINI_TIMEOUT_MS or 45000). */
  timeoutMs?: number;
  /** Retry backoff base in ms (tests use 0). */
  retryDelayMs?: number;
  isProd?: boolean;
  now?: () => number;
}

const envInt = (name: string, fallback: number) => {
  const v = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

function defaultGeminiFactory(): GeminiLike | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'vanpack-3d' } } });
}

/** Error carrying a short, safe message for the client. Internal details stay in server logs. */
class PublicError extends Error {
  constructor(public status: number, public publicMessage: string, public code: string, public retryAfterSec?: number) {
    super(publicMessage);
  }
}

export function createApp(opts: AppOptions = {}) {
  const isProd = opts.isProd ?? process.env.NODE_ENV === 'production';
  const getGemini = opts.gemini ?? defaultGeminiFactory;
  const limiter = new RateLimiter(opts.ratePerMinute ?? envInt('RATE_LIMIT_PER_MIN', 10), 60_000, opts.now);
  const cap = new DailyCap(opts.dailyCalls ?? envInt('DAILY_GEMINI_CALLS', 200), opts.now);
  const timeoutMs = opts.timeoutMs ?? envInt('GEMINI_TIMEOUT_MS', 45_000);
  const retryDelayMs = opts.retryDelayMs ?? 1500;
  const generatedRoomCache = new Map<string, { mimeType: string; base64Data: string; theme: string }>();
  const startedAt = Date.now();

  const app = express();
  app.disable('x-powered-by');
  // Render (and most PaaS) put one proxy in front of the app; trust it so req.ip is the real
  // client from X-Forwarded-For, not the proxy. Override with TRUST_PROXY if your setup differs.
  app.set('trust proxy', envInt('TRUST_PROXY', 1));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  // Photos are resized client-side to ≤1600 px JPEG (~0.3–1 MB as base64) and sent one per request.
  app.use('/api', express.json({ limit: '8mb' }));

  /**
   * Gate every Gemini-backed request: key configured → per-IP rate limit → daily cap.
   * `calls` is how many Gemini calls the request may make (reserved against the daily cap).
   */
  function gate(req: Request, calls = 1): GeminiLike {
    const ai = getGemini();
    if (!ai) {
      throw new PublicError(503, "AI features aren't enabled on this server. Demo moves, packing, 3D and costs still work.", 'NOT_CONFIGURED');
    }
    const r = limiter.take(clientKey(req));
    if (!r.allowed) {
      throw new PublicError(429, `Too many AI requests. Please wait ${r.retryAfterSec}s and try again.`, 'RATE_LIMITED', r.retryAfterSec);
    }
    if (!cap.tryUse(calls)) {
      throw new PublicError(503, "Today's AI budget for this demo is used up. Demo moves, packing, 3D and costs still work; try photos again tomorrow.", 'DAILY_CAP');
    }
    return ai;
  }

  /** Retries transient upstream errors (429/503 from Gemini), each attempt bounded by a timeout. */
  async function callGemini<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await withTimeout(fn(), timeoutMs);
      } catch (err: any) {
        const status = err?.status || err?.statusCode || 0;
        const msg = String(err?.message || '');
        const transient = status === 429 || status === 503 || /exhausted|overloaded/i.test(msg);
        if (attempt >= retries || !transient) throw err;
        await new Promise((r) => setTimeout(r, retryDelayMs * 2 ** (attempt - 1)));
      }
    }
  }

  function sendError(res: Response, err: unknown, route: string, fallbackMessage: string) {
    const id = randomUUID().slice(0, 8);
    if (err instanceof PublicError) {
      if (err.retryAfterSec) res.setHeader('Retry-After', String(err.retryAfterSec));
      return res.status(err.status).json({ success: false, error: err.publicMessage, code: err.code });
    }
    const e = err as any;
    console.error(`[${id}] ${route} failed:`, e?.code === 'TIMEOUT' ? 'timeout' : e?.status ?? '', e?.message ?? e);
    const status = e?.code === 'TIMEOUT' ? 504 : 502;
    return res.status(status).json({ success: false, error: `${fallbackMessage} (ref ${id})`, code: e?.code === 'TIMEOUT' ? 'TIMEOUT' : 'UPSTREAM_ERROR' });
  }

  // TEMPORARY (removed after diagnosing Render's proxy chain): shows the shape of the forwarding
  // headers with salted hashes only, never raw IPs.
  const diagSalt = Math.random().toString(36);
  app.get('/health/proxy-diag', (req, res) => {
    const h = (v?: string) => (v ? createHash('sha256').update(diagSalt + v.trim()).digest('hex').slice(0, 8) : null);
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').filter(Boolean);
    res.json({
      xffHashes: xff.map(h),
      reqIp: h(req.ip),
      socket: h(req.socket.remoteAddress),
      cfConnectingIp: h(req.headers['cf-connecting-ip'] as string),
      trueClientIp: h(req.headers['true-client-ip'] as string),
      xRealIp: h(req.headers['x-real-ip'] as string),
    });
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(getGemini()),
      dailyGeminiCallsRemaining: cap.remaining(),
      dailyGeminiCallsLimit: cap.dailyLimit,
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    });
  });

  // -------------------------------------------------------------
  // POST /api/gemini/detect-items: photo → candidate items (strict JSON schema)
  // -------------------------------------------------------------
  app.post('/api/gemini/detect-items', async (req, res) => {
    const { images } = req.body ?? {};
    const invalid = validateImages(images);
    if (invalid) return res.status(400).json({ success: false, error: invalid, code: 'BAD_REQUEST' });

    try {
      const ai = gate(req);
      const prompt = buildDetectionPrompt(images.length);
      const parts: any[] = images.map((img: { mimeType: string; data: string }) => ({
        inlineData: { mimeType: img.mimeType, data: img.data },
      }));
      parts.push({ text: prompt });

      const response = await callGemini(() =>
        ai.models.generateContent({ model: GEMINI_MODEL, contents: { parts }, config: DETECTION_CONFIG })
      );
      let parsed: any;
      try {
        parsed = JSON.parse(response.text || '{"items": []}');
      } catch {
        throw new PublicError(502, 'Gemini returned an unreadable answer. Please retry or add items manually.', 'BAD_MODEL_OUTPUT');
      }
      const items = Array.isArray(parsed?.items) ? parsed.items : [];
      console.log(`[detect-items] ${images.length} image(s) → ${items.length} item(s)`);
      return res.json({
        success: true,
        items,
        ...(isProd ? {} : { telemetry: { model: GEMINI_MODEL, prompt, config: DETECTION_CONFIG, output: parsed } }),
      });
    } catch (err) {
      return sendError(res, err, 'detect-items', 'Could not measure this photo with Gemini. Please retry or add items manually.');
    }
  });

  // -------------------------------------------------------------
  // POST /api/gemini/explain-plan: Dispatcher's Note grounded strictly in verified JSON
  // -------------------------------------------------------------
  app.post('/api/gemini/explain-plan', async (req, res) => {
    const { verifiedJson } = req.body ?? {};
    if (!verifiedJson || typeof verifiedJson !== 'object' || Array.isArray(verifiedJson)) {
      return res.status(400).json({ success: false, error: 'Missing verified packer/verifier JSON payload.', code: 'BAD_REQUEST' });
    }
    const serializedJson = JSON.stringify(verifiedJson, null, 2);
    if (serializedJson.length > 100_000) {
      return res.status(413).json({ success: false, error: 'Plan summary is too large.', code: 'TOO_LARGE' });
    }

    const prompt = `You are the London Removal Dispatcher writing a short handwritten "Dispatcher's Note" on a removal manifest.
Below is the ONLY source of truth — the deterministic packer and verifier output as JSON:

${serializedJson}

STRICT RULES:
1. Write "sentences": exactly 3 short sentences explaining:
   - Sentence 1: Why the recommended van was chosen (mention its price, volume used %, or money saved vs Luton from the JSON).
   - Sentence 2 & 3: Which items were left behind in the smaller failing vans and why (using the leftover items and reasons from the JSON; or if the Small Van already fits everything, state that 0 items were left behind).
2. Write "loading_tips": an array of 2 short, practical loading tips referencing the first/heaviest items and fragile/last items from the JSON loading_sequence.
3. NEVER INVENT, CALCULATE, OR ROUND ANY NUMBERS. Every single number or digit you write in "sentences" or "loading_tips" MUST appear verbatim inside the JSON above. Do not write numbers like "1st", "2nd", "3", or "2" unless that exact number is present in the JSON.`;

    const config = {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sentences: { type: Type.STRING },
          loading_tips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['sentences', 'loading_tips'],
      },
    };

    try {
      const ai = gate(req);
      const response = await callGemini(() => ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt, config }));
      let parsed: any;
      try {
        parsed = JSON.parse(response.text || '{"sentences":"","loading_tips":[]}');
      } catch {
        throw new PublicError(502, 'Gemini returned an unreadable note.', 'BAD_MODEL_OUTPUT');
      }
      return res.json({
        success: true,
        note: {
          sentences: String(parsed.sentences || ''),
          loading_tips: Array.isArray(parsed.loading_tips) ? parsed.loading_tips.slice(0, 2).map(String) : [],
        },
        ...(isProd ? {} : { telemetry: { model: GEMINI_MODEL, prompt, config, output: parsed } }),
      });
    } catch (err) {
      return sendError(res, err, 'explain-plan', "Could not write the Dispatcher's Note with Gemini.");
    }
  });

  // -------------------------------------------------------------
  // POST /api/gemini/voice-step: optional translation + TTS. Never fails: falls back to
  // the English text, which the browser speaks with speechSynthesis.
  // -------------------------------------------------------------
  app.post('/api/gemini/voice-step', async (req, res) => {
    const b = req.body ?? {};
    const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const str = (v: unknown, max: number) => String(v ?? '').slice(0, max);
    const stepNumber = num(b.stepNumber), totalSteps = num(b.totalSteps);
    const w_cm = num(b.w_cm), d_cm = num(b.d_cm), h_cm = num(b.h_cm), weight_kg = num(b.weight_kg);
    const itemName = str(b.itemName, 80), instruction = str(b.instruction, 200);
    const language = (VOICE_LANGUAGES as readonly string[]).includes(b.language) ? (b.language as string) : 'English';

    const baseEnglishText = `Step ${stepNumber} of ${totalSteps}: ${itemName} (${w_cm}×${d_cm}×${h_cm}cm, ${weight_kg}kg). ${instruction}.${
      b.fragile ? ' Handle with care, fragile item.' : ''
    }`;
    const fallback = (reason: string) =>
      res.json({ success: true, spokenText: baseEnglishText, audioBase64: null, mimeType: 'audio/wav', fallbackReason: reason });

    let ai: GeminiLike;
    try {
      ai = gate(req, language !== 'English' ? 2 : 1);
    } catch (err) {
      return fallback(err instanceof PublicError ? err.code : 'UNAVAILABLE');
    }

    let spokenText = baseEnglishText;
    if (language !== 'English') {
      const translatePrompt = `Translate this moving-day loading instruction into ${language}.
CRITICAL RULE: Keep all numbers (${stepNumber}, ${totalSteps}, ${w_cm}, ${d_cm}, ${h_cm}, ${weight_kg}) and units (cm, kg) EXACTLY as digits copied from the source text. Never alter or guess any numbers.
Return ONLY the translated spoken sentence.

Source text:
${baseEnglishText}`;

      try {
        const transRes = await callGemini(
          () => ai.models.generateContent({ model: GEMINI_MODEL, contents: translatePrompt, config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }),
          2
        );
        if (transRes.text && transRes.text.trim()) spokenText = transRes.text.trim().slice(0, 600);
      } catch (e: any) {
        console.warn('[voice-step] translation fallback:', e?.message);
      }
    }

    let audioBase64: string | null = null;
    try {
      const ttsResponse = await callGemini(
        () =>
          ai.models.generateContent({
            model: GEMINI_TTS_MODEL,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: spokenText,
                    speechMetadata: { style: 'Calm, clear, reassuring London removal foreman guiding helpers step by step' },
                  } as any,
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
            },
          }),
        2
      );
      audioBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
    } catch (e: any) {
      console.warn('[voice-step] TTS fallback to browser speech:', e?.message);
    }

    return res.json({
      success: true,
      spokenText,
      audioBase64,
      mimeType: 'audio/wav',
      ...(isProd ? {} : { telemetry: { translationModel: language !== 'English' ? GEMINI_MODEL : 'deterministic-code', ttsModel: GEMINI_TTS_MODEL, language, spokenText, hasAudioWav: Boolean(audioBase64) } }),
    });
  });

  // -------------------------------------------------------------
  // POST /api/gemini/generate-room: sample room photo (cached per theme). Never fails: the
  // client falls back to a built-in sample photo when success is false.
  // -------------------------------------------------------------
  app.post('/api/gemini/generate-room', async (req, res) => {
    const requested = req.body?.theme;
    const theme = (SAMPLE_ROOM_THEMES as readonly string[]).includes(requested)
      ? (requested as string)
      : SAMPLE_ROOM_THEMES[Math.floor(Math.random() * SAMPLE_ROOM_THEMES.length)];

    const cached = generatedRoomCache.get(theme);
    if (cached) return res.json({ success: true, cached: true, theme, mimeType: cached.mimeType, base64Data: cached.base64Data });

    const prompt = `A realistic wide-angle photograph of a London rented ${theme} ready to move house, showing a full standard UK interior door frame (~200cm high) for scale, clear furniture, cardboard moving boxes, and household belongings on the floor, natural daylight, crisp documentary interior photography.`;

    try {
      const ai = gate(req);
      const response = await callGemini(
        () =>
          ai.models.generateContent({
            model: GEMINI_IMAGE_MODEL,
            contents: { parts: [{ text: prompt }] },
            config: { imageConfig: { aspectRatio: '4:3', imageSize: '1K' } },
          }),
        2
      );
      const part = (response.candidates?.[0]?.content?.parts || []).find((p: any) => p.inlineData?.data);
      if (!part?.inlineData?.data) return res.json({ success: false, theme, fallbackReason: 'NO_IMAGE' });
      const entry = { mimeType: part.inlineData.mimeType || 'image/png', base64Data: part.inlineData.data, theme };
      generatedRoomCache.set(theme, entry);
      return res.json({ success: true, cached: false, ...entry });
    } catch (err) {
      if (!(err instanceof PublicError)) console.warn('[generate-room] fallback:', (err as any)?.message);
      return res.json({ success: false, theme, fallbackReason: err instanceof PublicError ? err.code : 'UNAVAILABLE' });
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ success: false, error: 'Not found.', code: 'NOT_FOUND' }));

  // Body-parser errors (oversized or malformed JSON) → short JSON errors, never stack traces.
  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ success: false, error: 'That upload is too large (max 8 MB per request). Try a smaller photo or fewer photos at once.', code: 'TOO_LARGE' });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, error: 'Request body is not valid JSON.', code: 'BAD_REQUEST' });
    }
    console.error('[server] unhandled error:', err?.message ?? err);
    return res.status(500).json({ success: false, error: 'Something went wrong.', code: 'INTERNAL' });
  });

  return app;
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const PORT = envInt('PORT', 3000);
  const app = createApp({ isProd });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve(__dirname, 'dist');
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[VanPack 3D] http://0.0.0.0:${PORT} · ${isProd ? 'production' : 'development'} · Gemini ${process.env.GEMINI_API_KEY ? 'configured' : 'not configured (demo mode)'}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('[VanPack 3D] fatal start error:', err);
    process.exit(1);
  });
}
