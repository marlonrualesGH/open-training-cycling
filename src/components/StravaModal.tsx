import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Heart,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  Mountain,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import type { AthleteSettings, Ride } from '../types/ride';
import {
  buildStravaAuthUrl,
  clearStravaConfig,
  exchangeStravaCode,
  fetchStravaActivities,
  importStravaActivity,
  loadStravaConfig,
  refreshStravaTokenIfNeeded,
  saveStravaConfig,
  type StravaActivitySummary,
  type StravaConfig,
} from '../lib/strava';
import './StravaModal.css';

export interface StravaModalProps {
  open: boolean;
  onClose: () => void;
  settings: AthleteSettings;
  existingIds: string[];
  onImportRides: (rides: Ride[]) => void;
}

type AuthMode = 'oauth' | 'token';

function formatActivityDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return iso;
  }
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) {
    return `${h} h ${String(m).padStart(2, '0')} min`;
  }
  return `${m} min`;
}

function getSportLabel(activity: StravaActivitySummary): string {
  const raw = activity.sport_type || activity.type;
  switch (raw) {
    case 'VirtualRide':
      return 'Rodillo virtual';
    case 'GravelRide':
      return 'Gravel';
    case 'MountainBikeRide':
      return 'MTB';
    case 'Ride':
    default:
      return 'Ruta';
  }
}

function isActivityImported(activity: StravaActivitySummary, existingIds: string[]): boolean {
  const prefixed = `strava-${activity.id}`;
  const raw = String(activity.id);
  return existingIds.includes(prefixed) || existingIds.includes(raw);
}

function getCurrentRedirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function cleanOAuthParamsFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    url.searchParams.delete('scope');
    url.searchParams.delete('error');
    const clean = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, document.title, clean || '/');
  } catch {
    // Ignore history API errors
  }
}

