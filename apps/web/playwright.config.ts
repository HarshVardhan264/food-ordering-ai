import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./e2e',testMatch:'*.spec.ts',workers:1,timeout:90000,expect:{timeout:12000},
  use:{baseURL:'http://127.0.0.1:5199',headless:true,actionTimeout:15000,launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)}},
  webServer:{command:'npx tsx e2e/harness.ts',url:'http://127.0.0.1:5199',timeout:120000,reuseExistingServer:false},
});
