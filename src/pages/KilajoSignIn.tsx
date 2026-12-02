import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const KilajoSignIn: React.FC = () => {
  const navigate = useNavigate();
  const { user, signInWithGoogleJwt, signInWithEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('••••••••••••');
  const [showPw, setShowPw] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const hasValidClientId =
    typeof clientId === 'string' &&
    clientId.trim().length > 0 &&
    !clientId.includes('your-google-client-id');

  useEffect(() => {
    if (user) {
      navigate('/journal', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (!hasValidClientId || !googleBtnRef.current) return;

    const initGoogle = () => {
      const gis = window.google?.accounts?.id;
      if (!gis || !googleBtnRef.current) return false;

      gis.initialize({
        client_id: clientId.trim(),
        callback: (response) => {
          if (response.credential) {
            try {
              signInWithGoogleJwt(response.credential);
              navigate('/journal');
            } catch {
              setGoogleError('Failed to verify Google ID token.');
            }
          } else {
            setGoogleError('Google sign-in did not return a credential.');
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      const buttonWidth = Math.min(400, googleBtnRef.current.offsetWidth || 360);
      gis.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: buttonWidth,
        text: 'continue_with',
        shape: 'rectangular',
      });
      return true;
    };

    if (!initGoogle()) {
      const interval = setInterval(() => {
        if (initGoogle()) clearInterval(interval);
      }, 250);
      return () => clearInterval(interval);
    }
  }, [hasValidClientId, clientId, signInWithGoogleJwt, navigate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    signInWithEmail(email.trim());
    navigate('/journal');
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-gutter-lg bg-light-surface text-light-on-surface font-body antialiased">
      <main className="w-full max-w-md flex flex-col gap-gutter-lg">
        <div className="flex flex-col items-center gap-gutter-sm text-center">
          <Link to="/">
            <img src="/kilajo-logo.png" alt="Kilajo" className="h-12 w-auto object-contain" />
          </Link>
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Sign in to your trading desk
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Access your synced MT4/MT5 journal, analytics, and prop guard.
          </p>
        </div>

        <article className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg">
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Email address
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="trader@kilajo.io"
                className="rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
              />
            </label>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="font-label text-label-sm text-light-on-surface-variant"
                >
                  Password
                </label>
                <a href="#forgot" className="font-label text-label-sm text-light-primary hover:underline">
                  Forgot password?
                </a>
              </div>
              <div className="relative flex items-center">
                <input
                  id="auth-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pr-10 rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => !p)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-3 text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {showPw ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container"
            >
              Sign In to Kilajo
            </button>
          </form>

          <div className="flex items-center gap-gutter-sm">
            <div className="flex-1 h-px bg-light-outline-variant" />
            <span className="font-label text-label-sm text-light-on-surface-variant">OR</span>
            <div className="flex-1 h-px bg-light-outline-variant" />
          </div>

          {hasValidClientId ? (
            <div className="flex flex-col gap-gutter-xs">
              <div ref={googleBtnRef} className="w-full flex justify-center min-h-[40px]" />
              {googleError && (
                <p className="font-body text-body-sm text-light-error text-center">{googleError}</p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-xs">
              <button
                type="button"
                onClick={() =>
                  setGoogleError(
                    'Google OAuth is not configured yet. Add VITE_GOOGLE_CLIENT_ID to your .env file (see .env.example) and restart Vite.'
                  )
                }
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
              {googleError && (
                <p className="font-body text-body-sm text-warning text-center">{googleError}</p>
              )}
            </div>
          )}
        </article>

        <p className="text-center font-body text-body-sm text-light-on-surface-variant">
          New to Kilajo?{' '}
          <Link to="/#pricing" className="font-label text-light-primary hover:underline">
            Start your free journal
          </Link>
        </p>
      </main>
    </div>
  );
};
