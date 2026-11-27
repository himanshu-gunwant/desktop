import type {
  HyprConfig,
  M3SchemeColours,
  M3Variant,
  SchemeDefinition,
  SchemeMode,
  ShellConfig,
} from '@/core/contracts';
import { DEFAULT_SCHEME } from '@/core/theme/defaultScheme';

interface SchemesBundle {
  defaultDynamic: SchemeDefinition;
  presets: Record<string, Record<string, Record<string, Partial<M3SchemeColours>>>>;
}

let cachedBundle: SchemesBundle | null = null;

async function loadSchemesBundle(): Promise<SchemesBundle> {
  if (cachedBundle) return cachedBundle;
  const mod = await import('./schemes.json');
  cachedBundle = (mod.default ?? mod) as SchemesBundle;
  return cachedBundle;
}

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace(/^#/, '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `${r}, ${g}, ${b}`;
}

const cssVar = (hex: string | undefined, fallback: string) =>
  `#${(hex ?? fallback).replace(/^#/, '')}`;

export function applySchemeToDocument(
  scheme: SchemeDefinition,
  hypr: HyprConfig,
  shell: ShellConfig,
  doc: Document = document,
): void {
  const root = doc.documentElement;
  const c = scheme.colours;

  const mappings: Record<string, string> = {
    '--m3-background': cssVar(c.background, '0a0f0e'),
    '--m3-on-background': cssVar(c.onBackground, 'dde8e3'),
    '--m3-surface': cssVar(c.surface, '0a0f0e'),
    '--m3-surface-dim': cssVar(c.surfaceDim, '0a0f0e'),
    '--m3-surface-bright': cssVar(c.surfaceBright, '242e2b'),
    '--m3-surface-container-lowest': cssVar(c.surfaceContainerLowest, '000000'),
    '--m3-surface-container-low': cssVar(c.surfaceContainerLow, '0e1513'),
    '--m3-surface-container': cssVar(c.surfaceContainer, '131b19'),
    '--m3-surface-container-high': cssVar(c.surfaceContainerHigh, '19211f'),
    '--m3-surface-container-highest': cssVar(c.surfaceContainerHighest, '1e2825'),
    '--m3-on-surface': cssVar(c.onSurface, 'dde8e3'),
    '--m3-surface-variant': cssVar(c.surfaceVariant, '1e2825'),
    '--m3-on-surface-variant': cssVar(c.onSurfaceVariant, 'a2aea9'),
    '--m3-outline': cssVar(c.outline, '6d7874'),
    '--m3-outline-variant': cssVar(c.outlineVariant, '404a47'),
    '--m3-inverse-surface': cssVar(c.inverseSurface, 'f6faf7'),
    '--m3-inverse-on-surface': cssVar(c.inverseOnSurface, '515654'),
    '--m3-shadow': cssVar(c.shadow, '000000'),
    '--m3-scrim': cssVar(c.scrim, '000000'),
    '--m3-surface-tint': cssVar(c.surfaceTint, c.primary),
    '--m3-primary': cssVar(c.primary, '9dd1c2'),
    '--m3-on-primary': cssVar(c.onPrimary, '13483e'),
    '--m3-primary-container': cssVar(c.primaryContainer, '295b50'),
    '--m3-on-primary-container': cssVar(c.onPrimaryContainer, 'baeedf'),
    '--m3-inverse-primary': cssVar(c.inversePrimary, '36685c'),
    '--m3-secondary': cssVar(c.secondary, 'b1ccc4'),
    '--m3-on-secondary': cssVar(c.onSecondary, '2d453e'),
    '--m3-secondary-container': cssVar(c.secondaryContainer, '28403a'),
    '--m3-on-secondary-container': cssVar(c.onSecondaryContainer, 'aac5bc'),
    '--m3-tertiary': cssVar(c.tertiary, 'b6ebfc'),
    '--m3-on-tertiary': cssVar(c.onTertiary, '215867'),
    '--m3-tertiary-container': cssVar(c.tertiaryContainer, 'a8ddee'),
    '--m3-on-tertiary-container': cssVar(c.onTertiaryContainer, '15505e'),
    '--m3-error': cssVar(c.error, 'fa746f'),
    '--m3-on-error': cssVar(c.onError, '490006'),
    '--m3-error-container': cssVar(c.errorContainer, '871f21'),
    '--m3-on-error-container': cssVar(c.onErrorContainer, 'ff9993'),
    '--m3-success': cssVar(c.success, 'b5ccba'),
    '--m3-on-success': cssVar(c.onSuccess, '213528'),
    '--term-0': cssVar(c.term0, '343434'),
    '--term-1': cssVar(c.term1, '769e00'),
    '--term-2': cssVar(c.term2, '69e1ae'),
    '--term-3': cssVar(c.term3, '92fbbc'),
    '--term-4': cssVar(c.term4, '77b6aa'),
    '--term-5': cssVar(c.term5, '7aaee9'),
    '--term-6': cssVar(c.term6, '88d9bd'),
    '--term-7': cssVar(c.term7, 'cedcd0'),
    '--term-8': cssVar(c.term8, '9ba59c'),
    '--term-9': cssVar(c.term9, '85b900'),
    '--term-10': cssVar(c.term10, '60f7bb'),
    '--term-11': cssVar(c.term11, 'd1ffdf'),
    '--term-12': cssVar(c.term12, 'a5c8bd'),
    '--term-13': cssVar(c.term13, 'cec06b'),
    '--term-14': cssVar(c.term14, '92edcc'),
    '--term-15': cssVar(c.term15, 'ffffff'),
    '--m3-surface-alpha': shell.transparencyEnabled
      ? `rgba(${hexToRgbTuple(c.surface)}, 0.88)`
      : cssVar(c.surface, '0a0f0e'),
    '--m3-surface-container-alpha': shell.transparencyEnabled
      ? `rgba(${hexToRgbTuple(c.surfaceContainer)}, 0.86)`
      : cssVar(c.surfaceContainer, '131b19'),
    '--m3-surface-container-low-alpha': shell.transparencyEnabled
      ? `rgba(${hexToRgbTuple(c.surfaceContainerLow)}, 0.88)`
      : cssVar(c.surfaceContainerLow, '0e1513'),
    '--hypr-active-border': `rgba(${hexToRgbTuple(c.primary)}, ${hypr.activeBorderAlpha})`,
    '--hypr-inactive-border': `rgba(${hexToRgbTuple(c.onSurfaceVariant)}, ${hypr.inactiveBorderAlpha})`,
    '--hypr-shadow-color': `rgba(${hexToRgbTuple(c.inversePrimary)}, 0.14)`,
    '--hypr-gap-in': `${hypr.windowGapsIn}px`,
    '--hypr-gap-out': `${hypr.windowGapsOut}px`,
    '--hypr-gap-solo': `${hypr.singleWindowGapsOut}px`,
    '--hypr-rounding': `${hypr.windowRounding}px`,
    '--hypr-border-size': `${hypr.windowBorderSize}px`,
    '--hypr-opacity': String(hypr.windowOpacity),
    '--hypr-blur-size': `${hypr.blurEnabled && !shell.lowPerformanceMode ? hypr.blurSize : 0}px`,
    '--bar-width': `${shell.barWidth}px`,
    '--border-thickness': `${shell.borderThickness}px`,
    '--border-rounding': `${shell.borderRounding}px`,
  };

  for (const [k, v] of Object.entries(mappings)) {
    root.style.setProperty(k, v);
  }
  root.dataset.themeMode = scheme.mode;
  root.dataset.reducedMotion = String(shell.reducedMotion);
}

