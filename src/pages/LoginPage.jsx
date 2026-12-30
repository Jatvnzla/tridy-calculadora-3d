import { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppProvider.jsx';
import { Button } from '../components/ui.jsx';
import logoUrl from '../assets/logo.webp';

function friendlyAuthError(error) {
  const raw = String(error?.message || '');
  const code = String(error?.code || error?.status || '');
  if (/invalid login credentials/i.test(raw) || code === 'invalid_credentials') {
    return 'Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.';
  }
  if (/email not confirmed/i.test(raw)) return 'Tu correo todavía no está confirmado. Pide al administrador que active la cuenta.';
  if (/too many requests|rate limit/i.test(raw)) return 'Demasiados intentos. Espera unos minutos antes de volver a probar.';
  if (/failed to fetch|network|load failed/i.test(raw)) return 'No se pudo conectar con el servidor. Revisa tu conexión a internet.';
  return raw || 'No se pudo iniciar sesión. Inténtalo de nuevo.';
}

export default function LoginPage() {
  const { signIn } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Escribe tu correo y contraseña.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signIn(email, password);
    } catch (err) {
      setError(friendlyAuthError(err));
      setSubmitting(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-glow login-glow-a" aria-hidden="true" />
      <div className="login-glow login-glow-b" aria-hidden="true" />
      <div className="login-layout">
        <section className="login-hero">
          <div className="login-brand">
            <img src={logoUrl} alt="TRiDY" className="login-logo" />
            <span>TRiDY</span>
          </div>
          <div className="login-hero-copy">
            <span className="eyebrow">
              <Sparkles size={14} aria-hidden="true" /> Herramienta interna
            </span>
            <h1>
              Tus pedidos,
              <br />
              <span>en orden y a tiempo.</span>
            </h1>
            <p>
              Cotiza, prioriza y da seguimiento a cada pedido desde un solo lugar. Pensado para el taller,
              no para el cliente.
            </p>
          </div>
          <ul className="login-points">
            <li>
              <span>01</span> Pedidos con varios productos en una sola cotización
            </li>
            <li>
              <span>02</span> Etapas de producción y cobro siempre claras
            </li>
            <li>
              <span>03</span> Sincronizado y seguro en la nube
            </li>
          </ul>
        </section>

        <section className="login-card" aria-labelledby="login-title">
          <div className="login-card-logo">
            <img src={logoUrl} alt="" />
          </div>
          <div className="login-card-head">
            <h2 id="login-title">Bienvenido de nuevo</h2>
            <p>Inicia sesión para entrar a tu taller.</p>
          </div>
          <form onSubmit={handleSubmit} className="login-form" noValidate>
            <label className="field" htmlFor="login-email">
              <span className="field-label">Correo electrónico</span>
              <span className="input-icon-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  id="login-email"
                  className="input has-icon"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="tucorreo@ejemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                />
              </span>
            </label>
            <label className="field" htmlFor="login-password">
              <span className="field-label">Contraseña</span>
              <span className="input-icon-wrap">
                <Lock size={17} aria-hidden="true" />
                <input
                  id="login-password"
                  className="input has-icon has-trailing"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            {error ? (
              <div className="form-error" role="alert">
                {error}
              </div>
            ) : null}
            <Button type="submit" variant="primary" size="lg" loading={submitting} className="btn-full">
              {submitting ? 'Entrando...' : 'Entrar al taller'}
            </Button>
          </form>
          <div className="login-card-foot">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Acceso privado. Solo cuentas autorizadas por TRiDY.</span>
          </div>
        </section>
      </div>
    </div>
  );
}
