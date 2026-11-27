import { describe, expect, it } from 'vitest';
import { DEFAULT_HYPR_CONFIG, DEFAULT_SHELL_CONFIG } from '@/core/config/dotfileParser';
import { DEFAULT_SCHEME } from '@/core/theme/defaultScheme';
import { applySchemeToDocument, listSchemePresets, resolveScheme } from '@/core/theme/themeEngine';

describe('Material 3 ThemeEngine', () => {
  it('applies exact Hoenn Dynamic TonalSpot colors to document root', () => {
    applySchemeToDocument(DEFAULT_SCHEME, DEFAULT_HYPR_CONFIG, DEFAULT_SHELL_CONFIG, document);
    const styles = document.documentElement.style;
    expect(styles.getPropertyValue('--m3-surface')).toBe('#0a0f0e');
    expect(styles.getPropertyValue('--m3-primary')).toBe('#9dd1c2');
    expect(styles.getPropertyValue('--m3-tertiary')).toBe('#b6ebfc');
    expect(styles.getPropertyValue('--m3-error')).toBe('#fa746f');
    expect(styles.getPropertyValue('--bar-width')).toBe('60px');
  });

  it('resolves preset Caelestia schemes (catppuccin mocha) and dynamic M3 variants', async () => {
    const presets = await listSchemePresets();
    expect(presets.some((p) => p.name === 'catppuccin' && p.flavour === 'mocha')).toBe(true);

    const cat = await resolveScheme('catppuccin', 'mocha', 'dark', 'tonalspot');
    expect(cat.name).toBe('catppuccin');
    expect(cat.colours.primary).not.toBe(DEFAULT_SCHEME.colours.primary);

    const vibrant = await resolveScheme('dynamic', 'default', 'dark', 'vibrant', '#4f8074');
    expect(vibrant.variant).toBe('vibrant');
    expect(vibrant.colours.primary).toMatch(/^[0-9a-f]{6}$/i);
  });
});