export async function listSchemePresets(): Promise<
  Array<{ name: string; flavour: string; modes: SchemeMode[]; previewPrimary: string; previewSurface: string }>
> {
  const bundle = await loadSchemesBundle();
  const entries: Array<{
    name: string;
    flavour: string;
    modes: SchemeMode[];
    previewPrimary: string;
    previewSurface: string;
  }> = [
    {
      name: 'dynamic',
      flavour: 'default',
      modes: ['dark', 'light'],
      previewPrimary: `#${DEFAULT_SCHEME.colours.primary}`,
      previewSurface: `#${DEFAULT_SCHEME.colours.surface}`,
    },
  ];

  for (const [name, flavours] of Object.entries(bundle.presets)) {
    for (const [flavour, modesMap] of Object.entries(flavours)) {
      const modes = Object.keys(modesMap) as SchemeMode[];
      const preview = modesMap.dark ?? modesMap[modes[0]];
      entries.push({
        name,
        flavour,
        modes,
        previewPrimary: `#${preview?.primary ?? '9dd1c2'}`,
        previewSurface: `#${preview?.surface ?? '0a0f0e'}`,
      });
    }
  }
  return entries;
}

export async function resolveScheme(
  name: string,
  flavour: string,
  mode: SchemeMode,
  variant: M3Variant,
  seedHex = '#4f8074',
): Promise<SchemeDefinition> {
  if (name === 'dynamic') {
    if (
      mode === DEFAULT_SCHEME.mode &&
      variant === DEFAULT_SCHEME.variant &&
      seedHex.toLowerCase() === '#4f8074'
    ) {
      return DEFAULT_SCHEME;
    }
    const { generateM3SchemeColours } = await import('./colorWorker');
    return {
      name: 'dynamic',
      flavour: 'default',
      mode,
      variant,
      colours: generateM3SchemeColours(seedHex, mode, variant),
    };
  }

  const bundle = await loadSchemesBundle();
  const presetGroup = bundle.presets[name];
  if (!presetGroup) return DEFAULT_SCHEME;

  const resolvedFlavour = presetGroup[flavour] ? flavour : Object.keys(presetGroup)[0];
  const modeMap = presetGroup[resolvedFlavour];
  const resolvedMode = (modeMap[mode] ? mode : Object.keys(modeMap)[0]) as SchemeMode;
  const presetCols = modeMap[resolvedMode];
  const mergedColours: M3SchemeColours = {
    ...DEFAULT_SCHEME.colours,
    ...presetCols,
    term0: presetCols.term0 ?? DEFAULT_SCHEME.colours.term0,
    term1: presetCols.term1 ?? presetCols.error ?? DEFAULT_SCHEME.colours.term1,
    term2: presetCols.term2 ?? presetCols.primary ?? DEFAULT_SCHEME.colours.term2,
    term3: presetCols.term3 ?? presetCols.tertiary ?? DEFAULT_SCHEME.colours.term3,
    term4: presetCols.term4 ?? presetCols.secondary ?? DEFAULT_SCHEME.colours.term4,
    term5: presetCols.term5 ?? presetCols.tertiary ?? DEFAULT_SCHEME.colours.term5,
    term6: presetCols.term6 ?? presetCols.primary ?? DEFAULT_SCHEME.colours.term6,
    term7: presetCols.term7 ?? presetCols.onSurface ?? DEFAULT_SCHEME.colours.term7,
    term8: presetCols.term8 ?? presetCols.onSurfaceVariant ?? DEFAULT_SCHEME.colours.term8,
    term9: presetCols.term9 ?? presetCols.error ?? DEFAULT_SCHEME.colours.term9,
    term10: presetCols.term10 ?? presetCols.primary ?? DEFAULT_SCHEME.colours.term10,
    term11: presetCols.term11 ?? presetCols.tertiary ?? DEFAULT_SCHEME.colours.term11,
    term12: presetCols.term12 ?? presetCols.secondary ?? DEFAULT_SCHEME.colours.term12,
    term13: presetCols.term13 ?? presetCols.tertiary ?? DEFAULT_SCHEME.colours.term13,
    term14: presetCols.term14 ?? presetCols.primary ?? DEFAULT_SCHEME.colours.term14,
    term15: presetCols.term15 ?? presetCols.onSurface ?? DEFAULT_SCHEME.colours.term15,
  };

  return {
    name,
    flavour: resolvedFlavour,
    mode: resolvedMode,
    variant,
    colours: mergedColours,
  };
}

