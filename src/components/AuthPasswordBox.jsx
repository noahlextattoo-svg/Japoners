import { useState } from 'react';

export default function AuthPasswordBox({
  supabase,
  email = '',
  onEmailChange,
  mode = 'forgot', // 'forgot' | 'reset' | 'change'
  onModeChange,
  onSuccess,
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handleSendResetEmail(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Escribe tu correo electrónico.');
      return;
    }

    setLoading(true);
    const { error: supaError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    setLoading(false);

    if (supaError) {
      setError(supaError.message);
      return;
    }

    setMessage('Te hemos enviado un enlace a tu correo para recuperar la contraseña.');
    onSuccess?.('reset-email-sent');
  }

  async function handleSavePassword(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    const { error: supaError } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (supaError) {
      setError(supaError.message);
      return;
    }

    setPassword('');
    setConfirmPassword('');
    setMessage('Contraseña actualizada correctamente.');
    onSuccess?.('password-updated');
  }

  if (mode === 'forgot') {
    return (
      <form
        onSubmit={handleSendResetEmail}
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-stone-900">Recuperar contraseña</h3>
          {onModeChange && (
            <button
              type="button"
              onClick={() => onModeChange('login')}
              className="text-xs font-medium text-stone-500 hover:text-stone-800"
            >
              Volver
            </button>
          )}
        </div>

        <input
          type="email"
          value={email}
          onChange={(e) => onEmailChange?.(e.target.value)}
          placeholder="tu@correo.com"
          className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-700"
        />

        {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
        {message && <p className="text-xs font-medium text-emerald-700">{message}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
        >
          {loading ? 'Enviando...' : 'Enviar enlace de recuperación'}
        </button>
      </form>
    );
  }

  return (
    <form
      onSubmit={handleSavePassword}
      className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
    >
      <h3 className="text-sm font-bold text-stone-900">
        {mode === 'reset' ? 'Crear nueva contraseña' : 'Cambiar contraseña'}
      </h3>

      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Nueva contraseña (mín. 6 caracteres)"
        className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-700"
      />

      <input
        type="password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        placeholder="Repite la nueva contraseña"
        className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-700"
      />

      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
      {message && <p className="text-xs font-medium text-emerald-700">{message}</p>}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
      >
        {loading ? 'Guardando...' : 'Guardar contraseña'}
      </button>
    </form>
  );
}
