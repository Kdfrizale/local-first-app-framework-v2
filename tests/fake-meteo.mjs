// A stand-in for Open-Meteo: forecast, 20-year archive and place search, with
// frost until April 15 and from October 25.
import { addDays } from '../apps/garden/model.js';

export function fakeMeteo(today) {
  const state = { offline: false, archiveDown: false, calls: [], soon: {} };
  const forecast = () => {
    const dates = Array.from({ length: 41 }, (_, i) => addDays(today, i - 31));
    const col = (fn) => dates.map(fn);
    const rainy = (d) => d === addDays(today, -12) || d === addDays(today, 3);
    return {
      timezone: 'America/New_York',
      current: { temperature_2m: 24, weather_code: 1, relative_humidity_2m: 55, wind_speed_10m: 8 },
      daily: {
        time: dates,
        weather_code: col((d) => (rainy(d) ? 63 : 1)),
        temperature_2m_max: col((d) => state.soon[d]?.tmax ?? 27),
        temperature_2m_min: col((d) => state.soon[d]?.tmin ?? 14),
        precipitation_sum: col((d) => (rainy(d) ? 14 : 0)),
        precipitation_probability_max: col((d) => (rainy(d) ? 85 : 10)),
        et0_fao_evapotranspiration: col(() => 4.6),
      },
      hourly: { time: col((d) => `${d}T12:00`), soil_temperature_6cm: col(() => 19) },
    };
  };
  const archive = () => {
    const time = [];
    const lows = [];
    for (let d = '2006-01-01'; d <= '2026-12-31'; d = addDays(d, 1)) {
      const md = d.slice(5);
      time.push(d);
      lows.push(md === '01-15' ? -15 : md <= '04-15' || md >= '10-25' ? -2 : 9);
    }
    return { daily: { time, temperature_2m_min: lows } };
  };
  state.attach = (context) => context.route(/https:\/\/(api|archive-api|geocoding-api)\.open-meteo\.com\//, async (route) => {
    const url = new URL(route.request().url());
    if (state.offline) return route.abort('internetdisconnected');
    state.calls.push(url);
    if (state.archiveDown && url.host.startsWith('archive')) return route.fulfill({ status: 500, json: {}, headers: { 'access-control-allow-origin': '*' } });
    const body = url.host.startsWith('archive') ? archive() : url.host.startsWith('geocoding')
      ? { results: [{ name: 'Richmond', admin1: 'Virginia', country_code: 'US', latitude: 37.5538, longitude: -77.4603, timezone: 'America/New_York' }] }
      : forecast();
    await route.fulfill({ json: body, headers: { 'access-control-allow-origin': '*' } });
  });
  return state;
}
