import '@fontsource/familjen-grotesk/latin-600.css'
import '@fontsource/familjen-grotesk/latin-700.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-ext-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-ext-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans/latin-ext-600.css'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'

// Keeps a copy of the site's files, so the page also opens without a connection. Without it everything else still works.
if (import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {})

export default mount(App, { target: document.getElementById('app')! })
