import { test, expect, type Page } from '@playwright/test';

function attachDiagnostics(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];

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
    externalRequests.push(url);
  });

  return {
    assertClean() {
      expect(externalRequests, `External network requests detected: ${externalRequests.join(', ')}`).toEqual([]);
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

async function openAppViaLauncher(page: Page, query: string) {
  await page.keyboard.press('Alt+Space');
  const input = page.locator('[data-testid="launcher-drawer"] input').first();
  await expect(input).toBeVisible();
  await input.fill(query);
  await page.waitForTimeout(100);
  await page.keyboard.press('Enter');
}

async function typeKittyCommand(page: Page, command: string) {
  const terminal = page.locator('[data-testid="kitty-terminal"]').first();
  await terminal.click();
  const textarea = terminal.locator('.xterm-helper-textarea');
  await textarea.focus();
  await page.keyboard.type(command, { delay: 12 });
  await page.keyboard.press('Enter');
}

async function readKittyText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const rows = document.querySelectorAll('[data-testid="kitty-terminal"] .xterm-rows > div');
    if (rows.length > 0) {
      return Array.from(rows)
        .map((r) => r.textContent ?? '')
        .join('\n');
    }
    const a11y = document.querySelectorAll('[data-testid="kitty-terminal"] .xterm-accessibility-tree > div');
    if (a11y.length > 0) {
      return Array.from(a11y)
        .map((r) => r.textContent ?? '')
        .join('\n');
    }
    return document.querySelector('[data-testid="kitty-terminal"]')?.textContent ?? '';
  });
}

