import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4181'
export default defineConfig({
  testDir:'./tests',
  testMatch:'**/offline.spec.ts',
  use:{
    baseURL, viewport:{width:844,height:390}, hasTouch:true, isMobile:true,
    launchOptions:{ executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args:['--disable-dev-shm-usage'] },
  },
  webServer:{
    command:'npx vite preview client --outDir ../android/build/assets/game --port 4181 --host 127.0.0.1 --strictPort',
    url:baseURL, timeout:15000,
  },
})
