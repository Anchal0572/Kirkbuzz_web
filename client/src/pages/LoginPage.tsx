import axios from 'axios';
import { Zap } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const redirectTo =
    (location.state as { from?: string } | null)?.from || '/dashboard';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.includes('@') || !password.trim()) {
      setError('Enter a valid email and password.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.error || 'Invalid email or password.');
      } else {
        setError('Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050811] px-4 py-12 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0b1224] p-6 shadow-2xl">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-slate-950">
            <Zap className="h-5 w-5 fill-slate-950" />
          </span>
          <span className="text-lg font-black text-white">
            Krikbuzz <span className="text-yellow-400">Live</span>
          </span>
        </Link>

        <h1 className="text-center text-xl font-bold text-white">Welcome Back</h1>
        <p className="mt-1 text-center text-xs text-slate-400">
          Sign in to make predictions, join fan chat, and ask AI.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-xs font-medium text-slate-300">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="w-full rounded-xl border border-slate-700 bg-[#050811] px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-700 bg-[#050811] px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-yellow-400 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-yellow-300 disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-400">
          Don&apos;t have an account?{' '}
          <Link to="/signup" className="font-semibold text-emerald-400 hover:underline">
            Sign Up
          </Link>
        </p>
      </div>
    </div>
  );
}