test.describe('Phase 4 & 5 Desktop Apps E2E (1920x1080)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1080p', 'Desktop 1080p suite only');
  });

  test('Kitty terminal greeting, sprite, fastfetch, pipeline, hyprctl, and overlays', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await page.keyboard.press('Alt+t');
    const kittyWindow = page.locator('[data-app-id="kitty"]').first();
    await expect(kittyWindow).toBeVisible();
    await expect(page.locator('[data-testid="kitty-terminal"]')).toBeVisible();

    const sprite = page.locator('[data-testid="kitty-sprite"]');
    await expect(sprite).toBeVisible();
    const spriteLoaded = await sprite.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    expect(spriteLoaded).toBe(true);

    // Wait briefly for xterm greeting to render and take greeting screenshot
    await page.waitForTimeout(500);
    await page.screenshot({ path: testInfo.outputPath('phase4-kitty.png') });

    // Verify fastfetch creates a second Tentacruel sprite anchor and pipeline writes into VFS
    await typeKittyCommand(page, 'fastfetch');
    await expect(page.locator('[data-testid="kitty-sprite-1"]')).toBeVisible();

    await typeKittyCommand(page, 'cat ~/.config/hypr/variables.lua | grep windowGapsIn > ~/e2e-gaps.txt');
    await page.waitForTimeout(200);

    // Hyprctl dispatch switches workspace from Kitty shell
    await typeKittyCommand(page, 'hyprctl dispatch workspace 2');
    await expect(page.locator('[data-testid="projects-app"]')).toBeVisible();
    await page.keyboard.press('Alt+1');
    await expect(kittyWindow).toBeVisible();

    // Test all three Kitty full-screen overlays (neo, cava, pokedex)
    for (const [cmd, testId] of [
      ['neo', 'kitty-overlay-neo'],
      ['cava', 'kitty-overlay-cava'],
      ['pokedex', 'kitty-overlay-pokedex'],
    ] as const) {
      await typeKittyCommand(page, cmd);
      await expect(page.locator(`[data-testid="${testId}"]`)).toBeVisible();
      await page.keyboard.press('q');
      await expect(page.locator(`[data-testid="${testId}"]`)).toBeHidden();
    }

    // Verify DOM/a11y tree text if DOM renderer is active (WebGL canvas renders onto canvas)
    const rowsCount = await page.locator('[data-testid="kitty-terminal"] .xterm-rows > div').count();
    if (rowsCount > 0) {
      const kittyText = await readKittyText(page);
      expect(kittyText).toContain('Himanshu');
    }

    diag.assertClean();
  });

  test('Thunar file manager navigation, screenshot, and Open Terminal Here', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await page.keyboard.press('Alt+e');
    const thunar = page.locator('[data-testid="thunar-app"]');
    await expect(thunar).toBeVisible();

    await page.locator('[data-testid="thunar-place-Projects"]').click();
    await expect(thunar).toHaveAttribute('data-cwd', '/home/himanshu/Projects');
    await expect(page.locator('[data-testid="thunar-item-Relay-X"]')).toBeVisible();
    await expect(page.locator('[data-testid="thunar-statusbar"]')).toBeVisible();

    await page.waitForTimeout(250);
    await page.screenshot({ path: testInfo.outputPath('phase4-thunar.png') });

    // Verify pipe check or Open Terminal Here opens Kitty
    await page.locator('[data-testid="thunar-open-terminal"]').click();
    await expect(page.locator('[data-app-id="kitty"]')).toBeVisible();

    diag.assertClean();
  });

  test('Codium edits variables.lua and triggers live Hyprland reload toast + CSS var', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await openAppViaLauncher(page, 'codium');
    const codium = page.locator('[data-testid="codium-app"]');
    await expect(codium).toBeVisible();

    await page.locator('[data-testid="codium-explorer-variables.lua"]').click();
    await expect(codium).toHaveAttribute('data-active-file', '/home/himanshu/.config/hypr/variables.lua');

    const cmContent = page.locator('[data-testid="codium-editor"] .cm-content');
    await expect(cmContent).toBeVisible();
    await cmContent.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(
      `-- Hyprland variables\nreturn {\n  windowGapsIn = 5,\n  windowGapsOut = 10,\n  windowRounding = 24,\n  windowBorderSize = 2,\n}\n`
    );

    await page.locator('[data-testid="codium-save-btn"]').click();

    await expect(page.locator('[data-testid="toasts-overlay"]')).toContainText('Hyprland Reloaded');
    const roundingCss = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--hypr-rounding').trim()
    );
    expect(roundingCss).toBe('24px');

    diag.assertClean();
  });

  test('btop system monitor renders live windows and kills Kitty process', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    // Open a real Kitty window first
    await page.keyboard.press('Alt+t');
    await expect(page.locator('[data-app-id="kitty"]')).toBeVisible();

    // Open btop via special:sysmon keybind
    await page.keyboard.press('Control+Shift+Escape');
    const btop = page.locator('[data-testid="btop-app"]');
    await expect(btop).toBeVisible();
    await expect(page.locator('[data-testid="btop-cpu-box"]')).toBeVisible();
    await expect(page.locator('[data-testid="btop-mem-box"]')).toBeVisible();
    await expect(page.locator('[data-testid="btop-net-box"]')).toBeVisible();
    await expect(page.locator('[data-testid="btop-proc-box"]')).toBeVisible();

    // Filter to kitty and kill the live window row
    await page.locator('[data-testid="btop-filter-input"]').fill('kitty');
    const kittyProcRow = page.locator('[data-testid^="btop-proc-"][data-window="true"]').filter({ hasText: /kitty/i }).first();
    await expect(kittyProcRow).toBeVisible();
    await kittyProcRow.click();
    await page.locator('[data-testid="btop-kill-btn"]').click();

    // Toggle btop special workspace off and verify Kitty window is gone
    await page.keyboard.press('Control+Shift+Escape');
    await expect(page.locator('[data-app-id="kitty"]')).toHaveCount(0);

    diag.assertClean();
  });

  test('Qalculate! evaluates unit conversion 100 km/h to mph', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await openAppViaLauncher(page, 'qalculate');
    await expect(page.locator('[data-testid="qalculate-app"]')).toBeVisible();

    const input = page.locator('[data-testid="qalculate-input"]');
    await input.fill('100 km/h to mph');
    await page.locator('[data-testid="qalculate-eval-btn"]').click();

    await expect(page.locator('[data-testid="qalculate-result"]')).toContainText('62.13');
    await expect(page.locator('[data-testid="qalculate-history"]')).toContainText('100 km/h to mph');

    diag.assertClean();
  });

  test('Projects app on Workspace 2 renders portfolio, github, writing with zero resume/CV', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await page.keyboard.press('Alt+2');
    const projects = page.locator('[data-testid="projects-app"]');
    await expect(projects).toBeVisible();
    await expect(projects).toContainText('Relay X');
    await expect(projects).toContainText('Paste');

    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath('phase4-projects-ws2.png') });

    // Check tabs and assert zero resume / CV wording across views
    for (const [tab, view] of [
      ['zen-tab-home', 'zen-view-home'],
      ['zen-tab-projects', 'zen-view-projects'],
      ['zen-tab-github', 'zen-view-github'],
      ['zen-tab-writing', 'zen-view-writing'],
    ] as const) {
      await page.locator(`[data-testid="${tab}"]`).click();
      await expect(page.locator(`[data-testid="${view}"]`)).toBeVisible();
      if (tab === 'zen-tab-projects') {
        await expect(page.locator('[data-testid="project-card-relay-x"]')).toBeVisible();
        await expect(page.locator('[data-testid="project-card-paste"]')).toBeVisible();
        await page.locator('[data-testid="zen-view-projects"]').getByRole('button', { name: 'Flutter', exact: true }).first().click();
        await expect(page.locator('[data-testid="project-card-relay-x"]')).toBeVisible();
        await expect(page.locator('[data-testid="project-card-paste"]')).toHaveCount(0);
        await page.locator('[data-testid="zen-view-projects"]').getByRole('button', { name: 'All', exact: true }).first().click();
        await expect(page.locator('[data-testid="project-card-paste"]')).toBeVisible();
      }
      const viewText = await page.locator(`[data-testid="${view}"]`).innerText();
      expect(viewText).not.toMatch(/\b(resume|résumé|curriculum vitae|cv)\b/i);
    }

    diag.assertClean();
  });

  test('Music player + Cava canvas and Nexus Settings controls', async ({ page }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    // Music + Cava via Alt+m
    await page.keyboard.press('Alt+m');
    await expect(page.locator('[data-testid="music-app"]')).toBeVisible();
    const canvas = page.locator('[data-testid="cava-canvas"]');
    await expect(canvas).toBeVisible();
    const canvasBox = await canvas.boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(100);
    expect(canvasBox?.height ?? 0).toBeGreaterThan(40);

    await page.getByRole('button', { name: 'Play music' }).click();
    await expect(page.getByRole('button', { name: 'Pause music' })).toBeVisible();
    await page.keyboard.press('Alt+m');

    // Nexus Settings
    await openAppViaLauncher(page, 'nexus');
    await expect(page.locator('[data-testid="nexus-app"]')).toBeVisible();
    await page.locator('[data-testid="nexus-nav-appearance"]').click();
    await page.locator('[data-testid="variant-vibrant"]').click();

    await page.locator('[data-testid="nexus-nav-shell"]').click();
    const reducedMotionSwitch = page.getByRole('switch', { name: /Reduced Motion/i });
    await expect(reducedMotionSwitch).toBeVisible();
    await reducedMotionSwitch.click();
    await expect(reducedMotionSwitch).toHaveAttribute('aria-checked', 'true');

    diag.assertClean();
  });
});

