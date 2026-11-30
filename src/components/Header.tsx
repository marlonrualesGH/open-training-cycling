import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { AthleteSettings } from '../types/ride';
import './Header.css';

export type AppView = 'ride' | 'workouts' | 'season' | 'hr-beta';
export type ThemeMode = 'light' | 'dark';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  settings: AthleteSettings;
  theme: ThemeMode;
  onToggleTheme: () => void;
  stravaConnected: boolean;
  onOpenSettings: () => void;
  onTriggerUpload: () => void;
  onOpenStrava: () => void;
}

export function Header({
  activeView,
  onChangeView,
  settings,
  theme,
  onToggleTheme,
  stravaConnected,
  onOpenSettings,
  onTriggerUpload,
  onOpenStrava,
}: HeaderProps) {
  const profileSummary = settings.hasPowerMeter
    ? `FTP ${settings.ftpWatts} W, ${settings.weightKg} kg`
    : `FC máx. ${settings.maxHrBpm}, ${settings.weightKg} kg`;

  return (
    <header className="etapa-header">
      <div className="wrap etapa-header-inner">
        <button
          type="button"
          className="etapa-brand"
          onClick={() => onChangeView('ride')}
          aria-label="Etapa — Ir a Salida"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M1 13 L6 5 L9 9 L11 6 L15 13 Z" fill="currentColor" />
          </svg>
          <span>Etapa</span>
        </button>

        <nav className="etapa-nav" aria-label="Vistas principales" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'ride'}
            className={`etapa-nav-tab ${activeView === 'ride' ? 'is-active' : ''}`}
            onClick={() => onChangeView('ride')}
          >
            Salida
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'workouts'}
            className={`etapa-nav-tab ${activeView === 'workouts' ? 'is-active' : ''}`}
            onClick={() => onChangeView('workouts')}
          >
            Entrenamientos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'season'}
            className={`etapa-nav-tab ${activeView === 'season' ? 'is-active' : ''}`}
            onClick={() => onChangeView('season')}
          >
            Temporada
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'hr-beta'}
            className={`etapa-nav-tab ${activeView === 'hr-beta' ? 'is-active' : ''}`}
            onClick={() => onChangeView('hr-beta')}
            title="Métricas con frecuencia cardíaca (beta)"
          >
            FC · beta
          </button>
        </nav>

        <div className="etapa-top-right">
          <button
            type="button"
            className="etapa-meta-btn tabular-nums"
            onClick={onOpenSettings}
            title={
              settings.hasPowerMeter
                ? 'Configurar potenciómetro, FTP, frecuencia cardíaca y zonas'
                : 'Configurar frecuencia cardíaca, zonas y peso'
            }
            aria-label={`Ajustes fisiológicos (${profileSummary})`}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span className="etapa-meta-text">{profileSummary}</span>
          </button>

          <button
            type="button"
            className={`etapa-strava-btn ${stravaConnected ? 'is-connected' : ''}`}
            onClick={onOpenStrava}
            title={stravaConnected ? 'Strava conectado — importar actividades' : 'Conectar con Strava'}
          >
            {stravaConnected && <span className="etapa-conn-dot" aria-hidden="true" />}
            <span>Strava</span>
          </button>

          <button
            type="button"
            className="etapa-theme-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          >
            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
          </button>

          <button
            type="button"
            className="btn btn-primary etapa-import-btn"
            onClick={onTriggerUpload}
          >
            Importar
          </button>
        </div>
      </div>
    </header>
  );
}
