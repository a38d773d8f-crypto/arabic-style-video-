/**
 * Free-only service policy for Animation AI Studio.
 *
 * Remote providers are opt-in only after the operator verifies that the
 * account/API key is on a no-billing free tier. The app never changes plans.
 */
export const FREE_ONLY_MODE = true as const;

export const freeServices = {
  gemini: {
    name: "Google AI Studio / Gemini API",
    category: "text",
    remote: true,
    defaultEnabled: false,
    endpoint: "https://generativelanguage.googleapis.com",
    requiresFreeTierConfirmation: true,
  },
  pexels: {
    name: "Pexels API",
    category: "stock-media",
    remote: true,
    defaultEnabled: false,
    endpoint: "https://api.pexels.com",
    requiresFreeTierConfirmation: true,
  },
  comfyui: {
    name: "ComfyUI",
    category: "image",
    remote: false,
    defaultEnabled: false,
    endpoint: "http://127.0.0.1:8188",
  },
  piper: {
    name: "Piper (local Arabic voice model)",
    category: "speech",
    remote: false,
    defaultEnabled: false,
  },
  ffmpeg: {
    name: "FFmpeg",
    category: "video",
    remote: false,
    defaultEnabled: true,
  },
} as const;
