import { useEffect, useState } from 'react';

export interface WeatherSlot {
  label: string;
  subLabel: string;
  icon: string;
  tempC: number;
  minC: number;
  maxC: number;
  precip: number;
  desc: string;
}

export interface WeatherSnapshot {
  city: string;
  tempC: number;
  feelsLikeC: number;
  humidityPct: number;
  windKmh: number;
  windDesc: string;
  desc: string;
  icon: string;
  sunrise: string;
  sunset: string;
  highC: number;
  lowC: number;
  hourly: WeatherSlot[];
  daily: WeatherSlot[];
  isLive: boolean;
  fetchedAt: number;
}

const TRICHY_LAT = 10.7905;
const TRICHY_LON = 78.7047;
const OPEN_METEO_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${TRICHY_LAT}&longitude=${TRICHY_LON}` +
  '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
  '&hourly=weather_code,temperature_2m,precipitation_probability' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset' +
  '&timezone=auto&forecast_days=7';

const WEATHER_CACHE_KEY = 'cel-weather-cache-v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

export const DEFAULT_WEATHER_SNAPSHOT: WeatherSnapshot = {
  city: 'Tiruchirappalli',
  tempC: 28,
  feelsLikeC: 30,
  humidityPct: 62,
  windKmh: 14,
  windDesc: 'Gentle Breeze',
  desc: 'Partly Cloudy',
  icon: 'partly_cloudy_day',
  sunrise: '06:14',
  sunset: '17:48',
  highC: 31,
  lowC: 23,
  hourly: [
    { label: 'Now', subLabel: '28°', icon: 'partly_cloudy_day', tempC: 28, minC: 24, maxC: 31, precip: 10, desc: 'Partly Cloudy' },
    { label: '15:00', subLabel: '30°', icon: 'clear_day', tempC: 30, minC: 24, maxC: 31, precip: 5, desc: 'Clear' },
    { label: '18:00', subLabel: '27°', icon: 'partly_cloudy_day', tempC: 27, minC: 24, maxC: 30, precip: 15, desc: 'Partly Cloudy' },
    { label: '21:00', subLabel: '25°', icon: 'cloud', tempC: 25, minC: 23, maxC: 27, precip: 20, desc: 'Overcast' },
    { label: '00:00', subLabel: '24°', icon: 'rainy', tempC: 24, minC: 22, maxC: 25, precip: 45, desc: 'Showers' },
    { label: '03:00', subLabel: '23°', icon: 'foggy', tempC: 23, minC: 22, maxC: 24, precip: 25, desc: 'Mist' },
  ],
  daily: [
    { label: 'Today', subLabel: 'Today', icon: 'partly_cloudy_day', tempC: 28, minC: 23, maxC: 31, precip: 15, desc: 'Partly Cloudy' },
    { label: 'Sat', subLabel: '+1d', icon: 'clear_day', tempC: 31, minC: 24, maxC: 32, precip: 5, desc: 'Clear' },
    { label: 'Sun', subLabel: '+2d', icon: 'rainy', tempC: 26, minC: 22, maxC: 28, precip: 65, desc: 'Showers' },
    { label: 'Mon', subLabel: '+3d', icon: 'thunderstorm', tempC: 25, minC: 22, maxC: 27, precip: 80, desc: 'Thunderstorm' },
    { label: 'Tue', subLabel: '+4d', icon: 'cloud', tempC: 27, minC: 22, maxC: 29, precip: 25, desc: 'Overcast' },
    { label: 'Wed', subLabel: '+5d', icon: 'partly_cloudy_day', tempC: 29, minC: 23, maxC: 30, precip: 10, desc: 'Partly Cloudy' },
    { label: 'Thu', subLabel: '+6d', icon: 'clear_day', tempC: 30, minC: 23, maxC: 32, precip: 5, desc: 'Clear' },
  ],
  isLive: false,
  fetchedAt: 0,
};

export function mapWmoCondition(code: number, isDay = true): { desc: string; icon: string } {
  if (code === 0) return { desc: 'Clear', icon: isDay ? 'clear_day' : 'bedtime' };
  if (code === 1 || code === 2) return { desc: 'Partly Cloudy', icon: isDay ? 'partly_cloudy_day' : 'bedtime' };
  if (code === 3) return { desc: 'Overcast', icon: 'cloud' };
  if (code === 45 || code === 48) return { desc: 'Foggy', icon: 'foggy' };
  if (code >= 51 && code <= 57) return { desc: 'Drizzle', icon: 'rainy' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { desc: 'Rainy', icon: 'rainy' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { desc: 'Snow', icon: 'cloud' };
  if (code >= 95) return { desc: 'Thunderstorm', icon: 'thunderstorm' };
  return { desc: 'Partly Cloudy', icon: 'partly_cloudy_day' };
}

function describeWind(kmh: number): string {
  if (kmh < 8) return 'Calm';
  if (kmh < 20) return 'Gentle Breeze';
  if (kmh < 35) return 'Moderate Breeze';
  return 'Breezy';
}

function formatClockHhMm(iso: string | undefined, fallback: string): string {
  if (!iso) return fallback;
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : fallback;
}

export interface OpenMeteoPayload {
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    apparent_temperature?: number;
    is_day?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  hourly?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    sunrise?: string[];
    sunset?: string[];
  };
}

export function mapOpenMeteoToSnapshot(payload: OpenMeteoPayload, nowMs = Date.now()): WeatherSnapshot {
  const cur = payload.current;
  if (!cur || typeof cur.temperature_2m !== 'number') {
    throw new Error('Invalid Open-Meteo payload');
  }

  const isDay = cur.is_day !== 0;
  const curCond = mapWmoCondition(cur.weather_code ?? 2, isDay);
  const tempC = Math.round(cur.temperature_2m);
  const feelsLikeC = Math.round(cur.apparent_temperature ?? cur.temperature_2m);
  const humidityPct = Math.round(cur.relative_humidity_2m ?? 60);
  const windKmh = Math.round(cur.wind_speed_10m ?? 10);

  const dailyTimes = payload.daily?.time ?? [];
  const dailyCodes = payload.daily?.weather_code ?? [];
  const dailyMax = payload.daily?.temperature_2m_max ?? [];
  const dailyMin = payload.daily?.temperature_2m_min ?? [];

  const sunrise = formatClockHhMm(payload.daily?.sunrise?.[0], '06:14');
  const sunset = formatClockHhMm(payload.daily?.sunset?.[0], '17:48');

  const daily: WeatherSlot[] = dailyTimes.slice(0, 7).map((isoDate, idx) => {
    const dt = new Date(`${isoDate}T12:00:00`);
    const cond = mapWmoCondition(dailyCodes[idx] ?? 2, true);
    const maxC = Math.round(dailyMax[idx] ?? tempC);
    const minC = Math.round(dailyMin[idx] ?? tempC - 4);
    const label = idx === 0 ? 'Today' : dt.toLocaleDateString('en-US', { weekday: 'short' });
    const subLabel = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return {
      label,
      subLabel,
      icon: cond.icon,
      tempC: maxC,
      minC,
      maxC,
      precip: 0,
      desc: cond.desc,
    };
  });

  const hTimes = payload.hourly?.time ?? [];
  const hCodes = payload.hourly?.weather_code ?? [];
  const hTemps = payload.hourly?.temperature_2m ?? [];
  const hPrecip = payload.hourly?.precipitation_probability ?? [];
  const curHourPrefix = cur.time?.slice(0, 13);
  let startIdx = curHourPrefix ? hTimes.findIndex((t) => t.startsWith(curHourPrefix)) : 0;
  if (startIdx < 0) startIdx = 0;

  const hourly: WeatherSlot[] = [];
  for (let offset = 0; offset < 6; offset++) {
    const idx = startIdx + offset * 3;
    if (idx >= hTimes.length) break;
    const hhmm = formatClockHhMm(hTimes[idx], '12:00');
    const hourNum = Number(hhmm.slice(0, 2));
    const slotIsDay = hourNum >= 6 && hourNum < 18;
    const cond = mapWmoCondition(hCodes[idx] ?? 2, slotIsDay);
    const hTemp = Math.round(hTemps[idx] ?? tempC);
    const precip = Math.round(hPrecip[idx] ?? 0);
    hourly.push({
      label: offset === 0 ? 'Now' : hhmm,
      subLabel: `${hTemp}°`,
      icon: cond.icon,
      tempC: hTemp,
      minC: hTemp,
      maxC: hTemp,
      precip,
      desc: cond.desc,
    });
  }

  return {
    city: 'Tiruchirappalli',
    tempC,
    feelsLikeC,
    humidityPct,
    windKmh,
    windDesc: describeWind(windKmh),
    desc: curCond.desc,
    icon: curCond.icon,
    sunrise,
    sunset,
    highC: daily[0]?.maxC ?? Math.max(tempC, 31),
    lowC: daily[0]?.minC ?? Math.min(tempC, 23),
    hourly: hourly.length > 0 ? hourly : DEFAULT_WEATHER_SNAPSHOT.hourly,
    daily: daily.length > 0 ? daily : DEFAULT_WEATHER_SNAPSHOT.daily,
    isLive: true,
    fetchedAt: nowMs,
  };
}

let memoryCache: WeatherSnapshot | null = null;
let inflightRequest: Promise<WeatherSnapshot> | null = null;

function readStoredCache(): WeatherSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherSnapshot;
    if (parsed && typeof parsed.tempC === 'number' && typeof parsed.fetchedAt === 'number') {
      return parsed;
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

function writeStoredCache(snapshot: WeatherSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota issues
  }
}

export function resetWeatherCacheForTest(): void {
  memoryCache = null;
  inflightRequest = null;
}

export async function fetchTiruchirappalliWeather(force = false): Promise<WeatherSnapshot> {
  const cached = memoryCache ?? readStoredCache();
  if (cached) {
    memoryCache = cached;
    if (!force && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return cached;
    }
  }

  if (inflightRequest) return inflightRequest;

  inflightRequest = (async () => {
    try {
      const res = await fetch(OPEN_METEO_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as OpenMeteoPayload;
      const snapshot = mapOpenMeteoToSnapshot(json);
      memoryCache = snapshot;
      writeStoredCache(snapshot);
      return snapshot;
    } catch {
      return cached ?? DEFAULT_WEATHER_SNAPSHOT;
    } finally {
      inflightRequest = null;
    }
  })();

  return inflightRequest;
}

export function useWeather(active: boolean): WeatherSnapshot {
  const [weather, setWeather] = useState<WeatherSnapshot>(
    () => memoryCache ?? readStoredCache() ?? DEFAULT_WEATHER_SNAPSHOT,
  );

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void fetchTiruchirappalliWeather().then((next) => {
      if (!cancelled) setWeather(next);
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  return weather;
}
