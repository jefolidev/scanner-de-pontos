import React from 'react'
import ReactDOM from 'react-dom/client'
import { isTauri } from '@tauri-apps/api/core'
import { appLocalDataDir, join, resolveResource } from '@tauri-apps/api/path'
import { Command } from '@tauri-apps/plugin-shell'
import type { Child } from '@tauri-apps/plugin-shell'
import { BrowserRouter } from 'react-router-dom'
import App from './app'
import './styles/index.css'

const root = ReactDOM.createRoot(document.getElementById('root')!)
let backendChild: Child | null = null

function renderApp() {
  root.render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>,
  )
}

async function waitForBackend() {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch('http://127.0.0.1:8002/api/health')
      if (response.ok) return
    } catch {
      // The local sidecar is still starting.
    }
    await new Promise((resolve) => window.setTimeout(resolve, 250))
  }
  throw new Error('O backend local não respondeu dentro do prazo.')
}

async function startDesktopBackend() {
  const scannerRoot = await resolveResource('scanner_core')
  const templateDirectory = await join(await appLocalDataDir(), 'saved-blank-templates')
  const command = Command.sidecar('binaries/scitus-backend', ['--port', '8002'], {
    env: {
      SCITUS_READER_ROOT: scannerRoot,
      SCITUS_TEMPLATE_DIR: templateDirectory,
    },
  })

  command.stdout.on('data', () => undefined)
  command.stderr.on('data', () => undefined)
  backendChild = await command.spawn()
  window.addEventListener(
    'beforeunload',
    () => {
      void backendChild?.kill()
    },
    { once: true },
  )
  await waitForBackend()
}

root.render(
  <div className='desktop-startup' role='status'>
    Inicializando o scanner local…
  </div>,
)

if (isTauri()) {
  void startDesktopBackend()
    .then(renderApp)
    .catch(() => {
      root.render(
        <div className='desktop-startup desktop-startup-error' role='alert'>
          Não foi possível iniciar o scanner local. Feche o aplicativo e tente novamente.
        </div>,
      )
      void backendChild?.kill()
    })
} else {
  renderApp()
}
