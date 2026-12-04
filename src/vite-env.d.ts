/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_ATLAS_CYCLE_MINUTES?: string;
  readonly VITE_SIM_FEE_RATE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}