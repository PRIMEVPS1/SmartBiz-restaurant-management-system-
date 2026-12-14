// src/main.jsx
import { showCrash } from './lib/crashScreen'
import { Component, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './lib/theme'
import './lib/dragReport'
import App from './App'
import './index.css'

class Boundary extends Component {
  state = { err: null }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) { showCrash(err?.message || 'Render error', (err?.stack || '') + '\n' + (info?.componentStack || '')) }
  render() { return this.state.err ? null : this.props.children }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </StrictMode>
)
