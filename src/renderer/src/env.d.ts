/// <reference types="vite/client" />

import type { CraftCutBridge } from '../../preload/index'

declare global {
  interface Window {
    craftcut: CraftCutBridge
  }
}

export {}
