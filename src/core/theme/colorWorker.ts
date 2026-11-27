import {
  argbFromHex,
  hexFromArgb,
  Hct,
  MaterialDynamicColors,
  QuantizerCelebi,
  Score,
  SchemeContent,
  SchemeExpressive,
  SchemeFidelity,
  SchemeFruitSalad,
  SchemeMonochrome,
  SchemeNeutral,
  SchemeRainbow,
  SchemeTonalSpot,
  SchemeVibrant,
} from '@material/material-color-utilities';
import type { M3SchemeColours, M3Variant, SchemeMode } from '@/core/contracts';

export interface ColorExtractionRequest {
  id: number;
  pixels?: Uint32Array;
  seedHex?: string;
  mode: SchemeMode;
  variant: M3Variant;
}

function makeScheme(hct: Hct, isDark: boolean, variant: M3Variant) {
  switch (variant) {
    case 'vibrant':
      return new SchemeVibrant(hct, isDark, 0);
    case 'expressive':
      return new SchemeExpressive(hct, isDark, 0);
    case 'fidelity':
      return new SchemeFidelity(hct, isDark, 0);
    case 'content':
      return new SchemeContent(hct, isDark, 0);
    case 'fruitsalad':
      return new SchemeFruitSalad(hct, isDark, 0);
    case 'rainbow':
      return new SchemeRainbow(hct, isDark, 0);
    case 'neutral':
      return new SchemeNeutral(hct, isDark, 0);
    case 'monochrome':
      return new SchemeMonochrome(hct, isDark, 0);
    case 'tonalspot':
    default:
      return new SchemeTonalSpot(hct, isDark, 0);
  }
}

