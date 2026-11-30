import type { AthleteSettings, Ride, RideSplit, TrackPoint } from '../types/ride';
import {
  computeElevationGain,
  computeRideSummary,
  haversineDistanceM,
  populatePointGrades,
} from '../lib/analytics';

interface SegmentSample {
  lat: number;
  lon: number;
  elevationM: number;
  powerW: number;
  heartRateBpm: number;
  cadenceRpm: number;
  dtSec: number;
}

function daysAgoIso(daysAgo: number, hourUtc = 12): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hourUtc, 15, 0, 0);
  return d.toISOString();
}

function buildTrackFromSamples(samples: SegmentSample[]): TrackPoint[] {
  const points: TrackPoint[] = [];
  let timeSec = 0;
  let distanceM = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    let stepDist = 0;
    if (i > 0) {
      timeSec += s.dtSec;
      stepDist = haversineDistanceM(samples[i - 1].lat, samples[i - 1].lon, s.lat, s.lon);
      distanceM += stepDist;
    }

    const speedKmh =
      i > 0 && s.dtSec > 0 ? Number(((stepDist / s.dtSec) * 3.6).toFixed(1)) : 24;

    points.push({
      timeSec: Number(timeSec.toFixed(1)),
      distanceM: Number(distanceM.toFixed(1)),
      lat: Number(s.lat.toFixed(6)),
      lon: Number(s.lon.toFixed(6)),
      elevationM: Number(s.elevationM.toFixed(1)),
      powerW: Math.max(0, Math.round(s.powerW)),
      heartRateBpm: Math.round(s.heartRateBpm),
      cadenceRpm: Math.max(0, Math.round(s.cadenceRpm)),
      speedKmh,
    });
  }

  if (points.length > 1) {
    points[0].speedKmh = points[1].speedKmh;
  }

  return populatePointGrades(points);
}

interface DeviceLapDef {
  label: string;
  startSec: number;
  endSec: number;
  trigger?: string;
}

function buildDeviceSplitsFromIntervals(
  points: TrackPoint[],
  defs: DeviceLapDef[],
): RideSplit[] {
  const splits: RideSplit[] = [];

  for (const def of defs) {
    const slice = points.filter((p) => p.timeSec >= def.startSec && p.timeSec <= def.endSec);
    if (slice.length < 2) continue;

    const distanceM = Math.max(0, Math.round(slice[slice.length - 1].distanceM - slice[0].distanceM));
    let movingSec = 0;
    let pSum = 0;
    let pTime = 0;
    let hrSum = 0;
    let hrTime = 0;
    let cadSum = 0;
    let cadTime = 0;

    for (let i = 1; i < slice.length; i++) {
      const dt = slice[i].timeSec - slice[i - 1].timeSec;
      if (!Number.isFinite(dt) || dt <= 0 || dt > 30) continue;
      movingSec += dt;

      if (typeof slice[i].powerW === 'number' && Number.isFinite(slice[i].powerW)) {
        pSum += slice[i].powerW! * dt;
        pTime += dt;
      }
      if (typeof slice[i].heartRateBpm === 'number' && Number.isFinite(slice[i].heartRateBpm)) {
        hrSum += slice[i].heartRateBpm! * dt;
        hrTime += dt;
      }
      if (typeof slice[i].cadenceRpm === 'number' && Number.isFinite(slice[i].cadenceRpm)) {
        cadSum += slice[i].cadenceRpm! * dt;
        cadTime += dt;
      }
    }

    const durationSec = Math.max(
      1,
      Math.round(movingSec || slice[slice.length - 1].timeSec - slice[0].timeSec),
    );
    const avgSpeedKmh =
      distanceM > 0 && durationSec > 0
        ? Number(((distanceM / 1000) / (durationSec / 3600)).toFixed(1))
        : 0;
    const elevationGainM = computeElevationGain(slice, 1.2);
    const index = splits.length + 1;

    splits.push({
      index,
      label: def.label,
      distanceM,
      durationSec,
      avgSpeedKmh,
      elevationGainM,
      avgPowerW: pTime > 0 ? Math.round(pSum / pTime) : undefined,
      avgHrBpm: hrTime > 0 ? Math.round(hrSum / hrTime) : undefined,
      avgCadenceRpm: cadTime > 0 ? Math.round(cadSum / cadTime) : undefined,
      origin: 'device',
      trigger: def.trigger ?? 'manual',
    });
  }

  return splits;
}

