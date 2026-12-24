// Weather from Open-Meteo (free, no key, CC BY 4.0). Everything is fetched and
// stored in metric; the screen converts. Only the garden's rough position (about
// a kilometre) is sent. Pure apart from fetch, so remind.mjs uses it too.

import { climateFrom, addDays } from './model.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const SEARCH = 'https://geocoding-api.open-meteo.com/v1/search';

export const roundPos = (n) => Math.round(n * 100) / 100;

async function get(base, params, fetcher = fetch) {
  const res = await fetcher(`${base}?${new URLSearchParams(params)}`);
  if (!res.ok) {
    const why = await res.json().then((x) => x.reason, () => '');
    throw new Error(res.status === 429 ? 'The weather service is busy. Try again in a few minutes.' : `The weather service said no (${res.status}). ${why ?? ''}`.trim());
  }
  return res.json();
}

/** 31 days back and 10 ahead, as tidy daily rows. */
export async function fetchWeather({ lat, lon }, fetcher) {
  const raw = await get(FORECAST, {
    latitude: roundPos(lat), longitude: roundPos(lon), timezone: 'auto', past_days: 31, forecast_days: 10,
    current: 'temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration',
    hourly: 'soil_temperature_6cm',
  }, fetcher);
  return tidyForecast(raw);
}

export function tidyForecast(raw) {
  const d = raw.daily;
  const soil = new Map();
  for (let i = 0; i < (raw.hourly?.time.length ?? 0); i++) {
    const v = raw.hourly.soil_temperature_6cm[i];
    if (v == null) continue;
    const day = raw.hourly.time[i].slice(0, 10);
    const s = soil.get(day) ?? [0, 0];
    soil.set(day, [s[0] + v, s[1] + 1]);
  }
  return {
    tz: raw.timezone,
    now: raw.current ? { temp: raw.current.temperature_2m, code: raw.current.weather_code, humidity: raw.current.relative_humidity_2m, wind: raw.current.wind_speed_10m } : null,
    days: d.time.map((date, i) => ({
      date,
      code: d.weather_code[i],
      tmax: d.temperature_2m_max[i],
      tmin: d.temperature_2m_min[i],
      rain: d.precipitation_sum[i] ?? 0,
      prob: d.precipitation_probability_max[i],
      et0: d.et0_fao_evapotranspiration[i],
      soil: soil.has(date) ? soil.get(date)[0] / soil.get(date)[1] : null,
    })).filter((day) => day.tmax != null && day.tmin != null),
  };
}

/** Frost dates and zone from the last 20 full years of daily lows. */
export async function fetchClimate({ lat, lon }, today, fetcher) {
  const year = Number(today.slice(0, 4)) - 1;
  const raw = await get(ARCHIVE, {
    latitude: roundPos(lat), longitude: roundPos(lon), timezone: 'auto',
    start_date: `${year - 19}-01-01`, end_date: today < `${year + 1}-01-08` ? addDays(today, -8) : `${year}-12-31`,
    daily: 'temperature_2m_min',
  }, fetcher);
  return climateFrom(raw.daily.time, raw.daily.temperature_2m_min, lat);
}

/** Towns and postal codes by name. */
export async function searchPlaces(name, fetcher) {
  const raw = await get(SEARCH, { name, count: 6, language: 'en', format: 'json' }, fetcher);
  return (raw.results ?? []).map((r) => ({
    lat: r.latitude, lon: r.longitude, tz: r.timezone,
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
  }));
}

// WMO weather codes.
export function look(code) {
  if (code === 0) return ['☀️', 'Clear'];
  if (code <= 2) return ['🌤️', 'Partly cloudy'];
  if (code === 3) return ['☁️', 'Cloudy'];
  if (code <= 48) return ['🌫️', 'Fog'];
  if (code <= 57) return ['🌦️', 'Drizzle'];
  if (code <= 67) return ['🌧️', 'Rain'];
  if (code <= 77) return ['🌨️', 'Snow'];
  if (code <= 82) return ['🌧️', 'Showers'];
  if (code <= 86) return ['🌨️', 'Snow showers'];
  return ['⛈️', 'Thunderstorm'];
}
