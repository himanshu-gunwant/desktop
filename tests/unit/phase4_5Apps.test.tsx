import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import BtopApp from '@/apps/btop/BtopApp';
import NexusApp from '@/apps/nexus/NexusApp';
import ProjectsApp from '@/apps/projects/ProjectsApp';
import QalculateApp from '@/apps/qalculate/QalculateApp';
import { DEFAULT_HYPR_CONFIG, DEFAULT_SHELL_CONFIG } from '@/core/config/dotfileParser';
import { useDesktopStore } from '@/core/services/desktopStore';
import { DEFAULT_SCHEME } from '@/core/theme/defaultScheme';
import { initVfs, resetVfs, vfsReadText } from '@/core/vfs/vfs';
import { useWmStore } from '@/core/wm/store';

function resetAllStores() {
  useWmStore.setState({
    viewport: { width: 1920, height: 1080 },
    reserved: [60, 10, 10, 10],
    hypr: { ...DEFAULT_HYPR_CONFIG },
    activeWorkspace: 1,
    activeSpecial: null,
    focusedWindowId: null,
    windows: {},
    bspTrees: {},
    groups: {},
    floatZOrder: [],
    nextPid: 2400,
    nextWinSeq: 1,
  });

  useDesktopStore.setState({
    shell: { ...DEFAULT_SHELL_CONFIG, reducedMotion: true },
    scheme: DEFAULT_SCHEME,
    crtEasterEgg: false,
    toasts: [],
  });
}

