import { createRoot } from 'react-dom/client'
import App from './App'
import { localAdapter } from './services/localAdapter'
import './style.css'
createRoot(document.getElementById('root')!).render(<App storage={localAdapter} />)
