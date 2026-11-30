import type { AthleteSettings, Ride, RideSplit, RideSummary, TrackPoint } from '../types/ride';
import {
  computeRideSummary,
  downsampleTrackPoints,
  populatePointGrades,
} from './analytics';

const STRAVA_STORAGE_KEY = 'etapa_strava_config_v1';
const STRAVA_AUTH_URL = 'https://www.strava.com/oauth/authorize';
const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_API_BASE = 'https://www.strava.com/api/v3';

const CYCLING_ACTIVITY_TYPES = new Set([
  'Ride',
  'VirtualRide',
  'GravelRide',
  'MountainBikeRide',
]);

export interface StravaConfig {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  athleteName?: string;
}

export interface StravaActivitySummary {
  id: number;
  name: string;
  type: string;
  sport_type?: string;
  start_date: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  average_speed?: number;
  max_speed?: number;
  average_watts?: number;
  weighted_average_watts?: number;
  max_watts?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  kilojoules?: number;
  calories?: number;
  location_city?: string | null;
  location_state?: string | null;
  location_country?: string | null;
  trainer?: boolean;
}

interface StravaTokenResponse {
  token_type?: string;
  expires_at?: number;
  expires_in?: number;
  refresh_token?: string;
  access_token?: string;
  athlete?: {
    id?: number;
    username?: string;
    firstname?: string;
    lastname?: string;
  };
  message?: string;
}

interface StravaStream<T> {
  data: T[];
  series_type?: string;
  original_size?: number;
  resolution?: string;
}

interface StravaStreamsResponse {
  time?: StravaStream<number>;
  distance?: StravaStream<number>;
  latlng?: StravaStream<[number, number]>;
  altitude?: StravaStream<number>;
  watts?: StravaStream<number>;
  heartrate?: StravaStream<number>;
  cadence?: StravaStream<number>;
  velocity_smooth?: StravaStream<number>;
}

interface StravaLap {
  id?: number;
  name?: string;
  elapsed_time?: number;
  moving_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  average_speed?: number;
  average_watts?: number;
  average_heartrate?: number;
  average_cadence?: number;
}

export class StravaApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'StravaApiError';
    this.status = status;
  }
}

export function loadStravaConfig(): StravaConfig | null {
  try {
    const raw = window.localStorage.getItem(STRAVA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StravaConfig>;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      clientId: typeof parsed.clientId === 'string' ? parsed.clientId : '',
      clientSecret: typeof parsed.clientSecret === 'string' ? parsed.clientSecret : '',
      accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : '',
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
      athleteName: typeof parsed.athleteName === 'string' ? parsed.athleteName : undefined,
    };
  } catch {
    return null;
  }
}

