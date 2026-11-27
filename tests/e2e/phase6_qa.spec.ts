import { test, expect, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

function attachNetworkAndErrorGuards(page: Page, allowedExternalHostPattern?: RegExp) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const unexpectedExternalRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (
      url.startsWith('http://127.0.0.1:4173') ||
      url.startsWith('http://localhost:4173') ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      url.startsWith('ws:')
    ) {
      return;
    }
    if (allowedExternalHostPattern && allowedExternalHostPattern.test(url)) {
      return;
    }
    unexpectedExternalRequests.push(url);
  });

  return {
    getUnexpectedRequests: () => [...unexpectedExternalRequests],
    assertClean() {
      expect(
        unexpectedExternalRequests,
        `Unexpected external requests: ${unexpectedExternalRequests.join(', ')}`,
      ).toEqual([]);
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    },
  };
}

async function dismissWelcomeToastIfPresent(page: Page) {
  const closeBtn = page.locator('[data-testid="toasts-overlay"] .cel-toast-item button').first();
  if (await closeBtn.isVisible().catch(() => false)) {
    await closeBtn.click();
  }
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  const gapTolerance = 1;
  return !(
    a.x + a.width <= b.x + gapTolerance ||
    b.x + b.width <= a.x + gapTolerance ||
    a.y + a.height <= b.y + gapTolerance ||
    b.y + b.height <= a.y + gapTolerance
  );
}

async function mockOpenMeteoWeather(page: Page) {
  await page.route('https://api.open-meteo.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        current: {
          time: '2026-11-27T15:00',
          temperature_2m: 31.2,
          relative_humidity_2m: 58,
          apparent_temperature: 33.8,
          is_day: 1,
          weather_code: 1,
          wind_speed_10m: 12.4,
        },
        hourly: {
          time: [
            '2026-11-27T15:00',
            '2026-11-27T18:00',
            '2026-11-27T21:00',
            '2026-11-28T00:00',
            '2026-11-28T03:00',
            '2026-11-28T06:00',
          ],
          weather_code: [1, 2, 3, 0, 0, 1],
          temperature_2m: [31, 28, 25, 24, 23, 25],
          precipitation_probability: [10, 15, 20, 5, 5, 10],
        },
        daily: {
          time: ['2026-11-27', '2026-11-28'],
          weather_code: [1, 0],
          temperature_2m_max: [32, 33],
          temperature_2m_min: [23, 24],
          sunrise: ['2026-11-27T06:14', '2026-11-28T06:14'],
          sunset: ['2026-11-27T17:48', '2026-11-28T17:48'],
        },
      }),
    });
  });
}

