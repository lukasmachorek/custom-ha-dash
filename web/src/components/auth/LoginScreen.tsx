import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Delete,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { useDashboard } from '../../store/useDashboard';

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function LoginScreen() {
  const { login, demoMode, requiresSetup } = useDashboard();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitCredentials = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Zadej prosím heslo nebo PIN.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await login(trimmed);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Přihlášení se nezdařilo. Zkus to prosím znovu.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCredentials(password);
  };

  const handleDigit = (digit: string) => {
    if (submitting) return;
    setError(null);
    setPassword((prev) => (prev.length < 32 ? `${prev}${digit}` : prev));
  };

  const handleBackspace = () => {
    if (submitting) return;
    setError(null);
    setPassword((prev) => prev.slice(0, -1));
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#060911] flex items-center justify-center p-4 sm:p-6">
      {/* Blurred Ambient 3D Floorplan Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/floorplan-night.webp"
          alt=""
          className="h-full w-full object-contain scale-110 opacity-28 blur-xl saturate-125 select-none"
          draggable={false}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(6, 9, 17, 0.35) 0%, rgba(6, 9, 17, 0.86) 62%, rgba(6, 9, 17, 0.97) 100%)',
          }}
        />
        <div className="absolute -top-28 left-1/4 h-80 w-80 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
      </div>

      {/* Main Glass Card */}
      <div className="relative z-10 w-full max-w-md glass-popover rounded-3xl p-6 sm:p-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 via-slate-900/80 to-sky-400/20 border border-slate-700/70 shadow-lg shadow-black/40">
            <Home className="h-6 w-6 text-amber-300" />
            <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full bg-sky-400 ring-2 ring-[#090e19]" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">Domov</h1>
          <p className="mt-1 text-sm text-slate-400">3D Home Assistant Dashboard</p>
        </div>

        {/* Demo Mode Hint Banner */}
        {demoMode && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200/95">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="leading-snug">
                Demo režim – výchozí PIN:{' '}
                <strong className="font-mono text-amber-100">1234</strong> nebo{' '}
                <strong className="font-mono text-amber-100">demo1234</strong>
              </span>
            </div>
            <button
              type="button"
              id="btn-fill-demo-pin"
              onClick={() => {
                setPassword('1234');
                setError(null);
              }}
              className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/25 transition-colors cursor-pointer"
            >
              Vyplnit
            </button>
          </div>
        )}

        {/* Missing AUTH_HASH Warning */}
        {requiresSetup && !demoMode && (
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-semibold text-rose-100">Chybí nastavení AUTH_HASH</p>
              <p className="mt-0.5 text-rose-200/80 leading-relaxed">
                Na serveru ještě není nastaven hash hesla. Vygeneruj jej příkazem{' '}
                <code className="font-mono text-rose-100">npm run hash-password</code> a ulož do{' '}
                <code className="font-mono text-rose-100">.env</code>.
              </p>
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="login-password"
                className="text-xs font-medium uppercase tracking-wider text-slate-400"
              >
                Heslo nebo PIN
              </label>
              <button
                type="button"
                id="btn-toggle-keypad"
                onClick={() => setShowKeypad((prev) => !prev)}
                className="text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
              >
                {showKeypad ? 'Skrýt klávesnici' : 'Číselný PIN'}
              </button>
            </div>

            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Zadej PIN nebo heslo…"
                autoComplete="current-password"
                autoFocus
                disabled={submitting}
                aria-label="Heslo nebo PIN"
                className="w-full rounded-2xl border border-slate-700/75 bg-slate-950/75 pl-10 pr-11 py-3.5 text-base font-mono tracking-widest text-slate-100 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-sky-400/70 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition-all disabled:opacity-50"
              />
              <button
                type="button"
                id="btn-toggle-password-visibility"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Skrýt heslo' : 'Zobrazit heslo'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Optional Compact Numeric PIN Pad */}
          {showKeypad && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {KEYPAD_DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigit(digit)}
                  disabled={submitting}
                  className="h-11 rounded-xl border border-slate-800/90 bg-slate-900/75 font-mono text-base font-semibold text-slate-100 hover:border-slate-600/80 hover:bg-slate-800/80 active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPassword('');
                  setError(null);
                }}
                disabled={submitting}
                className="h-11 rounded-xl border border-slate-800/90 bg-slate-900/50 text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                Smazat
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                disabled={submitting}
                className="h-11 rounded-xl border border-slate-800/90 bg-slate-900/75 font-mono text-base font-semibold text-slate-100 hover:border-slate-600/80 hover:bg-slate-800/80 active:scale-[0.97] transition-all cursor-pointer disabled:opacity-40"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                disabled={submitting}
                aria-label="Smazat poslední znak"
                className="h-11 rounded-xl border border-slate-800/90 bg-slate-900/50 flex items-center justify-center text-slate-300 hover:text-slate-100 hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                <Delete className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Error Feedback */}
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {error}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            id="btn-login-submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-300 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Přihlašuji…</span>
              </>
            ) : (
              <>
                <span>Otevřít dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Security Footer */}
        <div className="mt-6 pt-4 border-t border-slate-800/80 flex items-center justify-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" />
          <span>Zabezpečená NAS brána • HA token nikdy neopouští server</span>
        </div>
      </div>
    </div>
  );
}
