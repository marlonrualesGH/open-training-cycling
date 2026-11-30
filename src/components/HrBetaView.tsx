import { useMemo, useState } from 'react';
import type { AthleteSettings, Ride } from '../types/ride';
import {
  buildPmc,
  buildRecords,
  efficiencySeries,
  estimateLthr,
  firstLastMeans,
  getLthrBpm,
  planToGoalCtl,
  rideHasHr,
  rollingMean,
  stableSpeedSeries,
} from '../lib/hrMetrics';
import './HrBetaView.css';

interface HrBetaViewProps {
  rides: Ride[];
  settings: AthleteSettings;
}

/* ------------------------------------------------------------------ */
/* Gráfico SVG mínimo (sin dependencias)                               */
/* ------------------------------------------------------------------ */

interface Series {
  pts: Array<{ x: number; y: number }>;
  kind: 'line' | 'dot';
  color: string;
  dashed?: boolean;
}

function MiniChart(props: {
  series: Series[];
  xMin: number;
  xMax: number;
  yFormat: (v: number) => string;
  xFormat: (v: number) => string;
  label: string;
}) {
  const { series, xMin, xMax, yFormat, xFormat, label } = props;
  const w = 640, h = 240, padL = 46, padB = 26, padT = 10, padR = 12;
  const all = series.flatMap((s) => s.pts.map((p) => p.y)).filter(Number.isFinite);
  if (all.length === 0) return <p className="hrb-muted">Sin datos suficientes para dibujar la gráfica.</p>;
  const lo = Math.min(...all), hi = Math.max(...all);
  const m = (hi - lo) * 0.08 || 1;
  const yMin = lo - m, yMax = hi + m;
  const X = (x: number) => padL + ((x - xMin) / (xMax - xMin || 1)) * (w - padL - padR);
  const Y = (y: number) => h - padB - ((y - yMin) / (yMax - yMin || 1)) * (h - padB - padT);
  const step = (n: number) => Math.max(1, Math.ceil(n / 900));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={label} className="hrb-chart">
      {[0, 1, 2, 3, 4].map((k) => {
        const yv = yMin + ((yMax - yMin) * k) / 4;
        return (
          <g key={`y${k}`}>
            <line x1={padL} x2={w - padR} y1={Y(yv)} y2={Y(yv)} className="hrb-grid" />
            <text x={padL - 6} y={Y(yv) + 4} textAnchor="end">{yFormat(yv)}</text>
          </g>
        );
      })}
      {[0, 1, 2, 3, 4].map((k) => {
        const xv = xMin + ((xMax - xMin) * k) / 4;
        return <text key={`x${k}`} x={X(xv)} y={h - 6} textAnchor="middle">{xFormat(xv)}</text>;
      })}
      {series.map((s, si) => {
        const st = step(s.pts.length);
        if (s.kind === 'dot') {
          return s.pts.map((p, idx) =>
            idx % st === 0 ? <circle key={`${si}-${idx}`} cx={X(p.x)} cy={Y(p.y)} r={2.4} fill={s.color} opacity={0.55} /> : null,
          );
        }
        const d = s.pts.filter((_, idx) => idx % st === 0).map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
        return (
          <polyline
            key={`l${si}`}
            points={d}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeDasharray={s.dashed ? '6 4' : undefined}
          />
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers de formato                                                  */
/* ------------------------------------------------------------------ */

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtDayIndex(base: Date, idx: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + Math.round(idx));
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

function signed(n: number, digits: number): string {
  return `${n >= 0 ? '+' : ''}${n.toFixed(digits)}`;
}

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */

export function HrBetaView({ rides, settings }: HrBetaViewProps) {
  const [goalCtl, setGoalCtl] = useState(80);
  const [weeks, setWeeks] = useState(8);

  const hrRides = useMemo(() => rides.filter(rideHasHr), [rides]);
  const lthr = getLthrBpm(settings);
  const now = useMemo(() => new Date(), []);

  const records = useMemo(() => buildRecords(rides, settings, now), [rides, settings, now]);
  const stable = useMemo(() => stableSpeedSeries(rides), [rides]);
  const stableMean = useMemo(() => rollingMean(stable, 30), [stable]);
  const stableFL = useMemo(() => firstLastMeans(stable, 60), [stable]);
  const lthrEst = useMemo(() => estimateLthr(rides, settings, now), [rides, settings, now]);
  const pmc = useMemo(() => buildPmc(rides, settings, now), [rides, settings, now]);
  const ef = useMemo(() => efficiencySeries(rides, settings), [rides, settings]);

  const latest = pmc[pmc.length - 1];
  const atp = useMemo(
    () => (latest ? planToGoalCtl(latest.ctl, goalCtl, Math.max(1, weeks)) : null),
    [latest, goalCtl, weeks],
  );

  if (hrRides.length === 0) {
    return (
      <div className="hrb">
        <h2 className="hrb-title">FC · beta</h2>
        <p className="hrb-muted">
          Esta vista necesita salidas con datos de frecuencia cardíaca. Importa un archivo .FIT o .GPX con FC para empezar.
        </p>
      </div>
    );
  }

  const base = new Date(now);
  const stableDelta =
    stableFL.first && stableFL.last ? ((stableFL.last - stableFL.first) / stableFL.first) * 100 : null;
  const efFL = (() => {
    if (ef.length === 0) return { first: null as number | null, last: null as number | null };
    const maxDay = ef[ef.length - 1].dayIndex;
    const mean = (arr: typeof ef) => (arr.length ? arr.reduce((a, p) => a + p.ef, 0) / arr.length : null);
    return { first: mean(ef.filter((p) => p.dayIndex < 60)), last: mean(ef.filter((p) => p.dayIndex >= maxDay - 60)) };
  })();
  const efDelta = efFL.first && efFL.last ? ((efFL.last - efFL.first) / efFL.first) * 100 : null;

  const stableMax = stable.length ? stable[stable.length - 1].dayIndex : 1;
  const efMax = ef.length ? ef[ef.length - 1].dayIndex : 1;

  return (
    <div className="hrb">
      <header className="hrb-header">
        <h2 className="hrb-title">FC · beta</h2>
        <p className="hrb-muted">
          Métricas basadas solo en frecuencia cardíaca, velocidad y GPS. No requieren potenciómetro.
          Sin planificación con fechas todavía, así que el overlay de intervalos y el cumplimiento quedan para la siguiente versión.
        </p>
        <p className="hrb-muted hrb-small">
          Ajustes usados: LTHR {lthr} bpm · FC máx. {settings.maxHrBpm} · reposo {settings.restingHrBpm}. Salidas con FC: {hrRides.length}.
        </p>
      </header>

      {/* 1. Récords */}
      <section className="hrb-card" aria-labelledby="hrb-rec">
        <h3 id="hrb-rec">Récords por distancia y ritmo sostenido</h3>
        <p className="hrb-muted">● mejor del año en curso · ★ mejor histórico. Tiempos a partir del GPS. Aviso: los tramos de bajada también cuentan, así que un récord puede venir de una bajada.</p>
        <table className="hrb-table">
          <thead>
            <tr><th>Distancia</th><th>Año</th><th>Histórico</th></tr>
          </thead>
          <tbody>
            {records.map((row) => {
              const fmt = (v: number) => (row.unit === 'time' ? fmtTime(v) : `${v.toFixed(1)} km/h`);
              return (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  <td>{row.year ? <>● {fmt(row.year.value)}<div className="hrb-muted hrb-small">{fmtShortDate(row.year.dateIso)}</div></> : '—'}</td>
                  <td>{row.allTime ? <>★ {fmt(row.allTime.value)}<div className="hrb-muted hrb-small">{fmtShortDate(row.allTime.dateIso)}</div></> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* 2. Ritmo a FC estable */}
      <section className="hrb-card" aria-labelledby="hrb-stable">
        <h3 id="hrb-stable">Ritmo a FC estable (137–143 bpm)</h3>
        <p className="hrb-muted">Si con la misma FC vas más rápido con el tiempo, tu forma mejora. Línea: media móvil de 30 días.</p>
        <div className="hrb-kpis">
          <Kpi value={stableFL.first ? `${stableFL.first.toFixed(1)} km/h` : '—'} label="media primeros 60 días" />
          <Kpi value={stableFL.last ? `${stableFL.last.toFixed(1)} km/h` : '—'} label="media últimos 60 días" />
          <Kpi value={stableDelta === null ? '—' : `${signed(stableDelta, 1)} %`} label="cambio a la misma FC" tone={stableDelta !== null && stableDelta >= 0 ? 'good' : 'bad'} />
        </div>
        {stable.length === 0 ? (
          <p className="hrb-muted">No hay salidas con al menos 2,5 min dentro de 137–143 bpm.</p>
        ) : (
          <MiniChart
            label="Velocidad a FC estable"
            xMin={0}
            xMax={Math.max(1, stableMax)}
            series={[
              { pts: stable.map((p) => ({ x: p.dayIndex, y: p.speedKmh })), kind: 'dot', color: 'var(--border-strong, #8a939c)' },
              { pts: stableMean.map((p) => ({ x: p.dayIndex, y: p.value })), kind: 'line', color: 'var(--accent-pine)' },
            ]}
            yFormat={(v) => `${v.toFixed(0)}`}
            xFormat={(v) => fmtDayIndex(new Date(stable[0].dateIso), v)}
          />
        )}
      </section>

      {/* 3. Estimación de LTHR */}
      <section className="hrb-card" aria-labelledby="hrb-lthr">
        <h3 id="hrb-lthr">Estimación del LTHR</h3>
        <p className="hrb-muted">
          Mejor bloque de 20 min con FC ≥ 90 % del LTHR en los últimos 30 días. LTHR = 0,95 × FC media del bloque (regla de Joe Friel).
          Es una propuesta: no cambia tus ajustes.
        </p>
        {lthrEst.candidateBpm === null || !lthrEst.block ? (
          <p className="hrb-muted">No hay un bloque de 20 min en zona umbral en los últimos 30 días. Hace falta un test para estimar.</p>
        ) : (
          <>
            <div className="hrb-kpis">
              <Kpi value={`${lthrEst.currentBpm} bpm`} label="LTHR en ajustes" />
              <Kpi value={`${lthrEst.candidateBpm} bpm`} label="LTHR estimado" />
              <Kpi
                value={`${signed(lthrEst.candidateBpm - lthrEst.currentBpm, 0)} bpm`}
                label="diferencia"
                tone={Math.abs(lthrEst.candidateBpm - lthrEst.currentBpm) <= 3 ? 'good' : 'warn'}
              />
            </div>
            <p className="hrb-muted hrb-small">
              Bloque: {lthrEst.block.rideName} · {fmtShortDate(lthrEst.block.dateIso)} · {lthrEst.block.speedKmh.toFixed(1)} km/h a {lthrEst.block.avgHrBpm.toFixed(0)} bpm de media.
            </p>
          </>
        )}
      </section>

      {/* 4. Plan hacia un CTL objetivo */}
      <section className="hrb-card" aria-labelledby="hrb-atp">
        <h3 id="hrb-atp">Plan hacia un CTL objetivo</h3>
        <p className="hrb-muted">
          Calcula el TSS diario constante necesario para llegar al CTL objetivo en el plazo elegido. Usa la carga del resumen de cada salida o, si no existe, un hrTSS estimado.
        </p>
        <div className="hrb-inputs">
          <label>CTL objetivo <input type="number" min={10} max={200} value={goalCtl} onChange={(e) => setGoalCtl(Number(e.target.value) || 0)} /></label>
          <label>Semanas <input type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(Number(e.target.value) || 1)} /></label>
        </div>
        {atp && latest ? (
          <>
            <div className="hrb-kpis">
              <Kpi value={latest.ctl.toFixed(1)} label="CTL actual" />
              <Kpi value={`${atp.weeklyTss.toFixed(0)}`} label="TSS semanal necesario" />
              <Kpi
                value={atp.maxWeeklyRamp.toFixed(1)}
                label={`rampa máx. proyectada · límite ${atp.rampLimit}`}
                tone={atp.maxWeeklyRamp <= atp.rampLimit ? 'good' : atp.maxWeeklyRamp <= atp.rampLimit + 3 ? 'warn' : 'bad'}
              />
            </div>
            {atp.maxWeeklyRamp > atp.rampLimit && (
              <p className="hrb-warn">Con este plazo la rampa supera el límite orientativo: alarga las semanas o baja el objetivo.</p>
            )}
            <MiniChart
              label="CTL histórico y proyección"
              xMin={0}
              xMax={pmc.length - 1 + atp.projection.length}
              series={[
                { pts: pmc.slice(-120).map((d, k) => ({ x: pmc.length - 120 + k, y: d.ctl })), kind: 'line', color: 'var(--text-primary, currentColor)' },
                { pts: atp.projection.map((v, k) => ({ x: pmc.length - 1 + k + 1, y: v })), kind: 'line', color: 'var(--accent-cobalt)', dashed: true },
                { pts: [{ x: pmc.length - 120, y: goalCtl }, { x: pmc.length - 1 + atp.projection.length, y: goalCtl }], kind: 'line', color: 'var(--accent-ochre)', dashed: true },
              ]}
              yFormat={(v) => v.toFixed(0)}
              xFormat={(v) => fmtDayIndex(base, v - (pmc.length - 1))}
            />
            <p className="hrb-muted hrb-small">
              TSS diario constante: {atp.dailyTss.toFixed(0)} · a = 41/42 · rampa orientativa según la guía de TrainingPeaks.
            </p>
          </>
        ) : (
          <p className="hrb-muted">Sin datos de carga suficientes para el PMC.</p>
        )}
      </section>

      {/* 5. Eficiencia aeróbica */}
      <section className="hrb-card" aria-labelledby="hrb-ef">
        <h3 id="hrb-ef">Eficiencia aeróbica (EF)</h3>
        <p className="hrb-muted">Velocidad (m/min) por latido en salidas ≥ 20 min con FC &lt; 80 % LTHR. Si sube, la base aeróbica mejora.</p>
        {ef.length === 0 ? (
          <p className="hrb-muted">Aún no hay salidas suaves de ≥ 20 min con FC.</p>
        ) : (
          <>
            <div className="hrb-kpis">
              <Kpi value={efFL.first ? efFL.first.toFixed(2) : '—'} label="EF primeros 60 días" />
              <Kpi value={efFL.last ? efFL.last.toFixed(2) : '—'} label="EF últimos 60 días" />
              <Kpi value={efDelta === null ? '—' : `${signed(efDelta, 1)} %`} label="cambio" tone={efDelta !== null && efDelta >= 0 ? 'good' : 'bad'} />
            </div>
            <MiniChart
              label="Eficiencia aeróbica"
              xMin={0}
              xMax={Math.max(1, efMax)}
              series={[{ pts: ef.map((p) => ({ x: p.dayIndex, y: p.ef })), kind: 'dot', color: 'var(--border-strong, #8a939c)' }]}
              yFormat={(v) => v.toFixed(2)}
              xFormat={(v) => fmtDayIndex(new Date(ef[0].dateIso), v)}
            />
          </>
        )}
      </section>
    </div>
  );
}

function Kpi(props: { value: string; label: string; tone?: 'good' | 'warn' | 'bad' }) {
  const cls = props.tone === 'good' ? 'hrb-good' : props.tone === 'warn' ? 'hrb-warnc' : props.tone === 'bad' ? 'hrb-bad' : '';
  return (
    <div className="hrb-kpi">
      <b className={cls}>{props.value}</b>
      <span>{props.label}</span>
    </div>
  );
}