test.describe('Phase 6 QA, Live Zen Browser & Parity (1920x1080)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1080p', 'Desktop 1080p suite only');
  });

  test('Boot network isolation, LeftBar/frame coordinates, and pixelmatch shell chrome stability', async ({
    page,
  }) => {
    const guards = attachNetworkAndErrorGuards(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    // Wait for wallpaper & shell chrome to settle
    await expect(page.getByRole('complementary', { name: 'Caelestia Status Bar' })).toBeVisible();
    await expect(page.locator('[data-testid="wallpaper-video"]')).toBeVisible();
    await page.waitForTimeout(300);

    // Verify 60px LeftBar + 10px GooeyFrame cutout geometry matches desktop-empty.jpg
    const layoutMetrics = await page.evaluate(() => {
      const bar = document.querySelector('[aria-label="Caelestia Status Bar"]') as HTMLElement | null;
      const ws1 = document.querySelector('[aria-label="Workspace 1"]') as HTMLElement | null;
      const clock = document.querySelector('[aria-label*="open dashboard"]') as HTMLElement | null;
      const power = document.querySelector('[aria-label="Power & Session Menu"]') as HTMLElement | null;
      const cutout = document.querySelector('[data-testid="gooey-frame-border"]') as HTMLElement | null;
      const video = document.querySelector('[data-testid="wallpaper-video"]') as HTMLElement | null;
      return {
        barRect: bar?.getBoundingClientRect().toJSON(),
        ws1Rect: ws1?.getBoundingClientRect().toJSON(),
        clockRect: clock?.getBoundingClientRect().toJSON(),
        powerRect: power?.getBoundingClientRect().toJSON(),
        cutoutRect: cutout?.getBoundingClientRect().toJSON(),
        videoRect: video?.getBoundingClientRect().toJSON(),
      };
    });

    expect(layoutMetrics.barRect?.width).toBe(60);
    expect(layoutMetrics.barRect?.height).toBe(1080);
    expect(layoutMetrics.ws1Rect?.top ?? 0).toBeLessThan(120);
    expect(layoutMetrics.clockRect?.top ?? 0).toBeGreaterThan(750);
    expect(layoutMetrics.powerRect?.bottom ?? 0).toBeGreaterThan(1040);
    expect(layoutMetrics.cutoutRect?.left).toBe(60);
    expect(layoutMetrics.cutoutRect?.top).toBe(10);
    expect(layoutMetrics.cutoutRect?.right).toBe(1910);
    expect(layoutMetrics.cutoutRect?.bottom).toBe(1070);
    expect(layoutMetrics.videoRect?.width).toBe(1920);
    expect(layoutMetrics.videoRect?.height).toBe(1080);

    // Structural chrome pixelmatch check (two clean empty-WS1 renders masked to LeftBar + 10px frame)
    const pngBufA = await page.screenshot({ fullPage: false });
    await page.waitForTimeout(150);
    const pngBufB = await page.screenshot({ fullPage: false });

    const imgA = PNG.sync.read(pngBufA);
    const imgB = PNG.sync.read(pngBufB);
    expect(imgA.width).toBe(1920);
    expect(imgA.height).toBe(1080);

    // Mask out dynamic inner wallpaper interior (x 62..1908, y 12..1068) and minute clock digits
    const maskDynamicRegions = (png: PNG) => {
      for (let y = 0; y < png.height; y++) {
        for (let x = 0; x < png.width; x++) {
          const inInnerWallpaper = x >= 62 && x < 1908 && y >= 12 && y < 1068;
          const inClockRegion = x < 60 && y >= 815 && y <= 885;
          if (inInnerWallpaper || inClockRegion) {
            const idx = (y * png.width + x) * 4;
            png.data[idx] = 0;
            png.data[idx + 1] = 0;
            png.data[idx + 2] = 0;
            png.data[idx + 3] = 255;
          }
        }
      }
    };
    maskDynamicRegions(imgA);
    maskDynamicRegions(imgB);

    const diffPixels = pixelmatch(imgA.data, imgB.data, undefined, imgA.width, imgA.height, {
      threshold: 0.1,
    });
    const chromePixelBudget = 1920 * 1080 - (1908 - 62) * (1068 - 12);
    expect(diffPixels / chromePixelBudget).toBeLessThan(0.005);

    // Switch to WS 2 pre-staged Zen Browser — still ZERO external requests on offline boot!
    await page.keyboard.press('Alt+2');
    await expect(page.locator('[data-testid="projects-app"]')).toBeVisible();
    await expect(page.locator('[data-testid="zen-view-home"]')).toBeVisible();
    expect(guards.getUnexpectedRequests()).toEqual([]);

    guards.assertClean();
  });

  test('Zen Live Browser: bookmarks bar, offline-mocked live iframes, live/snapshot toggle, persistence, GitHub guard & Inception Guard', async ({
    page,
  }, testInfo) => {
    const allowedLiveMocks = /^https:\/\/(links|paste|desktop)?\.?himanshugunwant\.com/;
    const guards = attachNetworkAndErrorGuards(page, allowedLiveMocks);

    // Intercept Himanshu domains offline-deterministically so live <iframe> loads cleanly without network
    await page.route(allowedLiveMocks, async (route) => {
      const reqUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><body><h1>Mocked Live Site: ${reqUrl}</h1></body></html>`,
      });
    });

    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);
    await page.keyboard.press('Alt+2');

    const zen = page.locator('[data-testid="projects-app"]');
    await expect(zen).toBeVisible();
    await expect(page.locator('[data-testid="zen-bookmarks-bar"]')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: testInfo.outputPath('phase6-zen-bookmarks.png') });

    // Click links.himanshugunwant.com bookmark -> live iframe
    await page.locator('[data-testid="zen-bookmark-bm-links"]').click();
    const iframe = page.locator('[data-testid="zen-live-iframe"]');
    await expect(iframe).toBeVisible();
    await expect(iframe).toHaveAttribute('src', 'https://links.himanshugunwant.com');

    // Click himanshugunwant.com bookmark -> live iframe
    await page.locator('[data-testid="zen-bookmark-bm-home"]').click();
    await expect(iframe).toHaveAttribute('src', 'https://himanshugunwant.com');

    // Toggle Live <-> Snapshot
    const modeToggle = page.locator('[data-testid="zen-mode-toggle"]');
    await expect(modeToggle).toHaveAttribute('data-live', 'true');
    await modeToggle.click();
    await expect(iframe).toHaveCount(0);
    await expect(page.locator('[data-testid="zen-view-home"]')).toBeVisible();
    await modeToggle.click();
    await expect(iframe).toBeVisible();

    // New Tab (about:home) — balanced 3x2 speed dial + unbroken Home tab label
    await page.locator('[data-testid="zen-new-tab"]').click();
    await expect(page.locator('[data-testid="zen-view-newtab"]')).toBeVisible();
    const omnibox = page.getByLabel('Browser address bar');
    await expect(omnibox).toHaveValue('about:home');

    const zenLayout = await page.evaluate(() => {
      const homeLabel = document.querySelector('[data-testid="zen-tab-home"] .zen-tab-label') as HTMLElement | null;
      const dialTiles = Array.from(document.querySelectorAll('.zen-dial-grid .zen-dial-tile')) as HTMLElement[];
      const topRows = dialTiles.map((el) => Math.round(el.getBoundingClientRect().top));
      const uniqueRows = Array.from(new Set(topRows));
      const dialTitles = Array.from(document.querySelectorAll('.zen-dial-grid .zen-dial-title, .zen-dial-grid .zen-dial-tile > div:nth-child(2)')) as HTMLElement[];
      return {
        homeText: homeLabel?.textContent?.trim() ?? '',
        homeTruncated: homeLabel ? homeLabel.scrollWidth > homeLabel.clientWidth + 1 : true,
        tileCount: dialTiles.length,
        rowCount: uniqueRows.length,
        wrappedTitles: dialTitles.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      };
    });
    expect(zenLayout.homeText).toBe('Home');
    expect(zenLayout.homeTruncated).toBe(false);
    expect(zenLayout.tileCount).toBe(6);
    expect(zenLayout.rowCount).toBe(2);
    expect(zenLayout.wrappedTitles).toEqual([]);

    // Custom bookmark save + page reload persistence
    await omnibox.fill('https://paste.himanshugunwant.com/qa-demo');
    await omnibox.press('Enter');
    const bmToggle = page.locator('[data-testid="zen-bookmark-toggle"]');
    await expect(bmToggle).toHaveAttribute('data-active', 'false');
    await bmToggle.click();
    await expect(bmToggle).toHaveAttribute('data-active', 'true');

    await page.reload();
    await dismissWelcomeToastIfPresent(page);
    await page.keyboard.press('Alt+2');
    await expect(page.locator('[data-testid="zen-bookmarks-bar"]')).toContainText(
      'paste.himanshugunwant.com',
    );
    const removeCustomBtn = page.getByRole('button', { name: /Remove bookmark/i }).first();
    await removeCustomBtn.click();

    // GitHub frame-block security notice + cached GitHub explorer
    await page.locator('[data-testid="zen-bookmark-bm-github"]').click();
    await expect(page.locator('[data-testid="zen-frame-blocked-notice"]')).toContainText(
      'X-Frame-Options / CSP: frame-ancestors',
    );
    await expect(page.locator('[data-testid="zen-view-github"]')).toContainText('himanshu-gunwant');

    // Self-recursion Inception Guard
    await omnibox.fill('desktop.himanshugunwant.com');
    await omnibox.press('Enter');
    await expect(page.locator('[data-testid="zen-inception-guard"]')).toContainText(
      'Inception Guard — CachyOS Desktop already running',
    );

    const allZenText = await zen.innerText();
    expect(allZenText).not.toMatch(/\b(resume|résumé|curriculum vitae|cv)\b/i);

    guards.assertClean();
  });

  test('Hyperbeam Cloud VM capacity fallback surfaces Retry Cloud VM cleanly', async ({ page }) => {
    const guards = attachNetworkAndErrorGuards(page);
    let hyperbeamPostCount = 0;

    await page.route('**/api/hyperbeam', async (route) => {
      if (route.request().method() === 'POST') {
        hyperbeamPostCount += 1;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          available: false,
          reason: 'capacity_reached',
          retryAfterSec: 15,
          message: 'Max concurrent cloud sessions (2) active; using local fallback.',
        }),
      });
    });

    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);
    await page.keyboard.press('Alt+2');

    await page.locator('[data-testid="zen-bookmark-bm-github"]').click();
    await expect(page.locator('[data-testid="zen-frame-blocked-notice"]')).toContainText(
      'X-Frame-Options / CSP: frame-ancestors',
    );
    await expect(page.locator('[data-testid="zen-view-github"]')).toContainText('himanshu-gunwant');
    await expect(page.locator('[data-testid="projects-app"]')).toContainText(
      'Cloud status: Max concurrent cloud sessions (2) active; using local fallback.',
    );

    const retryBtn = page.locator('[data-testid="zen-retry-cloud-btn"]');
    await expect(retryBtn).toBeVisible();
    expect(hyperbeamPostCount).toBe(1);

    await retryBtn.click();
    await expect.poll(() => hyperbeamPostCount).toBe(2);

    guards.assertClean();
  });

  test('3-window Hyprland BSP tiling, AreaPicker, A11y names, tab-visibility pause & reducedMotion 0.01ms', async ({
    page,
  }, testInfo) => {
    const guards = attachNetworkAndErrorGuards(page, /^https:\/\/api\.open-meteo\.com/);
    await mockOpenMeteoWeather(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    // Accessibility check on LeftBar icon buttons
    const leftBar = page.getByRole('complementary', { name: 'Caelestia Status Bar' });
    const barButtons = leftBar.locator('button:visible');
    const barBtnCount = await barButtons.count();
    expect(barBtnCount).toBeGreaterThanOrEqual(10);
    for (let i = 0; i < barBtnCount; i++) {
      const btn = barButtons.nth(i);
      const label = await btn.getAttribute('aria-label');
      expect((label ?? '').trim().length, `LeftBar button #${i} missing aria-label`).toBeGreaterThan(0);
    }

    // Spawn 3 windows on WS 1: Kitty, Thunar, Codium
    await page.keyboard.press('Alt+t');
    await expect(page.locator('[data-app-id="kitty"]')).toBeVisible();
    await expect(page.locator('[data-testid="kitty-sprite"]')).toBeVisible();
    await page.keyboard.press('Alt+e');
    await expect(page.locator('[data-app-id="thunar"]')).toBeVisible();
    await page.keyboard.press('Alt+c');
    await expect(page.locator('[data-app-id="codium"]')).toBeVisible();
    await expect
      .poll(async () => {
        const rects = await Promise.all([
          page.locator('[data-app-id="kitty"]').first().boundingBox(),
          page.locator('[data-app-id="thunar"]').first().boundingBox(),
          page.locator('[data-app-id="codium"]').first().boundingBox(),
        ]);
        if (rects.some((r) => !r)) return false;
        return (
          !rectsOverlap(rects[0]!, rects[1]!) &&
          !rectsOverlap(rects[0]!, rects[2]!) &&
          !rectsOverlap(rects[1]!, rects[2]!)
        );
      })
      .toBe(true);

    await page.screenshot({ path: testInfo.outputPath('phase6-ws1-tiling.png') });

    // Verify 3 tiled bounding boxes obey 60px LeftBar + 10px frame and do not overlap
    const rects = await Promise.all([
      page.locator('[data-app-id="kitty"]').first().boundingBox(),
      page.locator('[data-app-id="thunar"]').first().boundingBox(),
      page.locator('[data-app-id="codium"]').first().boundingBox(),
    ]);
    for (const r of rects) {
      expect(r).not.toBeNull();
      expect(r!.x).toBeGreaterThanOrEqual(70);
      expect(r!.y).toBeGreaterThanOrEqual(10);
      expect(r!.x + r!.width).toBeLessThanOrEqual(1910);
      expect(r!.y + r!.height).toBeLessThanOrEqual(1070);
      expect(r!.width).toBeGreaterThan(300);
      expect(r!.height).toBeGreaterThan(300);
    }
    expect(rectsOverlap(rects[0]!, rects[1]!)).toBe(false);
    expect(rectsOverlap(rects[0]!, rects[2]!)).toBe(false);
    expect(rectsOverlap(rects[1]!, rects[2]!)).toBe(false);

    // AreaPicker trigger (Alt+Shift+S), verify overlay & Esc dismiss cleanly
    await page.keyboard.press('Alt+Shift+S');
    const picker = page.locator('[data-testid="area-picker-overlay"]');
    await expect(picker).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();

    // Check Launcher drawer button accessibility
    await page.keyboard.press('Alt+Space');
    const launcherDrawer = page.locator('[data-testid="launcher-drawer"]');
    await expect(launcherDrawer).toBeVisible();
    const launcherBtns = launcherDrawer.locator('button:visible');
    const launcherBtnCount = await launcherBtns.count();
    expect(launcherBtnCount).toBeGreaterThan(0);
    for (let i = 0; i < Math.min(launcherBtnCount, 8); i++) {
      const btn = launcherBtns.nth(i);
      const accessible =
        (await btn.getAttribute('aria-label')) ||
        (await btn.getAttribute('title')) ||
        (await btn.innerText());
      expect(accessible.trim().length, `Launcher button #${i} missing label`).toBeGreaterThan(0);
    }
    await page.keyboard.press('Escape');

    // Close all 3 windows so WS 1 returns empty and wallpaper video is unpaused
    await page.keyboard.press('Alt+q');
    await page.keyboard.press('Alt+q');
    await page.keyboard.press('Alt+q');
    await expect(page.locator('[data-testid^="window-frame-"]')).toHaveCount(0);

    const video = page.locator('[data-testid="wallpaper-video"]');
    await expect.poll(async () => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

    // Tab visibility mock -> pauses wallpaper video; visible -> resumes
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

    // Open Nexus -> Reduced Motion switch -> 0.01ms transitionDuration
    await page.keyboard.press('Alt+Space');
    const launcherInput = page.locator('[data-testid="launcher-drawer"] input').first();
    await launcherInput.fill('nexus');
    await page.waitForTimeout(80);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="nexus-app"]')).toBeVisible();
    await expect(page.locator('[data-app-id="nexus"]')).toHaveAttribute('data-floating', 'true');
    await page.locator('[data-testid="nexus-nav-shell"]').click();
    const rmSwitch = page.getByRole('switch', { name: /Reduced Motion/i });
    await rmSwitch.click();

    const rmCheck = await page.evaluate(() => ({
      attr: document.documentElement.dataset.reducedMotion,
      transitionDuration: getComputedStyle(document.body).transitionDuration,
    }));
    expect(rmCheck.attr).toBe('true');
    expect(['0.01ms', '0.00001s', '1e-05s']).toContain(rmCheck.transitionDuration);

    // Verify Nexus slider live updates --hypr-rounding token immediately
    await page.locator('[data-testid="nexus-nav-hyprland"]').click();
    const roundingRange = page.locator('input[type="range"][max="36"]').first();
    await roundingRange.fill('28');
    await expect
      .poll(() =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue('--hypr-rounding').trim(),
        ),
      )
      .toBe('28px');

    // Verify scheme persistence across reload + LockScreen Tab trap
    await page.keyboard.press('Alt+Space');
    await launcherInput.fill('>scheme catppuccin');
    await page.waitForTimeout(100);
    await page.keyboard.press('Enter');
    await page.reload();
    await dismissWelcomeToastIfPresent(page);
    await expect
      .poll(() =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue('--m3-surface').trim(),
        ),
      )
      .toBe('#131317');

    // Lock screen focus trap: Tab keeps focus inside [data-testid="lock-screen"]
    await page.keyboard.press('Alt+Shift+L');
    const lockScreen = page.locator('[data-testid="lock-screen"]');
    await expect(lockScreen).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const insideLock = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[data-testid="lock-screen"]')),
      );
      expect(insideLock).toBe(true);
    }
    await page.locator('[data-testid="lock-password-input"]').focus();
    await page.keyboard.press('Enter');
    await expect(lockScreen).toHaveCount(0);

    guards.assertClean();
  });

  test('LeftBar hover-before-click popout pin, floating app rules, Dashboard thermostat/1-window, and Launcher integral row sizing', async ({
    page,
  }) => {
    const guards = attachNetworkAndErrorGuards(page, /^https:\/\/api\.open-meteo\.com/);
    await mockOpenMeteoWeather(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    // 1. LeftBar hover-before-click pins popout instead of closing; Escape & outside click dismiss it
    const netBtn = page.locator('[data-testid="status-icon-network"]');
    await netBtn.hover();
    const popout = page.locator('[data-testid="bar-popout"]');
    await expect(popout).toBeVisible();
    await netBtn.click();
    await expect(popout).toBeVisible();
    await expect(popout).toHaveAttribute('data-pinned', 'true');
    await page.keyboard.press('Escape');
    await expect(popout).toHaveCount(0);

    const activeWinBtn = page.locator('[data-testid="bar-active-window"]');
    await activeWinBtn.hover();
    await expect(popout).toBeVisible();
    await activeWinBtn.click();
    await expect(popout).toBeVisible();
    await expect(popout).toHaveAttribute('data-pinned', 'true');
    await page.mouse.click(960, 540);
    await expect(popout).toHaveCount(0);

    // 2. Dashboard Performance tab: thermostat icon (no raw THERMOMETER) + singular "1 window" (WS2 Projects)
    await page.keyboard.press('Alt+d');
    const dash = page.locator('[data-testid="dashboard-drawer"]');
    await expect(dash).toBeVisible();
    await dash.getByRole('tab', { name: /Performance/i }).click();
    const perfTab = page.locator('[data-testid="dashboard-tab-performance"]');
    await expect(perfTab).toBeVisible();
    await expect(perfTab).toContainText('1 window');
    await expect(perfTab).not.toContainText('1 windows');
    const perfText = await perfTab.innerText();
    expect(perfText).not.toMatch(/THERMOMETER/);
    expect(await perfTab.locator('.material-icon', { hasText: 'thermostat' }).count()).toBeGreaterThan(0);

    // Verify Weather tab renders Tiruchirappalli live Open-Meteo data
    await dash.getByRole('tab', { name: /Weather/i }).click();
    const weatherTab = page.locator('[data-testid="dashboard-tab-weather"]');
    await expect(weatherTab).toContainText('Tiruchirappalli');
    await expect(weatherTab).toContainText('31°C');

    await page.keyboard.press('Escape');

    // 3. Launcher integral row height: bottom visible row never slices mid-text
    await page.keyboard.press('Alt+Space');
    const results = page.locator('[data-testid="launcher-drawer"] .cel-launcher-results');
    await expect(results).toBeVisible();
    const launcherFitsCleanly = await results.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const rows = Array.from(el.querySelectorAll('.cel-launcher-row')) as HTMLElement[];
      if (rows.length === 0) return false;
      const rowHeight = Math.round(rows[0].getBoundingClientRect().height);
      const visibleRows = rows.filter((r) => r.getBoundingClientRect().top < box.bottom - 2);
      const lastVisible = visibleRows[visibleRows.length - 1];
      return rowHeight === 58 && !!lastVisible && lastVisible.getBoundingClientRect().bottom <= box.bottom + 2;
    });
    expect(launcherFitsCleanly).toBe(true);
    await page.keyboard.press('Escape');

    // 4. Floating rules (Qalculate, Shortcuts) & normal spawn clears activeSpecial (btop -> kitty)
    await page.keyboard.press('Alt+Space');
    await page.locator('[data-testid="launcher-drawer"] input').first().fill('qalculate');
    await page.waitForTimeout(80);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-app-id="qalculate"]')).toHaveAttribute('data-floating', 'true');
    await page.keyboard.press('Alt+q');

    await page.keyboard.press('Alt+/');
    await expect(page.locator('[data-app-id="shortcuts"]')).toHaveAttribute('data-floating', 'true');
    await page.keyboard.press('Alt+q');

    await page.keyboard.press('Control+Shift+Escape');
    await expect(page.locator('[data-testid="btop-app"]')).toBeVisible();
    await page.keyboard.press('Alt+t');
    await expect(page.locator('[data-testid="kitty-terminal"]')).toBeVisible();
    await expect(page.locator('[data-testid="btop-app"]')).toHaveCount(0);

    guards.assertClean();
  });
});

