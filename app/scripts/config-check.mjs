import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await page.locator('.config-head-main').click();
await page.waitForTimeout(200);
await page.locator('.config-item').first().locator('.config-item-actions button').first().click();
await page.waitForTimeout(300);
const info = await page.evaluate(() => {
  const li = document.querySelector('.config-item--editing');
  const btn = document.querySelector('.config-edit-actions button');
  const grid = document.querySelector('.config-edit-grid');
  return {
    li: li?.getBoundingClientRect().toJSON(),
    btn: btn?.getBoundingClientRect().toJSON(),
    grid: grid?.getBoundingClientRect().toJSON(),
    display: li ? getComputedStyle(li).display : null,
  };
});
console.log(JSON.stringify(info, null, 2));
await page.locator('.config-edit-actions button').first().click();
await page.waitForTimeout(200);
console.log('after save first key', await page.locator('.config-item').first().locator('.config-item-key code').innerText());
console.log('errors', errors);
await browser.close();