const stripHash = (hex: string) => hex.replace(/^#/, '').toLowerCase();

export function generateM3SchemeColours(
  seedHex: string,
  mode: SchemeMode,
  variant: M3Variant,
): M3SchemeColours {
  const isDark = mode === 'dark';
  const hct = Hct.fromInt(argbFromHex(seedHex));
  const scheme = makeScheme(hct, isDark, variant);

  const primary = stripHash(hexFromArgb(MaterialDynamicColors.primary.getArgb(scheme)));
  const secondary = stripHash(hexFromArgb(MaterialDynamicColors.secondary.getArgb(scheme)));
  const tertiary = stripHash(hexFromArgb(MaterialDynamicColors.tertiary.getArgb(scheme)));
  const error = stripHash(hexFromArgb(MaterialDynamicColors.error.getArgb(scheme)));
  const onSurface = stripHash(hexFromArgb(MaterialDynamicColors.onSurface.getArgb(scheme)));
  const onSurfaceVariant = stripHash(
    hexFromArgb(MaterialDynamicColors.onSurfaceVariant.getArgb(scheme)),
  );
  const surfaceContainer = stripHash(
    hexFromArgb(MaterialDynamicColors.surfaceContainer.getArgb(scheme)),
  );

  return {
    background: stripHash(hexFromArgb(MaterialDynamicColors.background.getArgb(scheme))),
    onBackground: stripHash(hexFromArgb(MaterialDynamicColors.onBackground.getArgb(scheme))),
    surface: stripHash(hexFromArgb(MaterialDynamicColors.surface.getArgb(scheme))),
    surfaceDim: stripHash(hexFromArgb(MaterialDynamicColors.surfaceDim.getArgb(scheme))),
    surfaceBright: stripHash(hexFromArgb(MaterialDynamicColors.surfaceBright.getArgb(scheme))),
    surfaceContainerLowest: stripHash(
      hexFromArgb(MaterialDynamicColors.surfaceContainerLowest.getArgb(scheme)),
    ),
    surfaceContainerLow: stripHash(
      hexFromArgb(MaterialDynamicColors.surfaceContainerLow.getArgb(scheme)),
    ),
    surfaceContainer,
    surfaceContainerHigh: stripHash(
      hexFromArgb(MaterialDynamicColors.surfaceContainerHigh.getArgb(scheme)),
    ),
    surfaceContainerHighest: stripHash(
      hexFromArgb(MaterialDynamicColors.surfaceContainerHighest.getArgb(scheme)),
    ),
    onSurface,
    surfaceVariant: stripHash(hexFromArgb(MaterialDynamicColors.surfaceVariant.getArgb(scheme))),
    onSurfaceVariant,
    outline: stripHash(hexFromArgb(MaterialDynamicColors.outline.getArgb(scheme))),
    outlineVariant: stripHash(hexFromArgb(MaterialDynamicColors.outlineVariant.getArgb(scheme))),
    inverseSurface: stripHash(hexFromArgb(MaterialDynamicColors.inverseSurface.getArgb(scheme))),
    inverseOnSurface: stripHash(
      hexFromArgb(MaterialDynamicColors.inverseOnSurface.getArgb(scheme)),
    ),
    shadow: '000000',
    scrim: '000000',
    surfaceTint: primary,
    primary,
    onPrimary: stripHash(hexFromArgb(MaterialDynamicColors.onPrimary.getArgb(scheme))),
    primaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.primaryContainer.getArgb(scheme)),
    ),
    onPrimaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.onPrimaryContainer.getArgb(scheme)),
    ),
    inversePrimary: stripHash(hexFromArgb(MaterialDynamicColors.inversePrimary.getArgb(scheme))),
    secondary,
    onSecondary: stripHash(hexFromArgb(MaterialDynamicColors.onSecondary.getArgb(scheme))),
    secondaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.secondaryContainer.getArgb(scheme)),
    ),
    onSecondaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.onSecondaryContainer.getArgb(scheme)),
    ),
    tertiary,
    onTertiary: stripHash(hexFromArgb(MaterialDynamicColors.onTertiary.getArgb(scheme))),
    tertiaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.tertiaryContainer.getArgb(scheme)),
    ),
    onTertiaryContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.onTertiaryContainer.getArgb(scheme)),
    ),
    error,
    onError: stripHash(hexFromArgb(MaterialDynamicColors.onError.getArgb(scheme))),
    errorContainer: stripHash(hexFromArgb(MaterialDynamicColors.errorContainer.getArgb(scheme))),
    onErrorContainer: stripHash(
      hexFromArgb(MaterialDynamicColors.onErrorContainer.getArgb(scheme)),
    ),
    term0: isDark ? '343434' : '4c4f69',
    term1: error,
    term2: primary,
    term3: tertiary,
    term4: secondary,
    term5: stripHash(hexFromArgb(Hct.from((hct.hue + 40) % 360, 55, isDark ? 72 : 42).toInt())),
    term6: primary,
    term7: onSurface,
    term8: onSurfaceVariant,
    term9: error,
    term10: primary,
    term11: tertiary,
    term12: secondary,
    term13: stripHash(hexFromArgb(Hct.from((hct.hue + 75) % 360, 52, isDark ? 78 : 45).toInt())),
    term14: tertiary,
    term15: isDark ? 'ffffff' : surfaceContainer,
  };
}

if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = (ev: MessageEvent<ColorExtractionRequest>) => {
    const { id, pixels, seedHex, mode, variant } = ev.data;
    let resolvedSeed = seedHex ?? '#4f8074';
    if (pixels && pixels.length > 0) {
      const quantized = QuantizerCelebi.quantize(Array.from(pixels), 128);
      const ranked = Score.score(quantized, { desired: 1, fallbackColorARGB: 0xff4f8074 });
      if (ranked.length > 0) {
        resolvedSeed = hexFromArgb(ranked[0]);
      }
    }
    const colours = generateM3SchemeColours(resolvedSeed, mode, variant);
    self.postMessage({ id, seedHex: resolvedSeed, colours });
  };
}
