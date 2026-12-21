import AsyncStorage from '@react-native-async-storage/async-storage';

const WEATHER_CACHE_KEY = '@safefamily_cached_weather';

export interface HourlyForecastItem {
  timeLabel: string;
  tempC: number;
  precipProb: number;
  condition: string;
  emoji: string;
}

export interface DailyForecastItem {
  dayLabel: string;
  date: string;
  maxC: number;
  minC: number;
  precipProb: number;
  condition: string;
  emoji: string;
}

export interface LiveWeatherData {
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  windKmh: number;
  precipitationMm: number;
  weatherCode: number;
  condition: string;
  emoji: string;
  isSevere: boolean;
  severeAlert: string | null;
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  updatedAt: number;
  source: string;
  latitude: number;
  longitude: number;
}

function mapWmoCode(code: number, isDay: number = 1): { condition: string; emoji: string; isSevere: boolean; severeAlert: string | null } {
  if (code >= 95) {
    return {
      condition: code === 99 ? 'Severe Thunderstorm & Hail' : 'Thunderstorm',
      emoji: '⛈️',
      isSevere: true,
      severeAlert: 'Active thunderstorm alert nearby — stay indoors and check on travelers.',
    };
  }
  if (code >= 80 && code <= 82) {
    return {
      condition: code === 82 ? 'Violent Rain Showers' : 'Rain Showers',
      emoji: '🌦️',
      isSevere: code === 82,
      severeAlert: code === 82 ? 'Heavy rain showers reported — watch for slippery roads and flooding.' : null,
    };
  }
  if (code >= 85 && code <= 86) {
    return {
      condition: 'Snow Showers',
      emoji: '🌨️',
      isSevere: code === 86,
      severeAlert: code === 86 ? 'Heavy snow showers — reduced visibility and icy roads.' : null,
    };
  }
  if (code >= 71 && code <= 77) {
    return {
      condition: code >= 75 ? 'Heavy Snow' : 'Snow',
      emoji: '❄️',
      isSevere: code >= 75,
      severeAlert: code >= 75 ? 'Heavy snowfall alert — plan extra travel time.' : null,
    };
  }
  if (code >= 66 && code <= 67) {
    return {
      condition: 'Freezing Rain',
      emoji: '🧊',
      isSevere: true,
      severeAlert: 'Freezing rain advisory — hazardous road conditions.',
    };
  }
  if (code >= 61 && code <= 65) {
    return {
      condition: code === 65 ? 'Heavy Rain' : code === 63 ? 'Moderate Rain' : 'Light Rain',
      emoji: '🌧️',
      isSevere: code === 65,
      severeAlert: code === 65 ? 'Heavy rain advisory — avoid flooded underpasses.' : null,
    };
  }
  if (code >= 51 && code <= 57) {
    return {
      condition: 'Drizzle',
      emoji: '🌦️',
      isSevere: false,
      severeAlert: null,
    };
  }
  if (code === 45 || code === 48) {
    return {
      condition: 'Foggy',
      emoji: '🌫️',
      isSevere: false,
      severeAlert: null,
    };
  }
  if (code === 3) return { condition: 'Overcast', emoji: '☁️', isSevere: false, severeAlert: null };
  if (code === 2) return { condition: 'Partly Cloudy', emoji: isDay ? '⛅' : '☁️', isSevere: false, severeAlert: null };
  if (code === 1) return { condition: 'Mostly Clear', emoji: isDay ? '🌤️' : '🌙', isSevere: false, severeAlert: null };
  return { condition: 'Clear Sky', emoji: isDay ? '☀️' : '🌙', isSevere: false, severeAlert: null };
}

function formatHourLabel(isoTime: string): string {
  const match = isoTime.match(/T(\d{2}):/);
  if (!match) return isoTime;
  const h = parseInt(match[1], 10);
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h > 12 ? `${h - 12} PM` : `${h} AM`;
}

function formatDayLabel(isoDate: string, idx: number): string {
  if (idx === 0) return 'Today';
  if (idx === 1) return 'Tomorrow';
  const d = new Date(`${isoDate}T12:00:00`);
  if (isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, { weekday: 'short' });
}