function makeRide(
  id: string,
  name: string,
  location: string,
  daysAgo: number,
  hourUtc: number,
  samples: SegmentSample[],
  settings: AthleteSettings,
  deviceLapDefs?: DeviceLapDef[],
): Ride {
  const points = buildTrackFromSamples(samples);
  return {
    id,
    name,
    dateIso: daysAgoIso(daysAgo, hourUtc),
    source: 'sample',
    location,
    summary: computeRideSummary(points, settings),
    points,
    splits: deviceLapDefs ? buildDeviceSplitsFromIntervals(points, deviceLapDefs) : [],
  };
}

function generateAltoDePatios(settings: AthleteSettings): Ride {
  // ~16 km approach + climb to Alto de Patios (3012 m) + descent return
  const count = 300;
  const dtSec = 10; // 50 minutes total
  const ftp = settings.ftpWatts;
  const maxHr = settings.maxHrBpm;
  const samples: SegmentSample[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    let lat: number;
    let lon: number;
    let ele: number;
    let power: number;
    let hrRatio: number;
    let cad: number;

    if (t < 0.25) {
      // Urban approach along Carrera 7 -> Calle 85
      const u = t / 0.25;
      lat = 4.621 + u * 0.025 + Math.sin(u * Math.PI * 2) * 0.0012;
      lon = -74.065 + u * 0.013 + Math.cos(u * Math.PI * 2) * 0.001;
      ele = 2575 + u * 30;
      power = ftp * (0.72 + 0.06 * Math.sin(u * Math.PI * 4));
      hrRatio = 0.72 + u * 0.06;
      cad = 88 + Math.sin(u * 10) * 3;
    } else if (t < 0.72) {
      // Main climb: Vía La Calera to Alto de Patios (2605 m -> 3012 m)
      const u = (t - 0.25) / 0.47;
      const hairpin = Math.sin(u * Math.PI * 7) * 0.0022;
      lat = 4.646 + u * 0.021 + hairpin * 0.4;
      lon = -74.052 + u * 0.024 + hairpin;
      ele = 2605 + u * 407 + Math.sin(u * Math.PI * 3) * 6;
      const rampSurge = u > 0.78 && u < 0.85 ? 1.24 : u > 0.35 && u < 0.42 ? 1.12 : 1.0;
      power = ftp * (0.94 + 0.07 * Math.sin(u * Math.PI * 5)) * rampSurge;
      hrRatio = 0.80 + u * 0.14;
      cad = 77 + Math.cos(u * 12) * 4;
    } else {
      // Fast descent back toward Bogotá
      const u = (t - 0.72) / 0.28;
      const hairpin = Math.sin((1 - u) * Math.PI * 6) * 0.002;
      lat = 4.667 - u * 0.028 + hairpin * 0.3;
      lon = -74.028 - u * 0.026 + hairpin;
      ele = 3012 - u * 402;
      power = ftp * (0.38 + 0.08 * Math.sin(u * Math.PI * 4));
      hrRatio = 0.88 - u * 0.16;
      cad = 62 + Math.sin(u * 8) * 14;
    }

    samples.push({
      lat,
      lon,
      elevationM: ele,
      powerW: power,
      heartRateBpm: maxHr * hrRatio,
      cadenceRpm: cad,
      dtSec,
    });
  }

  return makeRide(
    'sample-alto-de-patios',
    'Ascenso Alto de Patios',
    'Bogotá · Vía La Calera',
    2,
    12,
    samples,
    settings,
  );
}