let workerRef: Worker | null = null;
let workerJobId = 0;

export function extractSchemeFromImageUrl(
  imageUrl: string,
  mode: SchemeMode,
  variant: M3Variant,
): Promise<{ seedHex: string; colours: M3SchemeColours }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        const targetW = 96;
        const targetH = Math.max(1, Math.round((img.height / img.width) * targetW));
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('2D context unavailable');
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const { data } = ctx.getImageData(0, 0, targetW, targetH);
        const pixels = new Uint32Array(targetW * targetH);
        for (let i = 0; i < pixels.length; i++) {
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          const a = data[i * 4 + 3];
          pixels[i] = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
        }

        if (typeof Worker !== 'undefined') {
          if (!workerRef) {
            workerRef = new Worker(new URL('./colorWorker.ts', import.meta.url), {
              type: 'module',
            });
          }
          const id = ++workerJobId;
          const onMsg = (ev: MessageEvent<{ id: number; seedHex: string; colours: M3SchemeColours }>) => {
            if (ev.data.id !== id) return;
            workerRef?.removeEventListener('message', onMsg);
            resolve({ seedHex: ev.data.seedHex, colours: ev.data.colours });
          };
          workerRef.addEventListener('message', onMsg);
          workerRef.postMessage({ id, pixels, mode, variant }, [pixels.buffer]);
        } else {
          const { generateM3SchemeColours } = await import('./colorWorker');
          resolve({ seedHex: '#4f8074', colours: generateM3SchemeColours('#4f8074', mode, variant) });
        }
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error(`Failed to decode wallpaper image: ${imageUrl}`));
    img.src = imageUrl;
  });
}