export function saveStravaConfig(config: StravaConfig): void {
  try {
    window.localStorage.setItem(STRAVA_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully
  }
}

export function clearStravaConfig(): void {
  try {
    window.localStorage.removeItem(STRAVA_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function buildStravaAuthUrl(clientId: string, redirectUri: string): string {
  const url = new URL(STRAVA_AUTH_URL);
  url.searchParams.set('client_id', clientId.trim());
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('approval_prompt', 'auto');
  url.searchParams.set('scope', 'read,activity:read_all');
  return url.toString();
}

function buildSpanishHttpError(status: number, bodyText: string, context: 'oauth' | 'api'): StravaApiError {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText) as { message?: string };
    if (parsed?.message) detail = parsed.message;
  } catch {
    // Keep empty detail when body is not JSON
  }

  if (status === 401) {
    return new StravaApiError(
      'Token de Strava inválido o expirado (401). Vuelve a autorizar tu cuenta o pega un Access Token vigente.',
      401,
    );
  }
  if (status === 403) {
    return new StravaApiError(
      'Permisos insuficientes en Strava (403). Verifica que la autorización incluya el permiso activity:read_all.',
      403,
    );
  }
  if (status === 429) {
    return new StravaApiError(
      'Se alcanzó el límite de peticiones de Strava (429). Espera unos 15 minutos antes de volver a intentarlo.',
      429,
    );
  }
  if (status === 400 && context === 'oauth') {
    return new StravaApiError(
      `No se pudo completar el intercambio OAuth con Strava (400). Revisa Client ID, Client Secret y el Authorization Callback Domain.${detail ? ` (${detail})` : ''}`,
      400,
    );
  }
  return new StravaApiError(
    `Error de Strava (${status})${detail ? `: ${detail}` : '.'}`,
    status,
  );
}

async function stravaFetch(input: string, init?: RequestInit, context: 'oauth' | 'api' = 'api'): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch {
    throw new StravaApiError(
      'No se pudo conectar con Strava desde el navegador (posible bloqueo de CORS, red o extensión). Verifica tu conexión o usa un Access Token directo si estás probando.',
    );
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw buildSpanishHttpError(response.status, text, context);
  }

  return response;
}

function formatAthleteName(athlete?: StravaTokenResponse['athlete']): string | undefined {
  if (!athlete) return undefined;
  const full = [athlete.firstname, athlete.lastname].filter(Boolean).join(' ').trim();
  return full || athlete.username || undefined;
}

export async function exchangeStravaCode(
  clientId: string,
  clientSecret: string,
  code: string,
): Promise<StravaConfig> {
  const cleanId = clientId.trim();
  const cleanSecret = clientSecret.trim();
  const cleanCode = code.trim();

  if (!cleanId || !cleanSecret) {
    throw new StravaApiError('Debes indicar tu Client ID y Client Secret de Strava antes de intercambiar el código.');
  }
  if (!cleanCode) {
    throw new StravaApiError('El código de autorización OAuth está vacío.');
  }

  const body = new URLSearchParams({
    client_id: cleanId,
    client_secret: cleanSecret,
    code: cleanCode,
    grant_type: 'authorization_code',
  });

  const response = await stravaFetch(
    STRAVA_TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    'oauth',
  );

  const data = (await response.json()) as StravaTokenResponse;
  if (!data.access_token || !data.refresh_token || !data.expires_at) {
    throw new StravaApiError('Strava respondió sin tokens válidos durante el intercambio OAuth.');
  }

  const config: StravaConfig = {
    clientId: cleanId,
    clientSecret: cleanSecret,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at,
    athleteName: formatAthleteName(data.athlete),
  };

  saveStravaConfig(config);
  return config;
}

export async function refreshStravaTokenIfNeeded(config: StravaConfig): Promise<StravaConfig> {
  if (!config.accessToken) {
    throw new StravaApiError('No hay ningún Access Token de Strava guardado.');
  }

  // Direct manual access tokens may not have OAuth refresh credentials
  if (!config.refreshToken || !config.clientId || !config.clientSecret || !config.expiresAt) {
    return config;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (config.expiresAt > nowSec + 60) {
    return config;
  }

  const body = new URLSearchParams({
    client_id: config.clientId.trim(),
    client_secret: config.clientSecret.trim(),
    grant_type: 'refresh_token',
    refresh_token: config.refreshToken,
  });

  const response = await stravaFetch(
    STRAVA_TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    'oauth',
  );

  const data = (await response.json()) as StravaTokenResponse;
  if (!data.access_token) {
    throw new StravaApiError('No se pudo renovar el token de Strava automáticamente.');
  }

  const updated: StravaConfig = {
    ...config,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? config.refreshToken,
    expiresAt: data.expires_at ?? config.expiresAt,
    athleteName: formatAthleteName(data.athlete) ?? config.athleteName,
  };

  saveStravaConfig(updated);
  return updated;
}

export async function fetchStravaActivities(
  accessToken: string,
  perPage = 30,
): Promise<StravaActivitySummary[]> {
  const token = accessToken.trim();
  if (!token) {
    throw new StravaApiError('Falta el Access Token de Strava.');
  }

  const url = `${STRAVA_API_BASE}/athlete/activities?per_page=${encodeURIComponent(String(perPage))}`;
  const response = await stravaFetch(
    url,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    'api',
  );

  const activities = (await response.json()) as StravaActivitySummary[];
  if (!Array.isArray(activities)) {
    throw new StravaApiError('Formato inesperado al consultar las actividades de Strava.');
  }

  return activities.filter((act) => {
    const sport = act.sport_type || act.type;
    return CYCLING_ACTIVITY_TYPES.has(sport) || CYCLING_ACTIVITY_TYPES.has(act.type);
  });
}

function mapStreamsToTrackPoints(streams: StravaStreamsResponse): TrackPoint[] {
  const timeData = streams.time?.data;
  if (!timeData || timeData.length === 0) {
    return [];
  }

  const distanceData = streams.distance?.data;
  const latlngData = streams.latlng?.data;
  const altitudeData = streams.altitude?.data;
  const wattsData = streams.watts?.data;
  const hrData = streams.heartrate?.data;
  const cadenceData = streams.cadence?.data;
  const velocityData = streams.velocity_smooth?.data;

  const baseTime = timeData[0] ?? 0;
  const points: TrackPoint[] = new Array(timeData.length);

  for (let i = 0; i < timeData.length; i++) {
    const timeSec = Math.max(0, timeData[i] - baseTime);
    const distanceM = distanceData && typeof distanceData[i] === 'number' ? distanceData[i] : 0;

    const coords = latlngData?.[i];
    const lat =
      coords && typeof coords[0] === 'number' && Number.isFinite(coords[0]) ? coords[0] : undefined;
    const lon =
      coords && typeof coords[1] === 'number' && Number.isFinite(coords[1]) ? coords[1] : undefined;

    const elevationM =
      altitudeData && typeof altitudeData[i] === 'number' && Number.isFinite(altitudeData[i])
        ? altitudeData[i]
        : undefined;

    const powerW =
      wattsData && typeof wattsData[i] === 'number' && Number.isFinite(wattsData[i])
        ? Math.max(0, Math.round(wattsData[i]))
        : undefined;

    const heartRateBpm =
      hrData && typeof hrData[i] === 'number' && Number.isFinite(hrData[i]) && hrData[i] > 0
        ? Math.round(hrData[i])
        : undefined;

    const cadenceRpm =
      cadenceData && typeof cadenceData[i] === 'number' && Number.isFinite(cadenceData[i])
        ? Math.max(0, Math.round(cadenceData[i]))
        : undefined;

    let speedKmh: number | undefined;
    if (velocityData && typeof velocityData[i] === 'number' && Number.isFinite(velocityData[i])) {
      speedKmh = Math.round(Math.max(0, velocityData[i] * 3.6) * 10) / 10;
    } else if (i > 0 && distanceData) {
      const dt = timeSec - points[i - 1].timeSec;
      const dd = distanceM - points[i - 1].distanceM;
      if (dt > 0 && dd >= 0) {
        speedKmh = Math.round((dd / dt) * 3.6 * 10) / 10;
      }
    }

    points[i] = {
      timeSec,
      distanceM,
      lat,
      lon,
      elevationM,
      powerW,
      heartRateBpm,
      cadenceRpm,
      speedKmh,
    };
  }

  return populatePointGrades(points);
}

function buildFallbackSummary(activity: StravaActivitySummary): RideSummary {
  const distanceKm = Math.round((activity.distance / 1000) * 100) / 100;
  const movingTimeSec = Math.max(0, Math.round(activity.moving_time));
  const elapsedTimeSec = Math.max(movingTimeSec, Math.round(activity.elapsed_time));
  const avgSpeedKmh =
    activity.average_speed !== undefined
      ? Math.round(activity.average_speed * 3.6 * 10) / 10
      : movingTimeSec > 0
        ? Math.round((distanceKm / (movingTimeSec / 3600)) * 10) / 10
        : 0;
  const maxSpeedKmh =
    activity.max_speed !== undefined ? Math.round(activity.max_speed * 3.6 * 10) / 10 : avgSpeedKmh;

  return {
    distanceKm,
    movingTimeSec,
    elapsedTimeSec,
    elevationGainM: Math.round(activity.total_elevation_gain || 0),
    avgSpeedKmh,
    maxSpeedKmh,
    avgPowerW: activity.average_watts !== undefined ? Math.round(activity.average_watts) : undefined,
    normalizedPowerW:
      activity.weighted_average_watts !== undefined
        ? Math.round(activity.weighted_average_watts)
        : undefined,
    maxPowerW: activity.max_watts !== undefined ? Math.round(activity.max_watts) : undefined,
    avgHrBpm:
      activity.average_heartrate !== undefined ? Math.round(activity.average_heartrate) : undefined,
    maxHrBpm: activity.max_heartrate !== undefined ? Math.round(activity.max_heartrate) : undefined,
    avgCadenceRpm:
      activity.average_cadence !== undefined ? Math.round(activity.average_cadence) : undefined,
    caloriesKcal:
      activity.calories !== undefined
        ? Math.round(activity.calories)
        : activity.kilojoules !== undefined
          ? Math.round(activity.kilojoules)
          : undefined,
  };
}

async function fetchStravaActivityLaps(
  accessToken: string,
  activityId: number,
): Promise<RideSplit[]> {
  try {
    const response = await fetch(`${STRAVA_API_BASE}/activities/${activityId}/laps`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!response.ok) return [];

    const rawLaps = (await response.json()) as StravaLap[];
    if (!Array.isArray(rawLaps) || rawLaps.length < 2) {
      return [];
    }

    const validLaps: RideSplit[] = [];
    for (const lap of rawLaps) {
      const distanceM =
        typeof lap.distance === 'number' && Number.isFinite(lap.distance) && lap.distance >= 0
          ? Math.round(lap.distance)
          : 0;
      const rawDuration = lap.moving_time ?? lap.elapsed_time ?? 0;
      const durationSec =
        typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0
          ? Math.round(rawDuration)
          : 0;

      if (durationSec < 1 || (durationSec < 2 && distanceM < 10)) {
        continue;
      }

      const avgSpeedKmh =
        typeof lap.average_speed === 'number' && Number.isFinite(lap.average_speed) && lap.average_speed >= 0
          ? Number((lap.average_speed * 3.6).toFixed(1))
          : distanceM > 0 && durationSec > 0
            ? Number(((distanceM / 1000) / (durationSec / 3600)).toFixed(1))
            : 0;

      const elevationGainM =
        typeof lap.total_elevation_gain === 'number' &&
        Number.isFinite(lap.total_elevation_gain) &&
        lap.total_elevation_gain >= 0
          ? Math.round(lap.total_elevation_gain)
          : 0;

      const avgPowerW =
        typeof lap.average_watts === 'number' && Number.isFinite(lap.average_watts)
          ? Math.round(lap.average_watts)
          : undefined;

      const avgHrBpm =
        typeof lap.average_heartrate === 'number' &&
        Number.isFinite(lap.average_heartrate) &&
        lap.average_heartrate > 25
          ? Math.round(lap.average_heartrate)
          : undefined;

      const avgCadenceRpm =
        typeof lap.average_cadence === 'number' && Number.isFinite(lap.average_cadence)
          ? Math.round(lap.average_cadence)
          : undefined;

      const index = validLaps.length + 1;
      const rawName = typeof lap.name === 'string' ? lap.name.trim() : '';
      const label = rawName && !/^lap\s+\d+$/i.test(rawName) ? rawName : `Parcial ${index}`;

      validLaps.push({
        index,
        label,
        distanceM,
        durationSec,
        avgSpeedKmh,
        elevationGainM,
        avgPowerW,
        avgHrBpm,
        avgCadenceRpm,
        origin: 'device',
      });
    }

    return validLaps.length >= 2 ? validLaps : [];
  } catch {
    return [];
  }
}

export async function importStravaActivity(
  accessToken: string,
  activity: StravaActivitySummary,
  settings: AthleteSettings,
): Promise<Ride> {
  const token = accessToken.trim();
  if (!token) {
    throw new StravaApiError('Falta el Access Token de Strava.');
  }

  const keys = 'time,distance,latlng,altitude,watts,heartrate,cadence,velocity_smooth';
  const url = `${STRAVA_API_BASE}/activities/${activity.id}/streams?keys=${keys}&key_by_type=true`;

  let points: TrackPoint[] = [];
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new StravaApiError(
      'No se pudieron descargar los streams de la actividad (posible error de red o CORS).',
    );
  }

  if (response.status === 404) {
    // Manual Strava activities without GPS/sensor streams return 404 on /streams
    points = [];
  } else if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw buildSpanishHttpError(response.status, text, 'api');
  } else {
    const streams = (await response.json()) as StravaStreamsResponse;
    points = mapStreamsToTrackPoints(streams);
  }

  const summary: RideSummary =
    points.length > 0 ? computeRideSummary(points, settings) : buildFallbackSummary(activity);

  if (summary.caloriesKcal === undefined) {
    if (activity.calories !== undefined) {
      summary.caloriesKcal = Math.round(activity.calories);
    } else if (activity.kilojoules !== undefined) {
      summary.caloriesKcal = Math.round(activity.kilojoules);
    }
  }

  const splits = await fetchStravaActivityLaps(token, activity.id);
  const storedPoints = points.length > 2000 ? downsampleTrackPoints(points, 2000) : points;
  const locationParts = [
    activity.location_city,
    activity.location_state,
    activity.location_country,
  ].filter((part): part is string => Boolean(part && part.trim()));

  return {
    id: `strava-${activity.id}`,
    name: activity.name || `Salida Strava #${activity.id}`,
    dateIso: activity.start_date_local || activity.start_date,
    source: 'strava',
    location: locationParts.length > 0 ? locationParts.join(', ') : activity.trainer ? 'Rodillo' : undefined,
    summary,
    points: storedPoints,
    splits,
  };
}
