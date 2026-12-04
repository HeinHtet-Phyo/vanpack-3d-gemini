/**
 * @license
 * SPDX-License-Identifier: MIT
 */

/**
 * Centralized Gemini configuration for VanPack 3D.
 * All references to model names and thinking levels originate from this single file.
 */
export const GEMINI_CONFIG = {
  /**
   * Default model for photo vision analysis, translation and the Dispatcher's Note. The server
   * can override it with the GEMINI_MODEL env var. The hackathon build used gemini-4-argon,
   * which Google no longer offers to new API keys; gemini-3.8-flash is available on the free tier.
   */
  MODEL_NAME: 'gemini-3.8-flash',
  /** The model used for generating sample London rented rooms */
  IMAGE_MODEL_NAME: 'gemini-nano-banana-2.1',
  /** The model used for Moving-Day Voice Mode text-to-speech */
  TTS_MODEL_NAME: 'gemini-3.8-flash-tts',
  /** The thinking level parameter for balanced reasoning */
  THINKING_LEVEL: 'medium',
  /** Maximum retry attempts for transient server errors (429 / 503) */
  MAX_RETRIES: 3,
  /** Initial delay for exponential backoff in milliseconds */
  INITIAL_RETRY_DELAY_MS: 1500,
  /** Client-facing endpoints for server-side proxy */
  ENDPOINTS: {
    DETECT_ITEMS: '/api/gemini/detect-items',
    GENERATE_ROOM: '/api/gemini/generate-room',
    EXPLAIN_PLAN: '/api/gemini/explain-plan',
    VOICE_STEP: '/api/gemini/voice-step',
  },
} as const;

/** True in `vite build` output. False in dev, in tests and on the server (tsx). */
const IS_PRODUCTION_BUILD = Boolean((import.meta as any).env?.PROD);

/**
 * Structured client-side telemetry logger for Gemini interactions.
 * Logs prompt, model configuration, and response output to the browser console in development only.
 *
 * @param action - Descriptive label for the call (e.g. 'Photo Item Detection')
 * @param payload - Request data or prompt summary
 * @param result - Response data or error
 */
export function logGeminiTelemetry(action: string, payload: any, result: any) {
  // Development aid only: production builds never print prompts or model output to the console.
  if (IS_PRODUCTION_BUILD) return;
  if (typeof console !== 'undefined' && console.groupCollapsed) {
    console.groupCollapsed(`[VanPack 3D Telemetry] Gemini: ${action}`);
    console.log('Primary Model:', GEMINI_CONFIG.MODEL_NAME);
    console.log('TTS Model:', GEMINI_CONFIG.TTS_MODEL_NAME);
    console.log('Thinking Level:', GEMINI_CONFIG.THINKING_LEVEL);
    console.log('Request Payload / Prompt:', payload);
    console.log('Response / Output:', result);
    console.groupEnd();
  } else {
    console.log(`[Gemini Telemetry: ${action}]`, { payload, result });
  }
}
