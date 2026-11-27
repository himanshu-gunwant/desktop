import type { AppId, Rect, WindowRuleSpec } from '@/core/contracts';

const APP_RULES: Partial<Record<AppId, WindowRuleSpec>> = {
  btop: {
    workspace: 'special:sysmon',
    opaque: true,
    singleton: true,
  },
  music: {
    workspace: 'special:music',
    opaque: false,
    singleton: true,
  },
  qalculate: {
    floating: true,
    sizePercent: [32, 58],
  },
  nexus: {
    floating: true,
    sizePercent: [64, 76],
    singleton: true,
  },
  shortcuts: {
    floating: true,
    sizePercent: [60, 72],
    singleton: true,
  },
};

export function getWindowRulesForApp(appId: AppId, custom?: WindowRuleSpec): WindowRuleSpec {
  const cleanCustom: WindowRuleSpec = {};
  if (custom) {
    for (const [key, val] of Object.entries(custom) as Array<[keyof WindowRuleSpec, unknown]>) {
      if (val !== undefined) {
        (cleanCustom as Record<string, unknown>)[key] = val;
      }
    }
  }
  return {
    ...APP_RULES[appId],
    ...cleanCustom,
  };
}

export function computeCenteredFloatRect(
  viewportW: number,
  viewportH: number,
  reserved: [number, number, number, number],
  sizePercent: [number, number] = [55, 70],
): Rect {
  const [left, top, right, bottom] = reserved;
  const usableW = Math.max(320, viewportW - left - right);
  const usableH = Math.max(240, viewportH - top - bottom);
  const width = Math.min(usableW - 24, Math.max(300, Math.round((usableW * sizePercent[0]) / 100)));
  const height = Math.min(usableH - 24, Math.max(220, Math.round((usableH * sizePercent[1]) / 100)));
  return {
    x: Math.round(left + (usableW - width) / 2),
    y: Math.round(top + (usableH - height) / 2),
    width,
    height,
  };
}

export function computePipRect(
  viewportW: number,
  viewportH: number,
  currentRect: Rect,
): Rect {
  const targetH = Math.max(180, Math.round(viewportH / 4));
  const aspect = currentRect.height > 0 ? currentRect.width / currentRect.height : 16 / 10;
  const targetW = Math.max(260, Math.min(520, Math.round(targetH * aspect)));
  const offset = Math.round(Math.min(viewportW, viewportH) * 0.03);
  return {
    x: Math.max(80, viewportW - targetW - offset),
    y: Math.max(20, viewportH - targetH - offset),
    width: targetW,
    height: targetH,
  };
}
