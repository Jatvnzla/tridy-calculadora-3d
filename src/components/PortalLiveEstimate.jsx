import { AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import { formatMoney, formatVes } from '../js/calculator.js';

/**
 * Resumen del precio estimado mientras el cliente elige sus opciones.
 * El cálculo lo hace Supabase con el mismo motor que la solicitud real.
 */
export default function PortalLiveEstimate({
  estimate,
  status = 'idle',
  error = '',
  showVes = true,
  vesLabel = 'Bs.',
  onRetry,
}) {
  if (status === 'idle' && !estimate) return null;

  const updating = status === 'loading';
  const hasEstimate = Boolean(estimate);
  const currency = estimate?.currency || 'EUR';
  const totalVes = Number(estimate?.estimated_total_ves) || 0;
  const rate = Number(estimate?.ves_rate) || 0;

  let caption = 'Se actualiza automáticamente al cambiar tus opciones.';
  if (updating) {
    caption = hasEstimate
      ? 'Recalculando con tus opciones…'
      : 'Calculando tu estimado con las opciones elegidas…';
  } else if (status === 'error') {
    caption = hasEstimate
      ? 'No pudimos actualizar el precio. Este es el último estimado.'
      : 'No pudimos calcular el estimado en vivo.';
  }

  return (
    <section
      className={`client-live-estimate${updating ? ' is-updating' : ''}${status === 'error' ? ' has-error' : ''}`}
      aria-live="polite"
      aria-busy={updating}
    >
      <div className="client-live-estimate-main">
        <span className="client-live-estimate-icon" aria-hidden="true">
          <Sparkles size={18} />
        </span>
        <div className="client-live-estimate-copy">
          <span className="client-step-kicker">Estimado en vivo</span>
          <p>{caption}</p>
        </div>
        <div className="client-live-estimate-total">
          {hasEstimate ? (
            <>
              <strong>{formatMoney(estimate.estimated_total, currency)}</strong>
              {showVes && totalVes > 0 && rate > 0 ? (
                <small>
                  Aprox. {formatVes(totalVes, vesLabel)} a tasa {rate.toFixed(2)}
                </small>
              ) : null}
            </>
          ) : (
            <span className="client-live-estimate-wait">
              <RefreshCw size={15} className="spin" aria-hidden="true" /> Calculando…
            </span>
          )}
        </div>
      </div>
      {status === 'error' ? (
        <div className="client-live-estimate-error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error || 'No se pudo actualizar el estimado en vivo.'}</span>
          {onRetry ? (
            <button type="button" onClick={onRetry}>
              Reintentar
            </button>
          ) : null}
        </div>
      ) : null}
      {hasEstimate && estimate.disclaimer ? (
        <p className="client-live-estimate-note">{estimate.disclaimer}</p>
      ) : null}
    </section>
  );
}
