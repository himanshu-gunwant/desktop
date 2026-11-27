import { expect, test, type Page } from '@playwright/test';

function trackRuntimeErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  return { consoleErrors, pageErrors };
}

async function waitForDesktopReady(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('desktop-root')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe('Phase 2 Desktop Shell & Drawers (1920x1080)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1080p', 'Desktop 1080p only');
  });

  test('boots into empty Workspace 1 matching Caelestia frame, unpaused wallpaper, rotated Desktop label, and dismissible welcome toast', async ({
    page,
  }, testInfo) => {
    const { consoleErrors, pageErrors } = trackRuntimeErrors(page);
    await waitForDesktopReady(page);

    // 60px LeftBar + 10px frame (x=60, y=10, w=1850, h=1060, border-radius=22px)
    const leftBar = page.getByTestId('left-bar');
    await expect(leftBar).toBeVisible();
    const barBox = await leftBar.boundingBox();
    expect(barBox?.width).toBe(60);
    expect(barBox?.height).toBe(1080);

    const frameBorder = page.getByTestId('gooey-frame-border');
    const frameBox = await frameBorder.boundingBox();
    expect(frameBox).toEqual({ x: 60, y: 10, width: 1850, height: 1060 });
    const frameRadius = await frameBorder.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(frameRadius).toBe('22px');

    // Rotated "Desktop" active window label
    const activeWinBtn = page.getByTestId('bar-active-window');
    await expect(activeWinBtn).toContainText('Desktop');
    const writingMode = await activeWinBtn
      .locator('.bar-aw-title')
      .evaluate((el) => getComputedStyle(el).writingMode);
    expect(writingMode).toBe('vertical-rl');

    // Workspace 1 active, Workspace 2 occupied (pre-staged Projects)
    await expect(page.getByTestId('bar-workspaces')).toHaveAttribute('data-active-workspace', '1');
    await expect(page.getByTestId('workspace-slot-2')).toHaveAttribute('data-occupied', 'true');
    await expect(page.getByTestId('window-layer').locator('section')).toHaveCount(0);

    // Wallpaper video unpaused on empty Workspace 1
    const video = page.getByTestId('wallpaper-video');
    await expect(video).toHaveAttribute('data-paused', 'false');
    await expect
      .poll(async () => video.evaluate((el: HTMLVideoElement) => el.paused))
      .toBe(false);

    // Welcome toast present and dismissible on click
    const toast = page.getByTestId('toasts-overlay').locator('.cel-toast-item').first();
    await expect(toast).toBeVisible();
    await toast.click();
    await expect(page.getByTestId('toasts-overlay')).toHaveCount(0);

    // Let animations settle and capture Empty WS 1 screenshot
    await page.waitForTimeout(350);
    await page.screenshot({
      path: testInfo.outputPath('phase2-empty-ws1.png'),
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('switches to Workspace 2 pre-staged Projects window and auto-pauses wallpaper video', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackRuntimeErrors(page);
    await waitForDesktopReady(page);

    const video = page.getByTestId('wallpaper-video');
    await expect(video).toHaveAttribute('data-paused', 'false');

    await page.getByTestId('workspace-slot-2').click();
    await expect(page.getByTestId('bar-workspaces')).toHaveAttribute('data-active-workspace', '2');

    const projectsWin = page.locator('[data-app-id="projects"]');
    await expect(projectsWin).toBeVisible();
    await expect(video).toHaveAttribute('data-paused', 'true');
    await expect
      .poll(async () => video.evaluate((el: HTMLVideoElement) => el.paused))
      .toBe(true);

    // Switching back to empty Workspace 1 resumes wallpaper video
    await page.getByTestId('workspace-slot-1').click();
    await expect(video).toHaveAttribute('data-paused', 'false');
    await expect
      .poll(async () => video.evaluate((el: HTMLVideoElement) => el.paused))
      .toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('supports Launcher (>calc, >scheme catppuccin, >wallpaper), Dashboard tabs, Sidebar, Session menu, and Lock Screen', async ({
    page,
  }, testInfo) => {
    const { consoleErrors, pageErrors } = trackRuntimeErrors(page);
    await waitForDesktopReady(page);

    // Dismiss welcome toast so screenshots stay crisp
    const welcomeToast = page.getByTestId('toasts-overlay').locator('.cel-toast-item').first();
    if (await welcomeToast.isVisible()) {
      await welcomeToast.click();
    }

    // 1. Launcher via Alt+Space + screenshot
    await page.keyboard.press('Alt+Space');
    const launcher = page.getByTestId('launcher-drawer');
    await expect(launcher).toHaveAttribute('data-open', 'true');
    await page.waitForTimeout(360);
    await page.screenshot({
      path: testInfo.outputPath('phase2-launcher.png'),
    });

    // >calc 128 * 1024
    const launcherInput = page.getByLabel('Search applications or commands');
    await launcherInput.fill('>calc 128 * 1024');
    await expect(page.getByTestId('launcher-calc-result')).toContainText('131072');

    // >scheme catppuccin live CSS var update
    const beforeSurface = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--m3-surface').trim(),
    );
    expect(beforeSurface.toLowerCase()).toBe('#0a0f0e');

    await launcherInput.fill('>scheme catppuccin');
    const schemeRow = launcher.locator('.cel-launcher-row').first();
    await expect(schemeRow).toBeVisible();
    await launcherInput.press('Enter');

    await expect
      .poll(async () =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue('--m3-surface').trim().toLowerCase(),
        ),
      )
      .not.toBe('#0a0f0e');

    // >wallpaper switch
    await page.keyboard.press('Alt+Space');
    await expect(launcher).toHaveAttribute('data-open', 'true');
    await launcherInput.fill('>wallpaper ');
    const wallCards = launcher.locator('.cel-wallpaper-card');
    await expect(wallCards.first()).toBeVisible();
    const initialWallId = await page.getByTestId('wallpaper-layer').getAttribute('data-wallpaper-id');
    const cardCount = await wallCards.count();
    expect(cardCount).toBeGreaterThan(1);
    await wallCards.nth(1).click();
    await expect
      .poll(async () => page.getByTestId('wallpaper-layer').getAttribute('data-wallpaper-id'))
      .not.toBe(initialWallId);

    // Restore default dynamic scheme & pokemon wallpaper before Dashboard screenshot for authentic visual inspection
    await page.keyboard.press('Alt+Space');
    await launcherInput.fill('>scheme dynamic');
    await expect(launcher.locator('.cel-launcher-row').first()).toBeVisible();
    await launcherInput.press('Enter');
    await page.keyboard.press('Alt+Space');
    await launcherInput.fill('>wallpaper hoenn');
    await expect(wallCards.first()).toBeVisible();
    await wallCards.first().click();

    // Clear any theme/wallpaper toasts
    const activeToasts = page.getByTestId('toasts-overlay').locator('.cel-toast-item');
    while ((await activeToasts.count()) > 0) {
      await activeToasts.first().click();
    }

    // 2. Dashboard via Alt+D + tabs + screenshot
    await page.keyboard.press('Alt+d');
    const dashboard = page.getByTestId('dashboard-drawer');
    await expect(dashboard).toHaveAttribute('data-open', 'true');
    await expect(page.getByTestId('dashboard-tab-dash')).toBeVisible();
    await page.waitForTimeout(380);
    await page.screenshot({
      path: testInfo.outputPath('phase2-dashboard.png'),
    });

    await dashboard.getByRole('tab', { name: 'Media' }).click();
    await expect(page.getByTestId('dashboard-tab-media')).toBeVisible();
    await dashboard.getByRole('tab', { name: 'Performance' }).click();
    await expect(page.getByTestId('dashboard-tab-performance')).toBeVisible();
    await dashboard.getByRole('tab', { name: 'Weather' }).click();
    await expect(page.getByTestId('dashboard-tab-weather')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dashboard).toHaveAttribute('data-open', 'false');

    // 3. Sidebar via Alt+N
    await page.keyboard.press('Alt+n');
    const sidebar = page.getByTestId('sidebar-drawer');
    await expect(sidebar).toHaveAttribute('data-open', 'true');
    await expect(page.getByTestId('sidebar-dnd-toggle')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sidebar).toHaveAttribute('data-open', 'false');

    // 4. Session Menu via Alt+Shift+Delete
    await page.keyboard.press('Alt+Shift+Delete');
    const session = page.getByTestId('session-drawer');
    await expect(session).toHaveAttribute('data-open', 'true');
    await expect(session.getByRole('button', { name: 'Logout' })).toBeVisible();
    await expect(session.getByRole('button', { name: 'Shutdown' })).toBeVisible();
    const kurukuruLoaded = await session
      .locator('img[alt="Kuru kuru"]')
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    expect(kurukuruLoaded).toBe(true);
    await page.keyboard.press('Escape');
    await expect(session).toHaveAttribute('data-open', 'false');

    // 5. Lock Screen via Alt+Shift+L and unlock
    await page.keyboard.press('Alt+Shift+l');
    const lockScreen = page.getByTestId('lock-screen');
    await expect(lockScreen).toBeVisible();
    const lockInput = page.getByTestId('lock-password-input');
    await lockInput.fill('caelestia');
    await page.getByTestId('lock-unlock-btn').click();
    await expect(lockScreen).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

test.describe('Phase 2 Mobile Pocket Shell (390x844)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-pocket', 'Mobile pocket only');
  });

  test('renders Pocket Shell without horizontal overflow across empty, window, and drawer states', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = trackRuntimeErrors(page);
    await waitForDesktopReady(page);

    const mobileShell = page.getByTestId('mobile-pocket-shell');
    await expect(mobileShell).toBeVisible();
    await expect(page.getByTestId('left-bar')).toHaveCount(0);
    await expect(page.getByTestId('mobile-quick-open-pill')).toBeVisible();

    const checkNoOverflow = async () => {
      const dims = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        bodyW: document.body.scrollWidth,
        innerW: window.innerWidth,
      }));
      expect(dims.scrollW).toBeLessThanOrEqual(dims.innerW);
      expect(dims.bodyW).toBeLessThanOrEqual(dims.innerW);
    };

    await checkNoOverflow();

    // Open pre-staged Projects via mobile quick-open pill
    await page.getByTestId('mobile-quick-open-projects').click();
    await expect(page.locator('section[data-testid^="mobile-window-"]')).toBeVisible();
    await checkNoOverflow();

    // Open Launcher from capsule dock
    await page.getByTestId('mobile-dock-launcher').click();
    await expect(page.getByTestId('launcher-drawer')).toHaveAttribute('data-open', 'true');
    await checkNoOverflow();
    await page.keyboard.press('Escape');

    // Open Utilities from capsule dock
    await page.getByTestId('mobile-dock-utilities').click();
    await expect(page.getByTestId('utilities-drawer')).toHaveAttribute('data-open', 'true');
    await checkNoOverflow();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