test.describe('Phase 6 Mobile Pocket Shell & Zen QA (390x844)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-pocket', 'Mobile 390x844 suite only');
  });

  test('Mobile Pocket Shell and upgraded Zen Browser Bookmarks render cleanly with zero horizontal overflow', async ({
    page,
  }, testInfo) => {
    const guards = attachNetworkAndErrorGuards(page);
    await page.goto('/');

    // Verify Mobile welcome toast sits cleanly near top (<= 90px) clearing bottom Launcher/Dock
    const mobileToast = page.locator('[data-testid="toasts-overlay"] .cel-toast-item').first();
    await expect(mobileToast).toBeVisible();
    const toastBox = await mobileToast.boundingBox();
    expect(toastBox?.y ?? 999).toBeLessThanOrEqual(90);
    await dismissWelcomeToastIfPresent(page);

    await expect(page.locator('[data-testid="mobile-pocket-shell"]')).toBeVisible();

    // Horizontal swipe on empty WS 1 advances to WS 2 (Projects)
    const deck = page.locator('[data-testid="mobile-window-deck"]');
    const deckBox = await deck.boundingBox();
    expect(deckBox).not.toBeNull();
    const sy = Math.round(deckBox!.y + deckBox!.height * 0.45);
    await page.mouse.move(310, sy);
    await page.mouse.down();
    await page.mouse.move(80, sy, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('[data-testid="projects-app"]')).toBeVisible();

    await page.locator('[data-testid="mobile-ws-1"]').click();
    await page.locator('[data-testid="mobile-dock-projects"]').click();
    await expect(page.locator('[data-testid="projects-app"]')).toBeVisible();
    await expect(page.locator('[data-testid="zen-bookmarks-bar"]')).toBeVisible();

    const omniboxInput = page.getByLabel('Browser address bar');
    const omniboxBox = await omniboxInput.boundingBox();
    expect(omniboxBox?.width ?? 0).toBeGreaterThanOrEqual(160);

    await page.waitForTimeout(250);
    await page.screenshot({ path: testInfo.outputPath('phase6-mobile-pocket.png') });

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    guards.assertClean();
  });
});