function generateRodajeSabana(settings: AthleteSettings): Ride {
  // ~52 km flat/rolling Z2 loop around Chía - Sopó - Briceño (1h 40m)
  const count = 300;
  const dtSec = 20;
  const ftp = settings.ftpWatts;
  const maxHr = settings.maxHrBpm;
  const samples: SegmentSample[] = [];

  const centerLat = 4.905;
  const centerLon = -74.015;
  const radiusLat = 0.068;
  const radiusLon = 0.082;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = t * Math.PI * 2 - Math.PI / 2;
    const wobble = 1 + 0.12 * Math.sin(angle * 3) + 0.06 * Math.cos(angle * 5);
    const lat = centerLat + Math.sin(angle) * radiusLat * wobble;
    const lon = centerLon + Math.cos(angle) * radiusLon * wobble;
    const ele =
      2568 +
      28 * Math.sin(t * Math.PI * 2) +
      16 * Math.sin(t * Math.PI * 5) +
      6 * Math.cos(t * Math.PI * 9);

    // A couple of brief 10s town-sign accelerations
    const sprintBurst = i === 145 || i === 242 ? 2.15 : 1.0;
    const power = ftp * (0.71 + 0.06 * Math.sin(t * Math.PI * 8)) * sprintBurst;
    const hrRatio = 0.71 + 0.04 * Math.sin(t * Math.PI * 4) + t * 0.03;
    const cad = 90 + Math.sin(t * Math.PI * 12) * 3;

    samples.push({
      lat,
      lon,
      elevationM: ele,
      powerW: power,
      heartRateBpm: maxHr * hrRatio,
      cadenceRpm: cad,
      dtSec,
    });
  }

  return makeRide(
    'sample-rodaje-sabana',
    'Rodaje Aeróbico Sabana',
    'Chía · Sopó · Briceño',
    6,
    11,
    samples,
    settings,
  );
}

function generateIntervalosUmbral(settings: AthleteSettings): Ride {
  // ~41 km workout: 12' warmup + 3x(12' @ 101% FTP / 5' @ 52% FTP) + 9' cooldown = 72 min
  const dtSec = 10;
  const totalSteps = 432; // 72 min
  const ftp = settings.ftpWatts;
  const maxHr = settings.maxHrBpm;
  const samples: SegmentSample[] = [];

  for (let i = 0; i < totalSteps; i++) {
    const min = (i * dtSec) / 60;
    const t = i / (totalSteps - 1);

    // Out-and-back around Guatavita reservoir
    const outProgress = t < 0.5 ? t * 2 : (1 - t) * 2;
    const sideOffset = t < 0.5 ? 0.0025 : -0.0025;
    const lat = 4.932 + outProgress * 0.145 + Math.sin(outProgress * Math.PI * 4) * 0.008;
    const lon = -73.842 + outProgress * 0.072 + sideOffset + Math.cos(outProgress * Math.PI * 3) * 0.009;
    const ele = 2620 + Math.sin(outProgress * Math.PI) * 145 + Math.sin(t * Math.PI * 6) * 18;

    let powerFactor = 0.65;
    let hrRatio = 0.72;
    let cad = 88;

    if (min < 12) {
      // Warmup ramp
      powerFactor = 0.56 + (min / 12) * 0.18;
      hrRatio = 0.64 + (min / 12) * 0.10;
      cad = 89;
    } else if (min < 63) {
      const blockMin = (min - 12) % 17;
      if (blockMin < 12) {
        // 12-min Threshold effort
        powerFactor = 1.0 + 0.03 * Math.sin(blockMin * 1.4);
        hrRatio = 0.85 + Math.min(0.06, (blockMin / 12) * 0.06);
        cad = 93;
      } else {
        // 5-min Recovery
        powerFactor = 0.52;
        hrRatio = 0.74 - ((blockMin - 12) / 5) * 0.04;
        cad = 82;
      }
    } else {
      // Cooldown + one crisp 10s sprint near the end
      if (min >= 67 && min < 67.2) {
        powerFactor = 2.45;
        hrRatio = 0.84;
        cad = 108;
      } else {
        powerFactor = 0.54;
        hrRatio = 0.70;
        cad = 85;
      }
    }

    samples.push({
      lat,
      lon,
      elevationM: ele,
      powerW: ftp * powerFactor,
      heartRateBpm: maxHr * hrRatio,
      cadenceRpm: cad,
      dtSec,
    });
  }

  return makeRide(
    'sample-intervalos-umbral',
    'Intervalos de Umbral 3×12 min',
    'Guatavita · Embalse del Tominé',
    12,
    13,
    samples,
    settings,
    [
      { label: 'Calentamiento', startSec: 0, endSec: 720, trigger: 'manual' },
      { label: 'Intervalo 1', startSec: 720, endSec: 1440, trigger: 'manual' },
      { label: 'Recuperación 1', startSec: 1440, endSec: 1740, trigger: 'manual' },
      { label: 'Intervalo 2', startSec: 1740, endSec: 2460, trigger: 'manual' },
      { label: 'Recuperación 2', startSec: 2460, endSec: 2760, trigger: 'manual' },
      { label: 'Intervalo 3', startSec: 2760, endSec: 3480, trigger: 'manual' },
      { label: 'Recuperación 3', startSec: 3480, endSec: 3780, trigger: 'manual' },
      { label: 'Enfriamiento', startSec: 3780, endSec: Number.POSITIVE_INFINITY, trigger: 'manual' },
    ],
  );
}

