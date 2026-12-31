import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
  UserRoundPlus,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import pirnavLogo from "@/assets/pirnav-logo.png";
import SocialAuthButtons from "@/components/auth/SocialAuthButtons";
import { useAuth } from "@/hooks/use-auth";
import { registerRequest } from "@/lib/api";
import { getEmailValidationError } from "@/lib/emailValidation";
import "./RegisterPage.css";

const initialForm = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
};

const getPasswordError = (password) => {
  if (!password) return "Password is required.";
  if (password.length < 8) return "Password must be at least 8 characters long.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return "";
};

const getFieldErrors = (form) => ({
  name: !form.name.trim()
    ? "Admin name is required."
    : form.name.trim().length < 2
      ? "Admin name must be at least 2 characters."
      : "",
  email: getEmailValidationError(form.email),
  password: getPasswordError(form.password),
  confirmPassword: !form.confirmPassword
    ? "Please confirm your password."
    : form.confirmPassword !== form.password
      ? "Passwords do not match."
      : "",
});

const RegisterPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { setAuthSession } = useAuth();
  const isFreePlanSignup =
    new URLSearchParams(location.search).get("plan")?.trim().toLowerCase() === "free";
  const [form, setForm] = useState(initialForm);
  const [touched, setTouched] = useState({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const errors = getFieldErrors(form);

  const registration = useMutation({
    mutationFn: () =>
      registerRequest({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: isFreePlanSignup ? "Admin" : "Developer",
        ...(isFreePlanSignup ? { planId: "free" } : {}),
      }),
    onSuccess: (data) => {
      if (isFreePlanSignup) {
        setAuthSession(data, { freshLogin: true });
        navigate("/admin/dashboard", { replace: true, state: null });
        return;
      }
      navigate("/login", {
        replace: true,
        state: { email: form.email.trim().toLowerCase(), mode: "login" },
      });
    },
  });

  const updateField = (field, value) => {
    registration.reset();
    setForm((current) => ({ ...current, [field]: value }));
  };

  const showError = (field) =>
    (submitAttempted || touched[field]) && Boolean(errors[field]);

  const submit = (event) => {
    event.preventDefault();
    setSubmitAttempted(true);
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
    });

    if (Object.values(errors).some(Boolean)) return;
    registration.mutate();
  };

  const inputClassName = "cc-register-input";

  return (
    <main
      className="cc-register-page auth-theme-lock"
      data-theme="light"
      data-theme-lock="light"
    >
      <div className="cc-register-glow cc-register-glow-left" aria-hidden="true" />
      <div className="cc-register-glow cc-register-glow-right" aria-hidden="true" />

      <header className="cc-register-header">
        <Link to="/" aria-label="PLUXCODE home" className="cc-register-brand">
          <img src={pirnavLogo} alt="PLUXCODE" />
        </Link>
        <div className="cc-register-trust">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Secure · Smart · Reliable</span>
        </div>
      </header>

      <div className="cc-register-layout">
        <section className="cc-register-intro" aria-labelledby="register-heading">
          <div className="cc-register-intro-copy">
            <p className="cc-register-eyebrow">
              <span className="cc-register-eyebrow-dot" />
              One workspace for your team
            </p>
            {isFreePlanSignup && (
              <p className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-sm font-semibold text-violet-800">
                Free plan selected · up to 5 users · 2 projects · 1 GB storage
              </p>
            )}
            <h1 id="register-heading">
              Join PLUXCODE
              <span>Build. Collaborate. Grow.</span>
            </h1>
            <p className="cc-register-intro-description">
              Create your account and be part of our innovative workspace.
            </p>
            <ul className="cc-register-benefits">
              {[
                "Manage tasks & projects",
                "Collaborate with your team",
                "Track progress in real-time",
              ].map((benefit) => (
                <li key={benefit}>
                  <span className="cc-register-benefit-check">
                    <Check size={13} strokeWidth={3} aria-hidden="true" />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
          </div>

          <div className="cc-register-illustration" aria-hidden="true">
            <div className="cc-register-illustration-spark cc-register-spark-one" />
            <div className="cc-register-illustration-spark cc-register-spark-two" />
            <div className="cc-register-clipboard">
              <div className="cc-register-clipboard-clip" />
              <div className="cc-register-clipboard-paper">
                <UserRound size={66} strokeWidth={1.6} />
                <span />
                <span />
              </div>
            </div>
            <div className="cc-register-illustration-plus">
              <UserRoundPlus size={32} strokeWidth={1.7} />
            </div>
          </div>
        </section>

        <section className="cc-register-card" aria-labelledby="register-card-title">
          <div className="cc-register-card-heading">
            <span className="cc-register-card-icon">
              <UserRoundPlus size={22} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <h2 id="register-card-title">Create your account</h2>
              <p>Get started with PLUXCODE</p>
            </div>
          </div>

          <form className="cc-register-form" onSubmit={submit} noValidate>
            <div className="cc-register-field">
              <label htmlFor="register-name">Admin Name</label>
              <div className="cc-register-input-wrap">
                <UserRound size={17} aria-hidden="true" />
                <input
                  autoComplete="name"
                  className={inputClassName}
                  id="register-name"
                  name="name"
                  type="text"
                  placeholder="Enter your name"
                  value={form.name}
                  disabled={registration.isPending}
                  onBlur={() => setTouched((current) => ({ ...current, name: true }))}
                  onChange={(event) => updateField("name", event.target.value)}
                  aria-invalid={showError("name")}
                  aria-describedby={showError("name") ? "register-name-error" : undefined}
                />
              </div>
              {showError("name") && (
                <p id="register-name-error" className="cc-register-field-error" role="alert">
                  {errors.name}
                </p>
              )}
            </div>

            <div className="cc-register-field">
              <label htmlFor="register-email">Email</label>
              <div className="cc-register-input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  autoComplete="email"
                  className={inputClassName}
                  id="register-email"
                  name="email"
                  type="email"
                  placeholder="you@company.com"
                  value={form.email}
                  disabled={registration.isPending}
                  onBlur={() => setTouched((current) => ({ ...current, email: true }))}
                  onChange={(event) => updateField("email", event.target.value)}
                  aria-invalid={showError("email")}
                  aria-describedby={showError("email") ? "register-email-error" : undefined}
                />
              </div>
              {showError("email") && (
                <p id="register-email-error" className="cc-register-field-error" role="alert">
                  {errors.email}
                </p>
              )}
            </div>

            <div className="cc-register-field">
              <label htmlFor="register-password">Password</label>
              <div className="cc-register-input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  autoComplete="new-password"
                  className={inputClassName}
                  id="register-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Create a password"
                  value={form.password}
                  disabled={registration.isPending}
                  onBlur={() => setTouched((current) => ({ ...current, password: true }))}
                  onChange={(event) => updateField("password", event.target.value)}
                  aria-invalid={showError("password")}
                  aria-describedby={
                    showError("password") ? "register-password-error" : undefined
                  }
                />
                <button
                  type="button"
                  className="cc-register-visibility"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  disabled={registration.isPending}
                  onClick={() => setShowPassword((current) => !current)}
                >
                  {showPassword ? <Eye size={17} /> : <EyeOff size={17} />}
                </button>
              </div>
              {showError("password") && (
                <p id="register-password-error" className="cc-register-field-error" role="alert">
                  {errors.password}
                </p>
              )}
            </div>

            <div className="cc-register-field">
              <label htmlFor="register-confirm-password">Confirm Password</label>
              <div className="cc-register-input-wrap">
                <KeyRound size={17} aria-hidden="true" />
                <input
                  autoComplete="new-password"
                  className={inputClassName}
                  id="register-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="Confirm your password"
                  value={form.confirmPassword}
                  disabled={registration.isPending}
                  onBlur={() =>
                    setTouched((current) => ({ ...current, confirmPassword: true }))
                  }
                  onChange={(event) => updateField("confirmPassword", event.target.value)}
                  aria-invalid={showError("confirmPassword")}
                  aria-describedby={
                    showError("confirmPassword")
                      ? "register-confirm-password-error"
                      : undefined
                  }
                />
                <button
                  type="button"
                  className="cc-register-visibility"
                  aria-label={
                    showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                  }
                  aria-pressed={showConfirmPassword}
                  disabled={registration.isPending}
                  onClick={() => setShowConfirmPassword((current) => !current)}
                >
                  {showConfirmPassword ? <Eye size={17} /> : <EyeOff size={17} />}
                </button>
              </div>
              {showError("confirmPassword") && (
                <p
                  id="register-confirm-password-error"
                  className="cc-register-field-error"
                  role="alert"
                >
                  {errors.confirmPassword}
                </p>
              )}
            </div>

            {registration.error && (
              <p className="cc-register-server-error" role="alert">
                {registration.error?.response?.data?.message ||
                  registration.error?.message ||
                  "Unable to create your account. Please try again."}
              </p>
            )}

            <button
              type="submit"
              className="cc-register-submit"
              disabled={registration.isPending}
            >
              {registration.isPending ? "Creating account..." : "Create Account"}
              {!registration.isPending && <ArrowRight size={18} aria-hidden="true" />}
            </button>
            <SocialAuthButtons intent="signup" disabled={registration.isPending} />
          </form>

          <p className="cc-register-signin">
            Already have a workspace?{" "}
            <Link className="cc-register-signin-link" to="/login">
              Sign in
            </Link>
          </p>
          <p className="cc-register-security-note">
            <ShieldCheck size={14} aria-hidden="true" />
            Your account and workspace stay secure
          </p>
        </section>
      </div>
    </main>
  );
};

export default RegisterPage;