describe('Phase 4 & 5 Applications', () => {
  beforeAll(async () => {
    await initVfs(true);
  });

  beforeEach(async () => {
    localStorage.clear();
    await resetVfs();
    resetAllStores();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('QalculateApp', () => {
    it('evaluates unit conversions, integer radix bases, and records clickable history', () => {
      render(<QalculateApp windowId="win-qalc" />);

      const input = screen.getByTestId('qalculate-input') as HTMLInputElement;
      const evalBtn = screen.getByTestId('qalculate-eval-btn');

      fireEvent.change(input, { target: { value: '100 km/h to mph' } });
      fireEvent.click(evalBtn);

      const resText = screen.getByTestId('qalculate-result').textContent ?? '';
      expect(resText).toContain('62.137');
      expect(resText.toLowerCase()).toContain('mph');
      expect(screen.getByTestId('qalculate-history').textContent).toContain('100 km/h to mph');

      // Integer expression shows DEC / HEX / BIN / OCT base pills
      fireEvent.change(input, { target: { value: '255' } });
      fireEvent.click(evalBtn);

      const bases = screen.getByTestId('qalculate-bases').textContent ?? '';
      expect(bases).toContain('DEC 255');
      expect(bases).toContain('HEX 0xFF');
      expect(bases).toContain('BIN 0b11111111');
      expect(bases).toContain('OCT 0o377');
    });
  });

  describe('BtopApp', () => {
    it('renders CPU/Mem/Net/Proc boxes, lists live Hyprland windows, and kills by PID', () => {
      const kittyId = useWmStore.getState().spawnWindow({
        appId: 'kitty',
        title: 'kitty',
        wmClass: 'kitty',
      });
      const kittyPid = useWmStore.getState().windows[kittyId].pid;

      render(<BtopApp windowId="win-btop" />);

      expect(screen.getByTestId('btop-cpu-box')).toBeTruthy();
      expect(screen.getByTestId('btop-mem-box')).toBeTruthy();
      expect(screen.getByTestId('btop-net-box')).toBeTruthy();
      expect(screen.getByTestId('btop-proc-box')).toBeTruthy();

      const kittyRow = screen.getByTestId(`btop-proc-${kittyPid}`);
      expect(kittyRow.getAttribute('data-window')).toBe('true');

      fireEvent.click(kittyRow);
      fireEvent.click(screen.getByTestId('btop-kill-btn'));

      expect(useWmStore.getState().windows[kittyId]).toBeUndefined();
    });
  });

  describe('ProjectsApp', () => {
    it('renders cached portfolio & GitHub data with stack filtering and zero resume text', () => {
      const { container } = render(<ProjectsApp windowId="win-proj" />);

      expect(screen.getByTestId('projects-app')).toBeTruthy();
      expect(screen.getByText('Himanshu Gunwant')).toBeTruthy();
      expect(screen.getByText('Relay X')).toBeTruthy();
      expect(screen.getByText('Paste')).toBeTruthy();

      // Switch to Projects route and filter by Flutter
      fireEvent.click(screen.getByTestId('zen-tab-projects'));
      expect(screen.getByTestId('project-card-relay-x')).toBeTruthy();
      expect(screen.getByTestId('project-card-paste')).toBeTruthy();

      const filterBar = screen.getByRole('group', { name: 'Filter projects by stack' });
      fireEvent.click(within(filterBar).getByRole('button', { name: 'Flutter' }));
      expect(screen.getByTestId('project-card-relay-x')).toBeTruthy();
      expect(screen.queryByTestId('project-card-paste')).toBeNull();

      // Switch to GitHub and Writing routes
      fireEvent.click(screen.getByTestId('zen-tab-github'));
      expect(screen.getByTestId('zen-view-github').textContent).toContain('himanshu-gunwant');

      fireEvent.click(screen.getByTestId('zen-tab-writing'));
      expect(screen.getByTestId('zen-view-writing').textContent).toContain(
        'Building in public: the calm way',
      );

      // Zero resume/CV assertions across entire rendered text
      expect(container.textContent?.toLowerCase() ?? '').not.toMatch(/resum[eé]|curriculum vitae|\bcv\b/);
    });

    it('supports New Tab (about:home), Bookmarks Bar persistence, Live/Snapshot toggle, GitHub frame-block fallback, and Inception Guard', async () => {
      const { container, unmount } = render(<ProjectsApp windowId="win-proj" />);

      // Default Bookmarks Bar items
      const bmBar = screen.getByTestId('zen-bookmarks-bar');
      expect(bmBar.textContent).toContain('himanshugunwant.com');
      expect(bmBar.textContent).toContain('links.himanshugunwant.com');
      expect(bmBar.textContent).toContain('paste.himanshugunwant.com');
      expect(bmBar.textContent).toContain('GitHub');

      // New Tab (about:home)
      fireEvent.click(screen.getByTestId('zen-new-tab'));
      expect(screen.getByTestId('zen-view-newtab')).toBeTruthy();
      expect((screen.getByLabelText('Browser address bar') as HTMLInputElement).value).toBe('about:home');

      // Live vs Snapshot toggle on Himanshu's site (awaits async Hyperbeam check -> local iframe fallback in jsdom)
      fireEvent.click(screen.getByTestId('zen-bookmark-bm-home'));
      const liveIframe = (await screen.findByTestId('zen-live-iframe')) as HTMLIFrameElement;
      expect(liveIframe.getAttribute('src')).toBe('https://himanshugunwant.com');

      const modeToggle = screen.getByTestId('zen-mode-toggle');
      expect(modeToggle.getAttribute('data-live')).toBe('true');
      fireEvent.click(modeToggle);
      expect(screen.queryByTestId('zen-live-iframe')).toBeNull();
      expect(screen.getByTestId('zen-view-home')).toBeTruthy();

      // Custom bookmark toggle persists across remount via localStorage
      const omnibox = screen.getByLabelText('Browser address bar') as HTMLInputElement;
      const form = omnibox.closest('form')!;
      fireEvent.change(omnibox, { target: { value: 'https://paste.himanshugunwant.com/snippet' } });
      fireEvent.submit(form);

      const bmToggle = screen.getByTestId('zen-bookmark-toggle');
      expect(bmToggle.getAttribute('data-active')).toBe('false');
      fireEvent.click(bmToggle);
      expect(bmToggle.getAttribute('data-active')).toBe('true');
      expect(localStorage.getItem('cel-zen-bookmarks')).toContain('https://paste.himanshugunwant.com/snippet');

      unmount();
      render(<ProjectsApp windowId="win-proj-2" />);
      expect(screen.getByTestId('zen-bookmarks-bar').textContent).toContain('paste.himanshugunwant.com');

      // GitHub frame-block security notice + cached GitHub explorer
      fireEvent.click(screen.getByTestId('zen-bookmark-bm-github'));
      const blockedNotice = screen.getByTestId('zen-frame-blocked-notice');
      expect(blockedNotice.textContent).toContain('X-Frame-Options / CSP: frame-ancestors');
      expect(screen.getByTestId('zen-view-github').textContent).toContain('himanshu-gunwant');

      // Self-recursion Inception Guard
      const omnibox2 = screen.getByLabelText('Browser address bar') as HTMLInputElement;
      fireEvent.change(omnibox2, { target: { value: 'desktop.himanshugunwant.com' } });
      fireEvent.submit(omnibox2.closest('form')!);
      const inception = screen.getByTestId('zen-inception-guard');
      expect(inception.textContent).toContain('Inception Guard — CachyOS Desktop already running');

      expect(container.textContent?.toLowerCase() ?? '').not.toMatch(/resum[eé]|curriculum vitae|\bcv\b/);
    });
  });

  describe('NexusApp', () => {
    it('updates M3 variant, reducedMotion, and Hyprland variables.lua live', async () => {
      render(<NexusApp windowId="win-nexus" />);

      expect(screen.getByTestId('nexus-app')).toBeTruthy();

      // Change M3 variant to vibrant
      act(() => {
        fireEvent.click(screen.getByTestId('variant-vibrant'));
      });
      await waitFor(() => {
        expect(useDesktopStore.getState().scheme.variant).toBe('vibrant');
      });

      // Switch to Hyprland WM tab and change windowRounding slider + save to variables.lua
      fireEvent.click(screen.getByTestId('nexus-nav-hyprland'));
      expect(screen.getByTestId('nexus-page-hyprland')).toBeTruthy();

      const hyprPage = screen.getByTestId('nexus-page-hyprland');
      const sliders = hyprPage.querySelectorAll('input[type="range"]');
      // windowRounding is the 4th slider (index 3)
      fireEvent.change(sliders[3], { target: { value: '24' } });
      expect(useWmStore.getState().hypr.windowRounding).toBe(24);

      fireEvent.click(screen.getByTestId('nexus-save-hypr-lua'));
      expect(vfsReadText('/home/himanshu/.config/hypr/variables.lua')).toContain(
        'windowRounding             = 24',
      );

      // Switch to Shell & Performance and toggle Reduced Motion
      fireEvent.click(screen.getByTestId('nexus-nav-shell'));
      const reducedBtn = screen.getByRole('switch', { name: /Reduced Motion/i });
      expect(useDesktopStore.getState().shell.reducedMotion).toBe(true);
      fireEvent.click(reducedBtn);
      expect(useDesktopStore.getState().shell.reducedMotion).toBe(false);
    });
  });
});
