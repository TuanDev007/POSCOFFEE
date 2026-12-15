import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/index.css'
import App from '../src/App.jsx'
import { useAuthStore } from '../src/store/authStore.js'
import { localizeValidation } from '../src/utils/validation.js'
import { demoOrder, demoUser } from './demoApi.js'
import PreviewBar from './PreviewBar.jsx'
import './theme.css'
import './screens.css'

const guest = ['/login', '/signup'].includes(location.pathname)
useAuthStore.setState({ user: guest ? null : demoUser, accessToken: null, _hydrated: true })

// Enter through the same order-loading path as the order history screen.
if (location.pathname === '/' || location.pathname === '/pos') {
  sessionStorage.setItem('pos-active-tab', 'order')
  history.replaceState({ usr: { loadOrder: demoOrder } }, '', '/pos')
}

const root = document.getElementById('root')
root.addEventListener('invalid', localizeValidation, true)
createRoot(document.getElementById('preview-tools')).render(<PreviewBar />)
createRoot(root).render(<StrictMode><App /></StrictMode>)
