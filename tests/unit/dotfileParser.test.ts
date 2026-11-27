import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HYPR_CONFIG,
  DEFAULT_SHELL_CONFIG,
  parseCaelestiaShellJson,
  parseHyprVariablesLua,
} from '@/core/config/dotfileParser';

describe('Dotfile parsers', () => {
  it('parses modified gaps, rounding, opacity, and blur from variables.lua', () => {
    const parsed = parseHyprVariablesLua(
      `
      return {
        windowGapsIn = 12,
        windowGapsOut = 24,
        windowRounding = 8,
        windowOpacity = 0.85,
        blurEnabled = false,
      }
      `,
      DEFAULT_HYPR_CONFIG,
    );
    expect(parsed.windowGapsIn).toBe(12);
    expect(parsed.windowGapsOut).toBe(24);
    expect(parsed.windowRounding).toBe(8);
    expect(parsed.windowOpacity).toBe(0.85);
    expect(parsed.blurEnabled).toBe(false);
  });

  it('parses Caelestia shell.json overrides and handles malformed JSON gracefully', () => {
    const valid = parseCaelestiaShellJson(
      JSON.stringify({
        appearance: { transparency: { enabled: false } },
        launcher: { showOnHover: false },
        utilities: { maxToasts: 5 },
      }),
      DEFAULT_SHELL_CONFIG,
    );
    expect(valid.transparencyEnabled).toBe(false);
    expect(valid.launcherShowOnHover).toBe(false);
    expect(valid.maxToasts).toBe(5);

    const broken = parseCaelestiaShellJson('{ bad json', DEFAULT_SHELL_CONFIG);
    expect(broken).toEqual({});
  });
});
