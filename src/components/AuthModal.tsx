import { FormEvent, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { auvaneApi } from '../lib/api';
import type { AuthTab, PublicUser } from '../types/shop';

interface AuthModalProps {
  open: boolean;
  initialTab: AuthTab;
  checkoutPending: boolean;
  onClose: () => void;
  onAuthenticated: (user: PublicUser) => void;
  onTabChange: (tab: AuthTab) => void;
}

export function AuthModal({
  open,
  initialTab,
  checkoutPending,
  onClose,
  onAuthenticated,
  onTabChange,
}: AuthModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!open) return null;

  const switchTab = (next: AuthTab) => {
    setError('');
    setNotice('');
    onTabChange(next);
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const { user } = await auvaneApi.login({ email, password, rememberMe });
      setPassword('');
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { user } = await auvaneApi.register({
        fullName,
        email,
        phone,
        password,
        confirmPassword,
      });
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await auvaneApi.forgotPassword(email);
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={
        initialTab === 'signin'
          ? 'Sign In'
          : initialTab === 'signup'
            ? 'Create Account'
            : 'Forgot Password'
      }
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[460px]">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="font-mono-auvane text-[11px] tracking-[0.09em] text-[#e3c8b4] uppercase m-0 mb-1.5">
              Auvane Account
            </p>
            <h2 className="text-[26px] font-medium tracking-[-0.02em] text-[#f4efea] m-0 leading-[1.15]">
              {initialTab === 'signin'
                ? 'Welcome back'
                : initialTab === 'signup'
                  ? 'Create your account'
                  : 'Reset your password'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="auvane-icon-close"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {checkoutPending && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[rgba(227,200,180,0.1)] border border-[rgba(255,217,194,0.28)] text-[13px] text-[#ffd9c2]">
            Sign in or create an account to complete your order. We will return you straight to checkout.
          </div>
        )}

        {/* Connected tab switch */}
        {initialTab !== 'forgot' && (
          <div className="flex gap-1 p-1 mb-5 rounded-xl bg-[rgba(28,20,19,0.7)] border border-[rgba(244,226,212,0.12)]">
            <button
              type="button"
              onClick={() => switchTab('signin')}
              className={`flex-1 py-2 rounded-lg text-[13px] font-medium cursor-pointer border-0 transition-colors ${
                initialTab === 'signin'
                  ? 'bg-[#e3c8b4] text-[#1c1413]'
                  : 'bg-transparent text-[#cdbfb5] hover:text-[#f4efea]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchTab('signup')}
              className={`flex-1 py-2 rounded-lg text-[13px] font-medium cursor-pointer border-0 transition-colors ${
                initialTab === 'signup'
                  ? 'bg-[#e3c8b4] text-[#1c1413]'
                  : 'bg-transparent text-[#cdbfb5] hover:text-[#f4efea]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 px-3.5 py-2.5 rounded-xl bg-[rgba(196,86,70,0.18)] border border-[rgba(255,152,135,0.42)] text-[13px] text-[#ffd4cd]"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[rgba(227,200,180,0.12)] border border-[rgba(255,217,194,0.3)] text-[13px] text-[#f4efea]">
            {notice}
          </div>
        )}

        {initialTab === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label htmlFor="auth-email" className="auvane-label">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="auvane-input"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="auvane-label">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="auvane-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-transparent border-0 text-[#cdbfb5] hover:text-[#f4efea] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[13px]">
              <label className="inline-flex items-center gap-2 text-[#cdbfb5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="accent-[#e3c8b4] w-4 h-4"
                />
                Remember me
              </label>
              <button
                type="button"
                onClick={() => switchTab('forgot')}
                className="bg-transparent border-0 p-0 text-[#e3c8b4] hover:text-[#ffd9c2] cursor-pointer text-[13px]"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="auvane-btn-primary w-full py-3"
            >
              {loading ? 'Signing In…' : 'Sign In'}
            </button>

            <p className="text-center text-[13px] text-[#cdbfb5] m-0 pt-1">
              New to Auvane?{' '}
              <button
                type="button"
                onClick={() => switchTab('signup')}
                className="bg-transparent border-0 p-0 text-[#ffd9c2] underline underline-offset-4 cursor-pointer text-[13px]"
              >
                Create Account
              </button>
            </p>
          </form>
        )}

        {initialTab === 'signup' && (
          <form onSubmit={handleSignUp} className="space-y-3.5">
            <div>
              <label htmlFor="reg-name" className="auvane-label">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="auvane-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-email" className="auvane-label">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="auvane-input"
                />
              </div>
              <div>
                <label htmlFor="reg-phone" className="auvane-label">
                  Phone Number
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 012 3456"
                  className="auvane-input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="auvane-label">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="auvane-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center bg-transparent border-0 text-[#cdbfb5] hover:text-[#f4efea] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reg-confirm" className="auvane-label">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="auvane-input"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="auvane-btn-primary w-full py-3 mt-1"
            >
              {loading ? 'Creating Account…' : 'Create Account'}
            </button>

            <p className="text-center text-[13px] text-[#cdbfb5] m-0 pt-1">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchTab('signin')}
                className="bg-transparent border-0 p-0 text-[#ffd9c2] underline underline-offset-4 cursor-pointer text-[13px]"
              >
                Sign In
              </button>
            </p>
          </form>
        )}

        {initialTab === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <p className="text-[14px] text-[#cdbfb5] m-0 leading-[1.5]">
              Enter the email linked to your Auvane account and we will send recovery guidance.
            </p>
            <div>
              <label htmlFor="forgot-email" className="auvane-label">
                Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="auvane-input"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="auvane-btn-primary w-full py-3"
            >
              {loading ? 'Sending…' : 'Request Reset Link'}
            </button>
            <button
              type="button"
              onClick={() => switchTab('signin')}
              className="w-full py-2 bg-transparent border-0 text-[13px] text-[#cdbfb5] hover:text-[#f4efea] cursor-pointer"
            >
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
