import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function sitemap(): Plugin {
  let trialEnabled = false
  return {
    name: 'vetly-sitemap',
    apply: 'build',
    configResolved({ env }) {
      trialEnabled = env.VITE_TRIAL_SIGNUP_ENABLED === 'true'
    },
    generateBundle() {
      const template = readFileSync(new URL('./sitemap.xml', import.meta.url), 'utf8')
      const trialEntry = /  <!-- trial-signup -->\r?\n([\s\S]*?)  <!-- \/trial-signup -->\r?\n/
      if (!trialEntry.test(template)) throw new Error('Missing trial signup section in sitemap.xml')
      const source = template.replace(trialEntry, trialEnabled ? '$1' : '')
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), sitemap()],
})
