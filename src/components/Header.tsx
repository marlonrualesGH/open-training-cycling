import { Activity, Mountain, SlidersHorizontal, Upload } from 'lucide-react';
import { AthleteSettings } from '../types/ride';
import './Header.css';

export type AppView = 'ride' | 'workouts' | 'season' | 'hr-beta';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  settings: AthleteSettings;
  onOpenSettings: () => void;
  onTriggerUpload: () => void;
  onOpenStrava: () => void;
}

export function Header({
  activeView,
  onChangeView,
  settings,
  onOpenSettings,
  onTriggerUpload,
  onOpenStrava,
}: HeaderProps) {
  return (
    <header className="etapa-header">
      <div className="etapa-header-inner">
        <div className="etapa-brand" aria-label="Etapa">
          <span className="etapa-brand-mark" aria-hidden="true">
            <Mountain size={15} strokeWidth={2.3} />
          </span>
          <span className="etapa-brand-name">Etapa</span>
        </div>

        <nav className="etapa-view-switch" aria-label="Vistas principales" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'ride'}
            className={`etapa-view-tab ${activeView === 'ride' ? 'is-active' : ''}`}
            onClick={() => onChangeView('ride')}
          >
            Salida
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'workouts'}
            className={`etapa-view-tab ${activeView === 'workouts' ? 'is-active' : ''}`}
            onClick={() => onChangeView('workouts')}
          >
            Entrenamientos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'season'}
            className={`etapa-view-tab ${activeView === 'season' ? 'is-active' : ''}`}
            onClick={() => onChangeView('season')}
          >
            Temporada
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'hr-beta'}
            className={`etapa-view-tab ${activeView === 'hr-beta' ? 'is-active' : ''}`}
            onClick={() => onChangeView('hr-beta')}
            title="Métricas con frecuencia cardíaca (beta)"
          >
            FC · beta
          </button>
        </nav>

        <div className="etapa-header-actions">
          <button
            type="button"
            className="etapa-chip-btn etapa-ftp-badge"
            onClick={onOpenSettings}
            title={
              settings.hasPowerMeter
                ? 'Configurar potenciómetro, FTP, frecuencia cardíaca y zonas'
                : 'Configurar frecuencia cardíaca, zonas y peso'
            }
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            <span>Ajustes ·</span>
            <strong className="tabular-nums">
              {settings.hasPowerMeter ? `${settings.ftpWatts} W` : `FC ${settings.maxHrBpm}`}
            </strong>
          </button>

          <button
            type="button"
            className="etapa-chip-btn is-primary"
            onClick={onTriggerUpload}
          >
            <Upload size={13} aria-hidden="true" />
            <span>Subir .FIT / .GPX</span>
          </button>

          <button
            type="button"
            className="etapa-chip-btn is-strava"
            onClick={onOpenStrava}
          >
            <Activity size={13} aria-hidden="true" />
            <span>Strava</span>
          </button>
        </div>
      </div>
    </header>
  );
}
