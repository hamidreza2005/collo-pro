/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin for a split deployment. Empty means same origin. */
  readonly VITE_API_URL?: string;
}
