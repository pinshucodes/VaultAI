import pkg from '../apps/extension/node_modules/@playwright/test/index.js';
const { chromium } = pkg;

const VIEWPORTS = [
  { name: 'Mobile Mini (iPhone SE / Fold)', width: 320, height: 568 },
  { name: 'Mobile Standard (iPhone 8/SE2)', width: 375, height: 667 },
  { name: 'Mobile Modern (iPhone 14/15)', width: 390, height: 844 },
  { name: 'Mobile Large (Pro Max / Pixel)', width: 430, height: 932 },
  { name: 'Tablet Portrait (iPad Mini / Air)', width: 768, height: 1024 },
  { name: 'Tablet Landscape / Netbook', width: 1024, height: 768 },
  { name: 'Laptop Display', width: 1280, height: 800 },
  { name: 'Desktop Standard (1080p)', width: 1440, height: 900 },
  { name: 'Ultrawide High-Res (1080p FHD)', width: 1920, height: 1080 },
];

const PORT = process.env.PORT || 3000;

async function runAudit() {
  console.log(`🚀 Starting Automated Multi-Device Responsiveness & UI/UX Audit on port ${PORT}...`);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = [];
  let totalErrors = 0;

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    const page = await context.newPage();

    try {
      await page.goto(`http://localhost:${PORT}`, { waitUntil: 'networkidle' });

      // 1. Check for horizontal overflow
      const overflow = await page.evaluate(() => {
        const docWidth = document.documentElement.offsetWidth;
        const scrollWidth = document.documentElement.scrollWidth;
        const bodyScrollWidth = document.body.scrollWidth;
        const windowWidth = window.innerWidth;
        const hasOverflow = scrollWidth > windowWidth || bodyScrollWidth > windowWidth;
        return {
          windowWidth,
          docWidth,
          scrollWidth,
          bodyScrollWidth,
          hasOverflow,
        };
      });

      // 2. Check if destination / URL bar in Hero is visible, fluid and not overflowing
      const heroUrlBar = await page.evaluate(() => {
        const bar = document.querySelector('span.font-mono.truncate');
        if (!bar) return { found: false };
        const rect = bar.getBoundingClientRect();
        return {
          found: true,
          text: bar.textContent,
          width: rect.width,
          visible: rect.width > 0 && rect.height > 0,
        };
      });

      // 3. Check Navbar visibility & Mobile menu interaction
      let navStatus = 'ok';
      if (vp.width < 1024) {
        // Mobile / tablet: hamburger must be visible
        const hamburger = await page.$('button[aria-label="Toggle menu"]');
        const isHamburgerVisible = hamburger ? await hamburger.isVisible() : false;
        if (!isHamburgerVisible) {
          navStatus = 'Hamburger button not visible on < 1024px viewport';
          totalErrors++;
        } else {
          // Test clicking hamburger menu
          await hamburger.click();
          await page.waitForTimeout(200);
          const menuOpen = await page.$('div.lg\\:hidden');
          const isDrawerVisible = menuOpen ? await menuOpen.isVisible() : false;
          if (!isDrawerVisible) {
            navStatus = 'Mobile menu drawer failed to open';
            totalErrors++;
          }
          // Close it again
          await hamburger.click();
          await page.waitForTimeout(200);
        }
      } else {
        // Desktop: desktop links must be visible
        const desktopNav = await page.$('nav.hidden.lg\\:flex');
        const isDesktopVisible = desktopNav ? await desktopNav.isVisible() : false;
        if (!isDesktopVisible) {
          navStatus = 'Desktop navbar links not visible on >= 1024px';
          totalErrors++;
        }
      }

      // 4. Test interactive elements & KaTeX tab overflow
      const quickSaveBtn = await page.$('button:has-text("Test 1-Click Save")');
      const isQuickSaveVisible = quickSaveBtn ? await quickSaveBtn.isVisible() : false;

      // Switch to KaTeX export tab in simulator and check overflow
      const katexTabBtn = await page.$('button:has-text("Styled KaTeX PDF")');
      if (katexTabBtn) {
        await katexTabBtn.click();
        await page.waitForTimeout(100);
      }

      const postKatexOverflow = await page.evaluate(() => {
        const scrollWidth = document.documentElement.scrollWidth;
        const windowWidth = window.innerWidth;
        return scrollWidth > windowWidth;
      });

      // Test Pricing Section Billing Switcher
      const pricingSwitcher = await page.$('button:has-text("Lifetime Deal")');
      const isPricingVisible = pricingSwitcher ? await pricingSwitcher.isVisible() : false;

      // Status evaluation
      const passed =
        !overflow.hasOverflow &&
        !postKatexOverflow &&
        heroUrlBar.found &&
        navStatus === 'ok';
      if (!passed) totalErrors++;

      results.push({
        viewport: `${vp.name} (${vp.width}x${vp.height})`,
        overflow: overflow.hasOverflow || postKatexOverflow
          ? `FAIL: overflow detected`
          : 'PASS: Zero overflow',
        heroUrlBar: heroUrlBar.found ? `PASS (${Math.round(heroUrlBar.width)}px)` : 'FAIL: URL bar not found',
        nav: navStatus === 'ok' ? 'PASS' : `FAIL: ${navStatus}`,
        interactiveElements: isQuickSaveVisible && isPricingVisible ? 'PASS' : 'WARN: Elements not fully visible',
        verdict: passed ? 'PASSED ✅' : 'FAILED ❌',
      });
    } catch (err) {
      totalErrors++;
      results.push({
        viewport: `${vp.name} (${vp.width}x${vp.height})`,
        error: err.message,
        verdict: 'ERROR ❌',
      });
    } finally {
      await context.close();
    }
  }

  await browser.close();

  console.table(results);
  console.log(`\nAudit completed: ${results.length - totalErrors}/${results.length} viewports passed cleanly.`);
  if (totalErrors > 0) {
    process.exit(1);
  }
}

runAudit().catch((err) => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
