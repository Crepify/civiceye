/// <reference types="vite/client" />

/**
 * PUBLIC build-time variables only.
 *
 * Everything prefixed `VITE_` is inlined into the JavaScript bundle that every
 * visitor downloads. Only list values here that are safe to publish (URLs,
 * feature flags, publishable/anon keys that are locked down elsewhere).
 * Private keys (Roboflow, Hugging Face, OpenRouter, SMTP, webhook secrets,
 * Supabase service_role…) must live in server env vars WITHOUT the prefix
 * and be used from /api/* or the Cloudflare Worker.
 *
 * `scripts/check-bundle-secrets.mjs` fails the build if a secret leaks.
 */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  /** Public by design — safe only with RLS on every table. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Public by design — restrict by HTTP referrer + API in Google Cloud. */
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
  readonly VITE_APP_URL?: string;
  readonly VITE_AUTHORITIES?: string;
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_EMAILJS_SERVICE_ID?: string;
  readonly VITE_EMAILJS_TEMPLATE_ID?: string;
  /** EmailJS "public key" — publishable; restrict allowed origins in EmailJS. */
  readonly VITE_EMAILJS_PUBLIC_KEY?: string;
  readonly VITE_ROBOFLOW_ENABLED?: string;
  readonly VITE_ROBOFLOW_PROXY_URL?: string;
  readonly VITE_ROBOFLOW_WORKSPACE?: string;
  readonly VITE_ROBOFLOW_WORKFLOW_ID?: string;
  readonly VITE_ROBOFLOW_MODEL?: string;
  readonly VITE_HF_ENABLED?: string;
  readonly VITE_HF_MODEL?: string;
  readonly VITE_AI_ONDEVICE?: string;
  readonly VITE_ONDEVICE_MODEL?: string;
  readonly VITE_ONDEVICE_YOLO_URL?: string;
  readonly VITE_ONDEVICE_YOLO_LABELS?: string;
  readonly VITE_ONDEVICE_YOLO_SIZE?: string;
  readonly VITE_ONDEVICE_YOLO_CONF?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
