import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Eye, EyeOff, House, LockKeyhole, Mail } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import pirnavLogo from "@/assets/pirnav-logo.png";
import { loginRequest, registerRequest, requestPasswordReset, resetPassword } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { getDashboardPathByRole } from "@/lib/roles";
import { getEmailValidationError } from "@/lib/emailValidation";
import {
  clearRememberedLogin,
  readRememberedLogin,
  writeRememberedLogin,
} from "@/lib/session";
import {
  getPasswordStrength,
  getPasswordValidationError,
} from "@/lib/passwordValidation";
import SocialAuthButtons from "@/components/auth/SocialAuthButtons";

const emailValid = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const Error = ({ error }) =>
  error ? (
    <p className="rounded-lg bg-rose-50 p-3 text-sm font-medium text-rose-700">
      {error?.response?.data?.message || "Something went wrong. Please try again."}
    </p>
  ) : null;

const InactivityNotice = () => (
  <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] font-semibold text-amber-900">
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-200/80 text-xs font-black text-amber-800">
      !
    </span>
    <span>Session Expired</span>
  </div>
);

export default function LoginPage({ signup = false }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isInactiveLogout = new URLSearchParams(location.search).get("reason") === "inactivity";
  const { setAuthSession } = useAuth();
  const [mode, setMode] = useState(signup ? "signup" : "login");
  const [savedLogin] = useState(() => readRememberedLogin());
  const [remember, setRemember] = useState(() => Boolean(savedLogin?.email));
  const [form, setForm] = useState(() => ({
    name: "",
    email: savedLogin?.email || "",
    password: savedLogin?.password || "",
  }));
  const [show, setShow] = useState(false);
  const [signupConfirmPassword, setSignupConfirmPassword] = useState("");
  const [showSignupConfirmPassword, setShowSignupConfirmPassword] = useState(false);
  const [signupConfirmPasswordTouched, setSignupConfirmPasswordTouched] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const signupConfirmPasswordError = signupConfirmPasswordTouched
    ? !signupConfirmPassword
      ? "Confirm your password"
      : signupConfirmPassword !== form.password
        ? "Confirm password must match password"
        : ""
    : "";
  const resetPasswordValidationError = getPasswordValidationError(newPassword);
  const resetConfirmPasswordError = !confirmPassword
    ? "Confirm your password"
    : confirmPassword !== newPassword
      ? "Confirm password must match new password"
      : "";
  const resetPasswordStrength = getPasswordStrength(newPassword);
  const isResetPasswordFormValid =
    /^\d{6}$/.test(otp) &&
    Boolean(confirmPassword) &&
    !resetPasswordValidationError &&
    !resetConfirmPasswordError;

  const auth = useMutation({
    mutationFn: () =>
      mode === "login"
        ? loginRequest({
            email: form.email.trim().toLowerCase(),
            password: form.password,
            rememberMe: remember,
          })
        : registerRequest({
            name: form.name.trim(),
            email: form.email.trim().toLowerCase(),
            password: form.password,
            role: "Developer",
          }),
    onSuccess: (data) => {
      if (mode === "signup") {
        setSignupConfirmPassword("");
        setShowSignupConfirmPassword(false);
        setSignupConfirmPasswordTouched(false);
        setMode("login");
        return;
      }
      if (remember && form.email) {
        writeRememberedLogin({
          email: form.email.trim().toLowerCase(),
          password: form.password,
          user: data?.user || null,
        });
      } else if (!remember) {
        clearRememberedLogin();
      }
      setAuthSession(data, { rememberMe: remember, freshLogin: true });
      navigate(getDashboardPathByRole(data?.user?.role), { replace: true, state: null });
    },
  });
  const requestReset = useMutation({
    mutationFn: () => requestPasswordReset({ email: form.email.trim().toLowerCase() }),
    onSuccess: () => setSent(true),
  });
  const reset = useMutation({
    mutationFn: () => resetPassword({ email: form.email.trim().toLowerCase(), otp, newPassword }),
    onSuccess: () => {
      setForgot(false);
      setSent(false);
      setOtp("");
      setNewPassword("");
      setConfirmPassword("");
      setShowResetPassword(false);
      setShowResetConfirmPassword(false);
      setSuccessMessage("Password updated successfully. Please sign in.");
    },
  });
  const submit = (event) => {
    event.preventDefault();
    if (mode === "signup") {
      setSignupConfirmPasswordTouched(true);
      if (!signupConfirmPassword || signupConfirmPassword !== form.password) {
        return;
      }

      const validationError = getEmailValidationError(form.email);
      if (validationError) {
        setEmailError(validationError);
        return;
      }
    } else if (!emailValid(form.email)) {
      return;
    }
    setEmailError("");
    if (form.password && (mode !== "signup" || form.name.trim().length >= 2)) auth.mutate();
  };
  const bugRef = useRef(null);
  const [bugBubble, setBugBubble] = useState(null);

  const handleBugMouseEnter = () => {
    const bugEl = bugRef.current;
    if (!bugEl) return;
    const rect = bugEl.getBoundingClientRect();
    const bubbleWidth = Math.min(244, window.innerWidth - 24);
    const bubbleHeight = 122;
    const margin = 12;
    const bugCenterX = rect.left + rect.width / 2;

    const left = Math.max(
      margin,
      Math.min(bugCenterX - bubbleWidth / 2, window.innerWidth - bubbleWidth - margin)
    );
    const placeBelow = rect.top < bubbleHeight + 12;
    const top = placeBelow
      ? Math.min(rect.bottom + 6, window.innerHeight - bubbleHeight - margin)
      : Math.max(margin, rect.top - bubbleHeight - 4);

    setBugBubble({ top, left, width: bubbleWidth, height: bubbleHeight, placeBelow });
  };

  const handleBugMouseLeave = () => {
    setBugBubble(null);
  };

  const field =
    "h-12 w-full rounded-lg border border-slate-300 bg-white px-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-violet-600 focus:ring-4 focus:ring-violet-100";

  return (
    <main
      data-theme="light"
      data-theme-lock="light"
      className="auth-theme-lock relative flex min-h-screen flex-col overflow-x-clip bg-[linear-gradient(135deg,#ede9fe_0%,#f5f7ff_42%,#e0f2fe_76%,#e0e7ff_100%)] px-5 py-3 text-slate-950 lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-28 -top-28 h-[32rem] w-[32rem] rounded-full bg-violet-400/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 left-1/3 h-[30rem] w-[34rem] rounded-full bg-sky-300/30 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -right-24 top-1/4 h-[32rem] w-[30rem] rounded-full bg-indigo-300/25 blur-3xl"
      />
      <div
        ref={bugRef}
        className="cc-roam"
        aria-hidden="true"
        onMouseEnter={handleBugMouseEnter}
        onMouseLeave={handleBugMouseLeave}
      >
        <svg width="88" height="103" viewBox="0 0 96 112">
          <defs>
            <linearGradient id="cc-roam-rb" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8B5CF6" />
              <stop offset="1" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <g className="cc-la" fill="none" strokeLinecap="round">
            <path d="M31 52 Q14 46 7 38" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M31 82 Q16 90 10 100" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M65 68 Q82 68 89 70" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M31 52 Q14 46 7 38" stroke="#5B3FD6" strokeWidth="3.6" />
            <path d="M31 82 Q16 90 10 100" stroke="#5B3FD6" strokeWidth="3.6" />
            <path d="M65 68 Q82 68 89 70" stroke="#5B3FD6" strokeWidth="3.6" />
          </g>
          <g className="cc-lb" fill="none" strokeLinecap="round">
            <path d="M31 68 Q14 68 7 70" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M65 52 Q82 46 89 38" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M65 82 Q80 90 86 100" stroke="#FFFFFF" strokeWidth="6.5" />
            <path d="M31 68 Q14 68 7 70" stroke="#5B3FD6" strokeWidth="3.6" />
            <path d="M65 52 Q82 46 89 38" stroke="#5B3FD6" strokeWidth="3.6" />
            <path d="M65 82 Q80 90 86 100" stroke="#5B3FD6" strokeWidth="3.6" />
          </g>
          <g fill="none" strokeLinecap="round">
            <path d="M41 16 Q34 8 28 7" stroke="#fff" strokeWidth="6" />
            <path d="M55 16 Q62 8 68 7" stroke="#fff" strokeWidth="6" />
            <path d="M41 16 Q34 8 28 7" stroke="#5B3FD6" strokeWidth="3.2" />
            <path d="M55 16 Q62 8 68 7" stroke="#5B3FD6" strokeWidth="3.2" />
          </g>
          <circle cx="26" cy="6" r="5" fill="#fff" />
          <circle cx="26" cy="6" r="3" fill="none" stroke="#2563EB" strokeWidth="2.4" />
          <circle cx="70" cy="6" r="5" fill="#fff" />
          <circle cx="70" cy="6" r="3" fill="none" stroke="#2563EB" strokeWidth="2.4" />
          <ellipse cx="48" cy="68" rx="28" ry="34" fill="url(#cc-roam-rb)" stroke="#fff" strokeWidth="2.5" />
          <circle cx="48" cy="31" r="16" fill="url(#cc-roam-rb)" stroke="#fff" strokeWidth="2.5" />
          <path d="M48 54v32M32 70h32" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
        </svg>
      </div>
      {bugBubble ? (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            top: `${bugBubble.top}px`,
            left: `${bugBubble.left}px`,
            width: `${bugBubble.width}px`,
            height: `${bugBubble.height}px`,
          }}
          className="pointer-events-none z-30 flex items-center justify-center drop-shadow-[0_10px_24px_rgba(99,102,241,0.16)]"
        >
          <svg
            viewBox="0 0 220 116"
            className="h-full w-full overflow-visible"
            style={bugBubble.placeBelow ? { transform: "scaleY(-1)" } : undefined}
          >
            <path
              d="M78 82 C44 86 18 68 24 46 C26 24 52 14 74 22 C86 6 132 6 146 22 C176 14 202 32 198 56 C198 78 168 90 114 82 C104 94 94 106 84 114 C86 102 86 92 78 82 Z"
              fill="rgba(255, 255, 255, 0.96)"
              stroke="#c7d2fe"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className="absolute inset-x-8 text-center text-[13px] font-bold leading-tight text-slate-900"
            style={{
              top: bugBubble.placeBelow ? "56%" : "43%",
              transform: "translateY(-50%)",
            }}
          >
            Oops! I&apos;m the wrong bug!
          </span>
        </div>
      ) : null}
      <header className="pointer-events-none relative z-10 mx-auto flex w-full max-w-6xl shrink-0 items-center justify-between">
        <Link to="/" className="pointer-events-auto">
          <img
            className="block h-[60px] w-[250px] max-w-full"
            style={{
              width: "min(250px, 46vw)",
              height: "min(60px, 11.04vw)",
              maxWidth: "min(250px, 46vw)",
              objectFit: "cover",
              objectPosition: "center",
            }}
            src={pirnavLogo}
            alt="PLUXCODE"
          />
        </Link>
        <Link
          to="/"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/85 px-4 py-2.5 text-sm font-bold text-violet-700 shadow-[0_4px_14px_rgba(99,102,241,0.14)] transition hover:border-violet-300 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2"
        >
          <House aria-hidden="true" size={18} />
          Home
        </Link>
      </header>
      <div className="pointer-events-none relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 py-4 lg:min-h-0 lg:grid-cols-[1fr_430px] lg:py-2">
        <section className="relative isolate hidden min-h-[28rem] lg:flex lg:min-h-0 lg:flex-col lg:justify-center">
          <div className="relative z-10 max-w-[35rem]">
            <h1 className="text-[2.75rem] font-black leading-[1.08] tracking-tight text-slate-950 xl:text-[3.25rem]">
              Work with clarity.{" "}
              <span className="block bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 bg-clip-text text-transparent">
                Deliver with confidence.
              </span>
            </h1>
            <p className="mt-5 max-w-md text-[17px] leading-relaxed text-slate-600">
              A focused workspace for development, QA, project management and collaboration.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {["Track bugs", "Assign & triage", "Ship faster"].map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-2 rounded-full bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200/70 backdrop-blur-sm"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-600" aria-hidden="true" />
                  {label}
                </span>
              ))}
            </div>
            <div className="mt-9 flex flex-wrap items-start gap-5">
              <div className="w-[225px] -rotate-2 rounded-2xl bg-white/95 p-4 shadow-[0_14px_34px_-10px_rgba(99,102,241,0.18)] ring-1 ring-slate-200/70 backdrop-blur-sm">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-slate-400">CC-142</span>
                  <span className="text-violet-600">In progress</span>
                </div>
                <p className="mt-2 text-[13.5px] font-bold text-slate-900">
                  Login fails on Safari
                </p>
                <span className="mt-2.5 inline-block rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">
                  High
                </span>
              </div>
              <div className="mt-4 w-[235px] rotate-2 rounded-2xl bg-white/95 p-4 shadow-[0_14px_34px_-10px_rgba(59,130,246,0.18)] ring-1 ring-slate-200/70 backdrop-blur-sm">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-slate-400">CC-157</span>
                  <span className="text-emerald-600">Resolved</span>
                </div>
                <p className="mt-2 text-[13.5px] font-bold text-slate-900">
                  Null pointer in checkout
                </p>
                <span className="mt-2.5 inline-block rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-600">
                  Critical
                </span>
              </div>
            </div>
          </div>
        </section>
        <section className="pointer-events-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/70 sm:p-8">
          <h2 className="text-2xl font-black">
            {forgot
              ? sent
                ? "Set a new password"
                : "Reset your password"
              : mode === "signup"
                ? "Create your workspace"
                : "Welcome back"}
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            {forgot
              ? "Use your workspace email to securely reset access."
              : mode === "signup"
                ? "Start with a PLUXCODE workspace for your team."
                : "Sign in to your PLUXCODE workspace"}
          </p>
          {isInactiveLogout && <InactivityNotice />}
          {!forgot && successMessage ? (
            <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-700">
              {successMessage}
            </p>
          ) : null}
          {forgot ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (sent) {
                  if (isResetPasswordFormValid) reset.mutate();
                  return;
                }
                requestReset.mutate();
              }}
              className="mt-7 space-y-4"
            >
              <label className="block text-sm font-bold">
                Email
                <input
                  className={field + " mt-1.5"}
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  required
                />
              </label>
              {sent && (
                <>
                  <label className="block text-sm font-bold">
                    One-time password
                    <input
                      className={field + " mt-1.5"}
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      required
                    />
                  </label>
                  <label className="block text-sm font-bold">
                    New password
                    <div className="relative mt-1.5">
                      <input
                        aria-invalid={Boolean(resetPasswordValidationError)}
                        className={field + " pr-12"}
                        type={showResetPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        required
                      />
                      <button
                        type="button"
                        aria-label={showResetPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-3 text-slate-500"
                        onClick={() => setShowResetPassword((current) => !current)}
                      >
                        {showResetPassword ? <Eye size={20} /> : <EyeOff size={20} />}
                      </button>
                    </div>
                  </label>
                  {resetPasswordValidationError ? (
                    <p role="alert" className="text-sm font-semibold text-rose-600">
                      {resetPasswordValidationError}
                    </p>
                  ) : null}
                  {newPassword ? (
                    <div className="flex items-center gap-3" aria-live="polite">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={
                            "h-full rounded-full transition-all duration-300 " +
                            (resetPasswordStrength.tone === "rose"
                              ? "bg-rose-500"
                              : resetPasswordStrength.tone === "amber"
                                ? "bg-amber-400"
                                : "bg-emerald-500")
                          }
                          style={{ width: `${resetPasswordStrength.width}%` }}
                        />
                      </div>
                      <span className="min-w-[56px] text-right text-xs font-semibold">
                        {resetPasswordStrength.label}
                      </span>
                    </div>
                  ) : null}
                  <label className="block text-sm font-bold">
                    Confirm password
                    <div className="relative mt-1.5">
                      <input
                        aria-invalid={Boolean(resetConfirmPasswordError)}
                        className={field + " pr-12"}
                        type={showResetConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        required
                      />
                      <button
                        type="button"
                        aria-label={showResetConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                        className="absolute right-3 top-3 text-slate-500"
                        onClick={() => setShowResetConfirmPassword((current) => !current)}
                      >
                        {showResetConfirmPassword ? <Eye size={20} /> : <EyeOff size={20} />}
                      </button>
                    </div>
                  </label>
                  {resetConfirmPasswordError ? (
                    <p role="alert" className="text-sm font-semibold text-rose-600">
                      {resetConfirmPasswordError}
                    </p>
                  ) : null}
                </>
              )}
              <Error error={requestReset.error || reset.error} />
              <button
                className="h-12 w-full rounded-lg bg-gradient-to-r from-violet-700 to-blue-600 font-bold text-white"
                disabled={
                  requestReset.isPending ||
                  reset.isPending ||
                  (sent && !isResetPasswordFormValid)
                }
              >
                {sent ? "Update password" : "Send OTP"}
              </button>
              <button
                type="button"
                className="w-full text-sm font-bold text-violet-700"
                onClick={() => {
                  setForgot(false);
                  setShowResetPassword(false);
                  setShowResetConfirmPassword(false);
                }}
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={submit} className="mt-7 space-y-4 lg:mt-5 lg:space-y-3">
              {mode === "signup" && (
                <label className="block text-sm font-bold">
                  Admin name
                  <input
                    className={field + " mt-1.5"}
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    required
                    minLength="2"
                  />
                </label>
              )}
              <label className="block text-sm font-bold">
                Email
                <div className="relative mt-1.5">
                  {mode === "login" ? (
                    <Mail
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600"
                    />
                  ) : null}
                  <input
                    className={field + (mode === "login" ? " pl-11" : "")}
                    aria-invalid={Boolean(emailError)}
                    aria-describedby={emailError ? "registration-email-error" : undefined}
                    type="email"
                    placeholder={mode === "login" ? "you@company.com" : "name@company.com"}
                    value={form.email}
                    onInvalid={(event) => {
                      if (mode !== "signup") return;
                      event.preventDefault();
                      setEmailError(getEmailValidationError(event.currentTarget.value));
                    }}
                    onChange={(event) => {
                      auth.reset();
                      setEmailError("");
                      setForm({ ...form, email: event.target.value });
                    }}
                    required
                  />
                </div>
                {emailError && (
                  <span id="registration-email-error" role="alert" className="mt-1 block text-sm font-semibold text-rose-600">
                    {emailError}
                  </span>
                )}
              </label>
              <label className="block text-sm font-bold">
                Password
                <div className="relative mt-1.5">
                  {mode === "login" ? (
                    <LockKeyhole
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600"
                    />
                  ) : null}
                  <input
                    className={field + (mode === "login" ? " pl-11" : "") + " pr-12"}
                    type={show ? "text" : "password"}
                    placeholder={mode === "login" ? "Enter your password" : "Create a password"}
                    value={form.password}
                    onChange={(event) => setForm({ ...form, password: event.target.value })}
                    required
                  />
                  <button
                    type="button"
                    aria-label="Toggle password"
                    className="absolute right-3 top-3 text-slate-500"
                    onClick={() => setShow(!show)}
                  >
                    {show ? <Eye size={20} /> : <EyeOff size={20} />}
                  </button>
                </div>
              </label>
              {mode === "signup" ? (
                <label className="block text-sm font-bold" htmlFor="signup-confirm-password">
                  Confirm password
                  <div className="relative mt-1.5">
                    <input
                      id="signup-confirm-password"
                      name="signupConfirmPassword"
                      aria-invalid={Boolean(signupConfirmPasswordError)}
                      aria-describedby={
                        signupConfirmPasswordError
                          ? "signup-confirm-password-error"
                          : undefined
                      }
                      autoComplete="new-password"
                      className={field + " pr-12"}
                      type={showSignupConfirmPassword ? "text" : "password"}
                      value={signupConfirmPassword}
                      onBlur={() => setSignupConfirmPasswordTouched(true)}
                      onChange={(event) => {
                        auth.reset();
                        setSignupConfirmPassword(event.target.value);
                      }}
                      required
                    />
                    <button
                      type="button"
                      aria-label={
                        showSignupConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      aria-pressed={showSignupConfirmPassword}
                      className="absolute right-3 top-3 text-slate-500"
                      disabled={auth.isPending}
                      onClick={() =>
                        setShowSignupConfirmPassword((current) => !current)
                      }
                    >
                      {showSignupConfirmPassword ? (
                        <Eye size={20} />
                      ) : (
                        <EyeOff size={20} />
                      )}
                    </button>
                  </div>
                  {signupConfirmPasswordError ? (
                    <span
                      id="signup-confirm-password-error"
                      role="alert"
                      className="mt-1 block text-sm font-semibold text-rose-600"
                    >
                      {signupConfirmPasswordError}
                    </span>
                  ) : null}
                </label>
              ) : null}
              {mode === "login" && (
                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(event) => {
                        const isChecked = event.target.checked;
                        setRemember(isChecked);
                        if (!isChecked) {
                          clearRememberedLogin();
                        }
                      }}
                    />
                    Remember me
                  </label>
                  <button
                    type="button"
                    className="font-bold text-violet-700"
                    onClick={() => {
                      setForgot(true);
                      setShowResetPassword(false);
                      setShowResetConfirmPassword(false);
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
              <Error error={auth.error} />
              <button
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-700 to-blue-600 font-bold text-white shadow-lg shadow-violet-200"
                disabled={auth.isPending}
              >
                {auth.isPending ? "Please wait..." : mode === "signup" ? "Create account" : "Sign In"}
                {mode === "signup" ? <ArrowRight size={18} /> : null}
              </button>
              <SocialAuthButtons intent={mode === "signup" ? "signup" : "login"} disabled={auth.isPending} />
            </form>
          )}
          <p className="mt-6 text-center text-sm text-slate-600">
            {mode === "login"
              ? "Don't have a PLUXCODE workspace? "
              : "Already have a workspace? "}
            {mode === "login" ? (
              <Link to="/register" className="font-bold text-violet-700">
                Create account
              </Link>
            ) : (
              <button
                className="font-bold text-violet-700"
                onClick={() => {
                  auth.reset();
                  setEmailError("");
                  setSignupConfirmPassword("");
                  setShowSignupConfirmPassword(false);
                  setSignupConfirmPasswordTouched(false);
                  setMode("login");
                }}
              >
                Sign in
              </button>
            )}
          </p>
        </section>
      </div>
    </main>
  );
}