export function StravaModal({
  open,
  onClose,
  settings,
  existingIds,
  onImportRides,
}: StravaModalProps) {
  const [config, setConfig] = useState<StravaConfig | null>(() => loadStravaConfig());
  const [authMode, setAuthMode] = useState<AuthMode>('oauth');
  const [clientId, setClientId] = useState<string>(() => loadStravaConfig()?.clientId ?? '');
  const [clientSecret, setClientSecret] = useState<string>(
    () => loadStravaConfig()?.clientSecret ?? '',
  );
  const [manualToken, setManualToken] = useState<string>('');

  const [activities, setActivities] = useState<StravaActivitySummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isLoadingActivities, setIsLoadingActivities] = useState(false);
  const [isExchangingCode, setIsExchangingCode] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handledCodeRef = useRef<string | null>(null);
  const hasAutoLoadedRef = useRef(false);

  const isConnected = Boolean(config?.accessToken);
  const redirectUri = useMemo(() => getCurrentRedirectUri(), []);
  const callbackDomain = useMemo(() => window.location.hostname || 'localhost', []);

  const loadActivitiesWithConfig = useCallback(async (activeConfig: StravaConfig) => {
    setIsLoadingActivities(true);
    setErrorMsg(null);
    try {
      const freshConfig = await refreshStravaTokenIfNeeded(activeConfig);
      setConfig(freshConfig);
      const list = await fetchStravaActivities(freshConfig.accessToken, 30);
      setActivities(list);
      setSelectedIds([]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las actividades de Strava.';
      setErrorMsg(message);
    } finally {
      setIsLoadingActivities(false);
    }
  }, []);

  // Handle OAuth callback (?code= or ?error=) when modal opens
  useEffect(() => {
    if (!open) return;

    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error');
    const code = params.get('code');

    if (oauthError) {
      cleanOAuthParamsFromUrl();
      setErrorMsg(
        oauthError === 'access_denied'
          ? 'Autorización cancelada en Strava. Puedes volver a intentarlo cuando quieras.'
          : `Strava devolvió un error de autorización: ${oauthError}.`,
      );
      return;
    }

    if (code && handledCodeRef.current !== code) {
      handledCodeRef.current = code;
      cleanOAuthParamsFromUrl();

      const saved = loadStravaConfig();
      const effectiveClientId = (saved?.clientId || clientId).trim();
      const effectiveClientSecret = (saved?.clientSecret || clientSecret).trim();

      if (!effectiveClientId || !effectiveClientSecret) {
        setErrorMsg(
          'Se recibió el código OAuth de Strava, pero faltan Client ID o Client Secret guardados. Introdúcelos abajo y autoriza nuevamente.',
        );
        return;
      }

      setIsExchangingCode(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      exchangeStravaCode(effectiveClientId, effectiveClientSecret, code)
        .then((newConfig) => {
          setConfig(newConfig);
          setClientId(newConfig.clientId);
          setClientSecret(newConfig.clientSecret);
          hasAutoLoadedRef.current = true;
          return loadActivitiesWithConfig(newConfig);
        })
        .catch((err) => {
          const message =
            err instanceof Error
              ? err.message
              : 'Error al intercambiar el código OAuth con Strava.';
          setErrorMsg(message);
        })
        .finally(() => {
          setIsExchangingCode(false);
        });
    }
  }, [open, clientId, clientSecret, loadActivitiesWithConfig]);

  // Auto-fetch recent activities once when opening with a saved connection
  useEffect(() => {
    if (!open) {
      hasAutoLoadedRef.current = false;
      return;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('code') || params.get('error')) return;

    if (config?.accessToken && !hasAutoLoadedRef.current && activities.length === 0) {
      hasAutoLoadedRef.current = true;
      void loadActivitiesWithConfig(config);
    }
  }, [open, config, activities.length, loadActivitiesWithConfig]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importProgress) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, importProgress]);

  if (!open) return null;

  const availableActivities = activities.filter(
    (act) => !isActivityImported(act, existingIds),
  );

  const handleStartOAuth = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedId = clientId.trim();
    const trimmedSecret = clientSecret.trim();

    if (!trimmedId || !trimmedSecret) {
      setErrorMsg('Introduce tanto el Client ID como el Client Secret de tu app de Strava.');
      return;
    }

    saveStravaConfig({
      clientId: trimmedId,
      clientSecret: trimmedSecret,
      accessToken: config?.accessToken ?? '',
      refreshToken: config?.refreshToken ?? '',
      expiresAt: config?.expiresAt ?? 0,
      athleteName: config?.athleteName,
    });

    const authUrl = buildStravaAuthUrl(trimmedId, redirectUri);
    window.location.assign(authUrl);
  };

  const handleConnectManualToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const token = manualToken.trim();
    if (!token) {
      setErrorMsg('Pega un Access Token válido de Strava para continuar.');
      return;
    }

    const nextConfig: StravaConfig = {
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim(),
      accessToken: token,
      refreshToken: '',
      expiresAt: 0,
      athleteName: 'Token directo',
    };

    saveStravaConfig(nextConfig);
    setConfig(nextConfig);
    setManualToken('');
    hasAutoLoadedRef.current = true;
    await loadActivitiesWithConfig(nextConfig);
  };

  const handleDisconnect = () => {
    clearStravaConfig();
    setConfig(null);
    setActivities([]);
    setSelectedIds([]);
    setErrorMsg(null);
    setSuccessMsg(null);
    hasAutoLoadedRef.current = false;
  };

  const toggleActivity = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selectAllAvailable = () => {
    setSelectedIds(availableActivities.map((act) => act.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const handleImportSelected = async () => {
    if (!config?.accessToken || selectedIds.length === 0) return;

    const toImport = activities.filter(
      (act) => selectedIds.includes(act.id) && !isActivityImported(act, existingIds),
    );
    if (toImport.length === 0) return;

    setErrorMsg(null);
    setSuccessMsg(null);
    setImportProgress({ current: 0, total: toImport.length });

    try {
      const freshConfig = await refreshStravaTokenIfNeeded(config);
      setConfig(freshConfig);

      const imported: Ride[] = [];
      const failedNames: string[] = [];

      for (let i = 0; i < toImport.length; i++) {
        const act = toImport[i];
        setImportProgress({ current: i + 1, total: toImport.length });
        try {
          const ride = await importStravaActivity(freshConfig.accessToken, act, settings);
          imported.push(ride);
        } catch (err) {
          failedNames.push(act.name);
          if (i === 0 && toImport.length === 1 && err instanceof Error) {
            throw err;
          }
        }
      }

      if (imported.length > 0) {
        onImportRides(imported);
        setSelectedIds([]);
        setSuccessMsg(
          imported.length === 1
            ? `Se importó "${imported[0].name}" a Etapa.`
            : `Se importaron ${imported.length} salidas de ciclismo a Etapa.`,
        );
      }

      if (failedNames.length > 0) {
        setErrorMsg(
          `No se pudieron importar ${failedNames.length} actividades (${failedNames.join(', ')}). Verifica permisos o límite de peticiones de Strava.`,
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudieron importar las actividades seleccionadas.';
      setErrorMsg(message);
    } finally {
      setImportProgress(null);
    }
  };

  const isBusy = isLoadingActivities || isExchangingCode || importProgress !== null;

  return (
    <div
      className="strava-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importProgress) onClose();
      }}
    >
      <div
        className="strava-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="strava-modal-title"
      >
        <div className="strava-modal-header">
          <div className="strava-modal-title-group">
            <div className="strava-brand-badge" aria-hidden="true">
              <Activity size={18} />
            </div>
            <div>
              <h2 id="strava-modal-title" className="strava-modal-title">
                Conectar con Strava
              </h2>
              <p className="strava-modal-subtitle">
                Importa tus salidas recientes de ruta, gravel, MTB o rodillo con telemetría completa.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="strava-close-btn"
            onClick={onClose}
            disabled={importProgress !== null}
            aria-label="Cerrar ventana de Strava"
          >
            <X size={18} />
          </button>
        </div>

        <div className="strava-modal-body">
          {errorMsg && (
            <div className="strava-alert strava-alert-error" role="alert">
              <AlertCircle size={16} className="strava-alert-icon" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="strava-alert strava-alert-success" role="status">
              <CheckCircle2 size={16} className="strava-alert-icon" />
              <span>{successMsg}</span>
            </div>
          )}

          {isExchangingCode && (
            <div className="strava-alert strava-alert-info">
              <Loader2 size={16} className="strava-alert-icon strava-spin" />
              <span>Completando autorización OAuth con Strava...</span>
            </div>
          )}

          {!isConnected ? (
            <>
              <div className="strava-guide-box">
                <div className="strava-guide-title">
                  <Info size={15} />
                  <span>Requisitos de la API de Strava</span>
                </div>
                <ol className="strava-guide-steps">
                  <li>
                    <strong>Crear app</strong> en{' '}
                    <a
                      href="https://www.strava.com/settings/api"
                      target="_blank"
                      rel="noreferrer"
                    >
                      strava.com/settings/api
                    </a>{' '}
                    (si aún no tienes credenciales).
                  </li>
                  <li>
                    <strong>Configurar Authorization Callback Domain</strong> con{' '}
                    <code className="strava-inline-code">{callbackDomain}</code> (ej.{' '}
                    <code className="strava-inline-code">localhost</code> en desarrollo local).
                  </li>
                  <li>
                    <strong>Pegar Client ID y Client Secret</strong> para autorizar con OAuth — o
                    pegar un <strong>Access Token</strong> directamente para pruebas rápidas.
                  </li>
                </ol>
              </div>

              <div className="strava-mode-tabs" role="tablist" aria-label="Método de conexión">
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'oauth'}
                  className={`strava-mode-tab ${authMode === 'oauth' ? 'is-active' : ''}`}
                  onClick={() => {
                    setAuthMode('oauth');
                    setErrorMsg(null);
                  }}
                >
                  OAuth (Client ID + Secret)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'token'}
                  className={`strava-mode-tab ${authMode === 'token' ? 'is-active' : ''}`}
                  onClick={() => {
                    setAuthMode('token');
                    setErrorMsg(null);
                  }}
                >
                  Access Token directo
                </button>
              </div>

              {authMode === 'oauth' ? (
                <form className="strava-form" onSubmit={handleStartOAuth}>
                  <div className="strava-form-grid">
                    <label className="strava-field">
                      <span className="strava-field-label">Client ID</span>
                      <input
                        type="text"
                        className="strava-input mono"
                        placeholder="Ej. 123456"
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                        autoComplete="off"
                      />
                    </label>
                    <label className="strava-field">
                      <span className="strava-field-label">Client Secret</span>
                      <input
                        type="password"
                        className="strava-input mono"
                        placeholder="Pega tu Client Secret"
                        value={clientSecret}
                        onChange={(e) => setClientSecret(e.target.value)}
                        autoComplete="off"
                      />
                    </label>
                  </div>
                  <div className="strava-field-hint">
                    URL de retorno OAuth: <code className="strava-inline-code">{redirectUri}</code>
                  </div>
                  <div className="strava-form-actions">
                    <span className="strava-field-hint">
                      Permisos solicitados: lectura y actividades privadas (activity:read_all).
                    </span>
                    <button type="submit" className="btn btn-strava" disabled={isBusy}>
                      <ExternalLink size={15} />
                      Autorizar en Strava
                    </button>
                  </div>
                </form>
              ) : (
                <form className="strava-form" onSubmit={handleConnectManualToken}>
                  <label className="strava-field">
                    <span className="strava-field-label">Access Token (pruebas rápidas)</span>
                    <input
                      type="password"
                      className="strava-input mono"
                      placeholder="Pega tu Access Token con alcance activity:read_all"
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      autoComplete="off"
                    />
                    <span className="strava-field-hint">
                      Puedes copiarlo desde strava.com/settings/api si quieres probar sin flujo OAuth.
                    </span>
                  </label>
                  <div className="strava-form-actions">
                    <span className="strava-field-hint">
                      Se guarda únicamente en este navegador (localStorage).
                    </span>
                    <button type="submit" className="btn btn-strava" disabled={isBusy}>
                      <KeyRound size={15} />
                      Conectar con token
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <>
              <div className="strava-status-bar">
                <div className="strava-athlete-info">
                  <span className="strava-status-dot" aria-hidden="true" />
                  <span className="strava-athlete-name">
                    {config?.athleteName && config.athleteName !== 'Token directo'
                      ? config.athleteName
                      : 'Cuenta de Strava conectada'}
                  </span>
                  <span className="strava-token-tag">
                    {config?.refreshToken ? 'OAuth activo' : 'Token directo'}
                  </span>
                </div>
                <div className="strava-status-actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => config && void loadActivitiesWithConfig(config)}
                    disabled={isBusy}
                  >
                    <RefreshCw size={14} className={isLoadingActivities ? 'strava-spin' : ''} />
                    Actualizar
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={handleDisconnect}
                    disabled={isBusy}
                  >
                    <LogOut size={14} />
                    Desconectar
                  </button>
                </div>
              </div>

              <div className="strava-list-toolbar">
                <span className="strava-list-count tabular-nums">
                  {isLoadingActivities
                    ? 'Cargando actividades de ciclismo...'
                    : `${activities.length} actividades recientes de ciclismo (${availableActivities.length} nuevas)`}
                </span>
                {availableActivities.length > 0 && (
                  <div className="strava-select-actions">
                    <button
                      type="button"
                      className="strava-text-btn"
                      onClick={selectAllAvailable}
                      disabled={isBusy}
                    >
                      Seleccionar nuevas
                    </button>
                    {selectedIds.length > 0 && (
                      <button
                        type="button"
                        className="strava-text-btn"
                        onClick={clearSelection}
                        disabled={isBusy}
                      >
                        Limpiar ({selectedIds.length})
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isLoadingActivities && activities.length === 0 ? (
                <div className="strava-empty-state">
                  <Loader2 size={22} className="strava-spin" />
                  <span>Consultando tus últimas salidas en Strava...</span>
                </div>
              ) : activities.length === 0 ? (
                <div className="strava-empty-state">
                  <Activity size={22} />
                  <span>
                    No se encontraron actividades recientes de ciclismo (Ruta, Virtual, Gravel o MTB).
                  </span>
                </div>
              ) : (
                <div className="strava-activity-list" role="list">
                  {activities.map((activity) => {
                    const imported = isActivityImported(activity, existingIds);
                    const checked = selectedIds.includes(activity.id);
                    const distanceKm = (activity.distance / 1000).toFixed(1);
                    const elevM = Math.round(activity.total_elevation_gain || 0);

                    return (
                      <label
                        key={activity.id}
                        className={`strava-activity-row ${imported ? 'is-imported' : ''} ${
                          checked ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="strava-checkbox"
                          checked={imported || checked}
                          disabled={imported || isBusy}
                          onChange={() => toggleActivity(activity.id)}
                        />
                        <div className="strava-activity-main">
                          <div className="strava-activity-top">
                            <span className="strava-activity-name">{activity.name}</span>
                            <span className="strava-type-pill">{getSportLabel(activity)}</span>
                            {imported && (
                              <span className="strava-imported-pill">
                                <Check size={11} />
                                Ya importada
                              </span>
                            )}
                          </div>
                          <div className="strava-activity-meta tabular-nums">
                            <span>{formatActivityDate(activity.start_date_local || activity.start_date)}</span>
                            <span className="strava-metric-item">
                              <Clock size={12} />
                              {formatDuration(activity.moving_time)}
                            </span>
                            {activity.average_watts !== undefined && (
                              <span className="strava-metric-item">
                                <Zap size={12} />
                                {Math.round(activity.average_watts)} W
                              </span>
                            )}
                            {activity.average_heartrate !== undefined && (
                              <span className="strava-metric-item">
                                <Heart size={12} />
                                {Math.round(activity.average_heartrate)} ppm
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="strava-activity-metrics">
                          <span className="strava-metric-item">{distanceKm} km</span>
                          <span className="strava-metric-item strava-metric-muted">
                            <Mountain size={13} />+{elevM} m
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="strava-modal-footer">
          <span className="strava-footer-note tabular-nums">
            {importProgress
              ? `Descargando telemetría ${importProgress.current} de ${importProgress.total}...`
              : isConnected
                ? selectedIds.length > 0
                  ? `${selectedIds.length} ${selectedIds.length === 1 ? 'salida seleccionada' : 'salidas seleccionadas'}`
                  : 'Selecciona salidas para importar sus series de GPS, potencia y pulso.'
                : 'Tus credenciales permanecen localmente en tu navegador.'}
          </span>
          <div className="strava-footer-actions">
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={importProgress !== null}
            >
              Cerrar
            </button>
            {isConnected && (
              <button
                type="button"
                className="btn btn-strava"
                disabled={selectedIds.length === 0 || isBusy}
                onClick={() => void handleImportSelected()}
              >
                {importProgress ? (
                  <Loader2 size={15} className="strava-spin" />
                ) : (
                  <Download size={15} />
                )}
                Importar seleccionadas ({selectedIds.length})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