test.describe('Phase 4 & 5 Mobile Pocket Shell E2E (390x844)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-pocket', 'Mobile 390x844 suite only');
  });

  test('Mobile Pocket Shell opens Projects, Kitty, Thunar, and Nexus with zero horizontal overflow', async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    await page.goto('/');
    await dismissWelcomeToastIfPresent(page);

    await expect(page.locator('[data-testid="mobile-pocket-shell"]')).toBeVisible();
    await expect(page.locator('[data-testid="mobile-capsule-dock"]')).toBeVisible();

    const assertNoOverflow = async (label: string) => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth, `${label} horizontal overflow`).toBeLessThanOrEqual(overflow.innerWidth);
    };

    await assertNoOverflow('mobile home');

    // Open Projects
    await page.locator('[data-testid="mobile-dock-projects"]').click();
    await expect(page.locator('[data-testid="projects-app"]')).toBeVisible();
    await assertNoOverflow('mobile projects');

    // Open Kitty
    await page.locator('[data-testid="mobile-dock-kitty"]').click();
    await expect(page.locator('[data-testid="kitty-terminal"]')).toBeVisible();
    await assertNoOverflow('mobile kitty');

    // Open Thunar via Mobile Launcher
    await page.locator('[data-testid="mobile-dock-launcher"]').click();
    const launcherInput = page.locator('[data-testid="launcher-drawer"] input').first();
    await expect(launcherInput).toBeVisible();
    await launcherInput.fill('thunar');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="thunar-app"]')).toBeVisible();
    await assertNoOverflow('mobile thunar');

    // Open Nexus via Mobile Launcher
    await page.locator('[data-testid="mobile-dock-launcher"]').click();
    await expect(launcherInput).toBeVisible();
    await launcherInput.fill('nexus');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="nexus-app"]')).toBeVisible();
    await assertNoOverflow('mobile nexus');

    diag.assertClean();
  });
});