function generateFondoSierraNorte(settings: AthleteSettings): Ride {
  // ~86 km mountain endurance stage: Zipaquirá - Neusa - Tausa loop (~3h 10m)
  const count = 380;
  const dtSec = 30; // 190 min
  const ftp = settings.ftpWatts;
  const maxHr = settings.maxHrBpm;
  const samples: SegmentSample[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = t * Math.PI * 2 - Math.PI * 0.7;
    const lat = 5.105 + Math.sin(angle) * 0.115 + Math.sin(angle * 2) * 0.015;
    const lon = -73.965 + Math.cos(angle) * 0.125 + Math.cos(angle * 3) * 0.014;

    // Two big mountain passes (Neusa ~3030 m and Tausa ~3140 m)
    const climb1 = Math.exp(-Math.pow((t - 0.28) / 0.13, 2)) * 410;
    const climb2 = Math.exp(-Math.pow((t - 0.68) / 0.14, 2)) * 520;
    const ele = 2610 + climb1 + climb2 + Math.sin(t * Math.PI * 10) * 14;

    // Estimate climb vs descent factor from derivative
    const prevT = Math.max(0, (i - 1) / (count - 1));
    const prevClimb1 = Math.exp(-Math.pow((prevT - 0.28) / 0.13, 2)) * 410;
    const prevClimb2 = Math.exp(-Math.pow((prevT - 0.68) / 0.14, 2)) * 520;
    const prevEle = 2610 + prevClimb1 + prevClimb2 + Math.sin(prevT * Math.PI * 10) * 14;
    const dEle = ele - prevEle;

    let powerFactor = 0.74;
    let hrRatio = 0.75;
    let cad = 86;

    if (dEle > 3) {
      powerFactor = 0.88 + Math.min(0.18, dEle * 0.012);
      hrRatio = 0.82 + Math.min(0.09, dEle * 0.005);
      cad = 77;
    } else if (dEle < -3) {
      powerFactor = 0.45;
      hrRatio = 0.69;
      cad = 72;
    } else {
      powerFactor = 0.74 + 0.05 * Math.sin(t * Math.PI * 12);
      hrRatio = 0.75 + 0.03 * Math.sin(t * Math.PI * 8);
      cad = 88;
    }

    samples.push({
      lat,
      lon,
      elevationM: ele,
      powerW: ftp * powerFactor,
      heartRateBpm: maxHr * hrRatio,
      cadenceRpm: cad,
      dtSec,
    });
  }

  return makeRide(
    'sample-fondo-sierra-norte',
    'Fondo Sierra Norte',
    'Zipaquirá · Neusa · Tausa',
    19,
    11,
    samples,
    settings,
  );
}

/**
 * Creates 4 realistic sample cycling sessions across the last 3 weeks.
 */
export function createSampleRides(settings: AthleteSettings): Ride[] {
  return [
    generateAltoDePatios(settings),
    generateRodajeSabana(settings),
    generateIntervalosUmbral(settings),
    generateFondoSierraNorte(settings),
  ];
}
