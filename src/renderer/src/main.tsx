import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

// Electron + Chromium treat a dropped file on the page as a navigation, which
// wipes the whole renderer. Guard every drag/drop globally so only our own
// drop zones (which call preventDefault and read the File list) handle files.
for (const type of ['dragover', 'dragenter', 'drop'] as const) {
  window.addEventListener(
    type,
    (e: DragEvent) => {
      const target = e.target as HTMLElement | null
      const insideZone = !!target?.closest('[data-dropzone]')
      if (!insideZone) e.preventDefault()
      if (type === 'dragover') {
        if (e.dataTransfer) e.dataTransfer.dropEffect = insideZone ? 'copy' : 'none'
      }
    },
    { capture: true }
  )
}

const el = document.getElementById('root')
if (el) createRoot(el).render(<React.StrictMode><App /></React.StrictMode>)

// Development-only handle so automation (and the console) can seed a project.
if (import.meta.env.DEV) {
  ;(window as Window & { __studio?: unknown }).__studio = (await import('./store')).useStudio
}