export class WeatherService {
  public static async getCachedWeather(): Promise<LiveWeatherData | null> {
    try {
      const raw = await AsyncStorage.getItem(WEATHER_CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as LiveWeatherData;
    } catch {
      return null;
    }
  }

  public static async fetchWeather(latitude: number, longitude: number): Promise<LiveWeatherData | null> {
    const lat = Number.isFinite(latitude) ? Number(latitude.toFixed(4)) : 28.1882;
    const lng = Number.isFinite(longitude) ? Number(longitude.toFixed(4)) : 84.0621;

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m` +
      `&hourly=temperature_2m,precipitation_probability,weather_code` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&forecast_days=5`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!resp.ok) {
        throw new Error(`Open-Meteo HTTP ${resp.status}`);
      }

      const data: any = await resp.json();
      const cur = data?.current || {};
      const code = Number(cur.weather_code ?? 0);
      const isDay = Number(cur.is_day ?? 1);
      const mapped = mapWmoCode(code, isDay);

      // Hourly: next 8 hours from current hour
      const hourlyTimes: string[] = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
      const hourlyTemps: number[] = Array.isArray(data?.hourly?.temperature_2m) ? data.hourly.temperature_2m : [];
      const hourlyProbs: number[] = Array.isArray(data?.hourly?.precipitation_probability) ? data.hourly.precipitation_probability : [];
      const hourlyCodes: number[] = Array.isArray(data?.hourly?.weather_code) ? data.hourly.weather_code : [];

      const curTimeStr: string = typeof cur.time === 'string' ? cur.time.slice(0, 13) : '';
      let startIdx = hourlyTimes.findIndex((t) => t.slice(0, 13) >= curTimeStr);
      if (startIdx < 0) startIdx = 0;

      const hourly: HourlyForecastItem[] = [];
      for (let i = startIdx; i < Math.min(hourlyTimes.length, startIdx + 8); i++) {
        const hMap = mapWmoCode(Number(hourlyCodes[i] ?? code), 1);
        hourly.push({
          timeLabel: i === startIdx ? 'Now' : formatHourLabel(hourlyTimes[i]),
          tempC: Math.round(Number(hourlyTemps[i] ?? cur.temperature_2m ?? 0)),
          precipProb: Math.round(Number(hourlyProbs[i] ?? 0)),
          condition: hMap.condition,
          emoji: hMap.emoji,
        });
      }

      // Daily: 5-day forecast
      const dailyTimes: string[] = Array.isArray(data?.daily?.time) ? data.daily.time : [];
      const dailyMax: number[] = Array.isArray(data?.daily?.temperature_2m_max) ? data.daily.temperature_2m_max : [];
      const dailyMin: number[] = Array.isArray(data?.daily?.temperature_2m_min) ? data.daily.temperature_2m_min : [];
      const dailyProb: number[] = Array.isArray(data?.daily?.precipitation_probability_max) ? data.daily.precipitation_probability_max : [];
      const dailyCodes: number[] = Array.isArray(data?.daily?.weather_code) ? data.daily.weather_code : [];

      const daily: DailyForecastItem[] = dailyTimes.slice(0, 5).map((dateStr, idx) => {
        const dMap = mapWmoCode(Number(dailyCodes[idx] ?? 0), 1);
        return {
          dayLabel: formatDayLabel(dateStr, idx),
          date: dateStr,
          maxC: Math.round(Number(dailyMax[idx] ?? cur.temperature_2m ?? 0)),
          minC: Math.round(Number(dailyMin[idx] ?? cur.temperature_2m ?? 0)),
          precipProb: Math.round(Number(dailyProb[idx] ?? 0)),
          condition: dMap.condition,
          emoji: dMap.emoji,
        };
      });

      const weather: LiveWeatherData = {
        temperatureC: Math.round(Number(cur.temperature_2m ?? 0)),
        feelsLikeC: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
        humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        windKmh: Math.round(Number(cur.wind_speed_10m ?? 0)),
        precipitationMm: Number(Number(cur.precipitation ?? 0).toFixed(1)),
        weatherCode: code,
        condition: mapped.condition,
        emoji: mapped.emoji,
        isSevere: mapped.isSevere,
        severeAlert: mapped.severeAlert,
        hourly,
        daily,
        updatedAt: Date.now(),
        source: 'Open-Meteo Live',
        latitude: lat,
        longitude: lng,
      };

      await AsyncStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(weather)).catch(() => {});
      return weather;
    } catch {
      clearTimeout(timeoutId);
      const cached = await this.getCachedWeather();
      if (cached) {
        return { ...cached, source: `${cached.source.replace(' (Cached)', '')} (Cached)` };
      }
      return null;
    }
  }
}
