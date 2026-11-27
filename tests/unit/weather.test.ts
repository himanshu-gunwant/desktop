import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WEATHER_SNAPSHOT,
  fetchTiruchirappalliWeather,
  mapOpenMeteoToSnapshot,
  mapWmoCondition,
  resetWeatherCacheForTest,
} from '@/core/services/weather';

const SAMPLE_PAYLOAD = {
  current: {
    time: '2026-11-27T15:00',
    temperature_2m: 31.4,
    relative_humidity_2m: 58,
    apparent_temperature: 34.2,
    is_day: 1,
    weather_code: 1,
    wind_speed_10m: 12.6,
  },
  hourly: {
    time: [
      '2026-11-27T15:00',
      '2026-11-27T16:00',
      '2026-11-27T17:00',
      '2026-11-27T18:00',
      '2026-11-27T19:00',
      '2026-11-27T20:00',
      '2026-11-27T21:00',
    ],
    weather_code: [1, 1, 2, 3, 3, 0, 0],
    temperature_2m: [31.4, 30.8, 29.9, 28.4, 27.6, 26.8, 26.1],
    precipitation_probability: [10, 10, 15, 25, 20, 5, 5],
  },
  daily: {
    time: ['2026-11-27', '2026-11-28'],
    weather_code: [1, 95],
    temperature_2m_max: [32.1, 29.4],
    temperature_2m_min: [23.8, 22.1],
    sunrise: ['2026-11-27T06:14', '2026-11-28T06:14'],
    sunset: ['2026-11-27T17:48', '2026-11-28T17:48'],
  },
};

describe('Tiruchirappalli Open-Meteo weather service', () => {
  beforeEach(() => {
    localStorage.clear();
    resetWeatherCacheForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps WMO codes cleanly across day/night and storm states', () => {
    expect(mapWmoCondition(0, true)).toEqual({ desc: 'Clear', icon: 'clear_day' });
    expect(mapWmoCondition(0, false)).toEqual({ desc: 'Clear', icon: 'bedtime' });
    expect(mapWmoCondition(95, true)).toEqual({ desc: 'Thunderstorm', icon: 'thunderstorm' });
  });

  it('transforms Open-Meteo response into a Tiruchirappalli WeatherSnapshot', () => {
    const snap = mapOpenMeteoToSnapshot(SAMPLE_PAYLOAD, 1000);
    expect(snap.city).toBe('Tiruchirappalli');
    expect(snap.tempC).toBe(31);
    expect(snap.feelsLikeC).toBe(34);
    expect(snap.humidityPct).toBe(58);
    expect(snap.windKmh).toBe(13);
    expect(snap.sunrise).toBe('06:14');
    expect(snap.sunset).toBe('17:48');
    expect(snap.hourly[0].label).toBe('Now');
    expect(snap.hourly[1].label).toBe('18:00');
    expect(snap.daily[0].label).toBe('Today');
    expect(snap.daily[1].icon).toBe('thunderstorm');
    expect(snap.isLive).toBe(true);
  });

  it('caches fetched data within TTL and falls back gracefully when offline', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(SAMPLE_PAYLOAD), { status: 200 }),
    );

    const first = await fetchTiruchirappalliWeather();
    expect(first.isLive).toBe(true);
    expect(first.tempC).toBe(31);

    const second = await fetchTiruchirappalliWeather();
    expect(second.tempC).toBe(31);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    localStorage.clear();
    resetWeatherCacheForTest();
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline'));
    const fallback = await fetchTiruchirappalliWeather();
    expect(fallback).toEqual(DEFAULT_WEATHER_SNAPSHOT);
  });
});
