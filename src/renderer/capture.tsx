import './lib/bridge'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'
import { AppMotion } from './components/AppMotion'
import { startClock } from './stores/clockStore'
import { startMotion, useMotionStore } from './stores/motionStore'
import { CaptureBox } from './views/capture/CaptureBox'
import { listenForShow, useShowStore } from './views/capture/showStore'

/**
 * The quick-capture window's entry (ARCHITECTURE §2, UI_SPEC §5c). It shares the preload, API
 * and styles with the main window but loads only the capture box.
 */
listenForShow()
startClock()
startMotion()
// The window lives on hidden, so it reads reduce motion again each time it shows.
useShowStore.subscribe(() => void useMotionStore.getState().load())

const root = document.getElementById('root')
if (!root) throw new Error('#root is missing from capture.html')

createRoot(root).render(
  <StrictMode>
    <AppMotion>
      <CaptureBox />
    </AppMotion>
  </StrictMode>,
)
