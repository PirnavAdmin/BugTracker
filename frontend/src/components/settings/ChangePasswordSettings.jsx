import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
} from "lucide-react";
import ToastNotice from "@/components/shared/ToastNotice";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { changePasswordRequest } from "@/lib/api";
import {
  getPasswordStrength,
  getPasswordValidationError,
} from "@/lib/passwordValidation";
import { cn } from "@/lib/utils";
import "./ChangePasswordSettings.css";

const initialFormState = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
};

const initialTouchedState = {
  currentPassword: false,
  newPassword: false,
  confirmPassword: false,
};

const initialPasswordVisibility = {
  currentPassword: false,
  newPassword: false,
  confirmPassword: false,
};

const getSafeMessage = (value, fallback) =>
  typeof value === "string" && value.trim() ? value : fallback;

const PasswordField = ({
  autoComplete,
  disabled,
  error,
  message,
  messageClassName,
  label,
  name,
  onBlur,
  onChange,
  onToggleVisibility,
  placeholder,
  passwordVisible,
  value,
}) => (
  <div className="space-y-2">
    <label htmlFor={name} className="cc-password-field-label">
      <LockKeyhole aria-hidden="true" />
      {label}
    </label>
    <div className="relative">
      <Input
        autoComplete={autoComplete}
        aria-describedby={message ? `${name}-message` : undefined}
        aria-invalid={Boolean(error)}
        className={cn(
          "cc-password-input h-11 rounded-xl border-slate-200 bg-white/90 px-4 pr-12 text-sm shadow-sm transition-all duration-200 focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/10",
          error &&
            "border-rose-300 bg-rose-50/70 focus-visible:border-rose-400 focus-visible:ring-rose-500/25"
        )}
        disabled={disabled}
        id={name}
        name={name}
        placeholder={placeholder}
        type={passwordVisible ? "text" : "password"}
        value={value}
        onBlur={onBlur}
        onChange={onChange}
      />
      <button
        aria-label={`${passwordVisible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        className="cc-password-visibility absolute right-2.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/40 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={disabled}
        type="button"
        onClick={onToggleVisibility}
      >
        {passwordVisible ? (
          <Eye className="h-5 w-5" aria-hidden="true" />
        ) : (
          <EyeOff className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
    </div>
    {message ? (
      <p
        id={`${name}-message`}
        className={cn("text-sm", messageClassName || "text-slate-500")}
      >
        {message}
      </p>
    ) : null}
  </div>
);

const PasswordSecurityIllustration = () => (
  <svg
    aria-hidden="true"
    className="cc-password-illustration"
    fill="none"
    viewBox="0 0 360 310"
  >
    <defs>
      <linearGradient id="cc-shield-gradient" x1="86" x2="263" y1="53" y2="242">
        <stop stopColor="#38BDF8" />
        <stop offset=".48" stopColor="#4F7BFF" />
        <stop offset="1" stopColor="#8B3DFA" />
      </linearGradient>
      <linearGradient id="cc-lock-gradient" x1="153" x2="205" y1="118" y2="205">
        <stop stopColor="#fff" />
        <stop offset="1" stopColor="#DCEBFF" />
      </linearGradient>
      <linearGradient id="cc-platform-gradient" x1="95" x2="266" y1="246" y2="286">
        <stop stopColor="#60A5FA" />
        <stop offset="1" stopColor="#A78BFA" />
      </linearGradient>
      <filter id="cc-shield-shadow" width="1.5" height="1.5" x="-.25" y="-.2">
        <feGaussianBlur in="SourceAlpha" stdDeviation="9" />
        <feOffset dy="9" />
        <feComponentTransfer>
          <feFuncA slope=".22" type="linear" />
        </feComponentTransfer>
        <feMerge>
          <feMergeNode />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <ellipse cx="181" cy="266" fill="#6C77F4" opacity=".12" rx="119" ry="25" />
    <ellipse
      cx="181"
      cy="258"
      fill="url(#cc-platform-gradient)"
      opacity=".52"
      rx="102"
      ry="21"
    />
    <ellipse cx="181" cy="252" fill="#fff" opacity=".88" rx="81" ry="13" />
    <path
      d="M92 159c-25-38 2-82 47-90m118 27c41 16 53 53 28 87"
      stroke="#83A6FF"
      strokeLinecap="round"
      strokeWidth="4"
      opacity=".62"
    />
    <path
      d="M110 149c-20-30 3-65 36-72m96 18c31 13 40 41 22 65"
      stroke="#C1B5FF"
      strokeLinecap="round"
      strokeWidth="2"
      opacity=".85"
    />
    <path
      d="m180 47 81 31v59c0 52-32 89-81 111-49-22-81-59-81-111V78l81-31Z"
      fill="url(#cc-shield-gradient)"
      filter="url(#cc-shield-shadow)"
    />
    <path
      d="m180 61 67 25v51c0 43-25 75-67 95-42-20-67-52-67-95V86l67-25Z"
      stroke="#fff"
      strokeOpacity=".42"
      strokeWidth="3"
    />
    <path
      d="M157 135v-13a23 23 0 0 1 46 0v13"
      stroke="url(#cc-lock-gradient)"
      strokeLinecap="round"
      strokeWidth="12"
    />
    <rect
      x="145"
      y="132"
      width="70"
      height="69"
      rx="16"
      fill="url(#cc-lock-gradient)"
    />
    <circle cx="180" cy="160" r="8" fill="#6652F2" />
    <path d="M177 165h6l3 16h-12l3-16Z" fill="#6652F2" />
    <circle cx="264" cy="166" r="28" fill="#fff" opacity=".96" />
    <circle cx="264" cy="166" r="22" fill="#2D8DF5" />
    <path
      d="m254 166 7 7 14-15"
      stroke="#fff"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="5"
    />
    <circle cx="88" cy="114" r="7" fill="#A5B4FC" />
    <path
      d="M286 76v18m-9-9h18"
      stroke="#78A8FF"
      strokeLinecap="round"
      strokeWidth="4"
    />
    <path
      d="M62 192v12m-6-6h12"
      stroke="#8A8BFF"
      strokeLinecap="round"
      strokeWidth="3"
    />
  </svg>
);

const ChangePasswordSettings = () => {
  const [formData, setFormData] = useState(initialFormState);
  const [touched, setTouched] = useState(initialTouchedState);
  const [passwordVisibility, setPasswordVisibility] = useState(
    initialPasswordVisibility
  );
  const [toast, setToast] = useState(null);

  const changePasswordMutation = useMutation({
    mutationFn: changePasswordRequest,
    onSuccess: (data) => {
      setToast({
        id: Date.now(),
        type: "success",
        message: getSafeMessage(
          data?.message,
          "Password updated successfully"
        ),
      });
      setFormData(initialFormState);
      setTouched(initialTouchedState);
      setPasswordVisibility(initialPasswordVisibility);
    },
    onError: (error) => {
      setToast({
        id: Date.now(),
        type: "error",
        message: getSafeMessage(
          error?.response?.data?.message,
          "Unable to update your password right now."
        ),
      });
    },
  });

  const isPasswordUpdatePending = changePasswordMutation.isPending;

  const strengthMeta = useMemo(
    () => getPasswordStrength(formData.newPassword),
    [formData.newPassword]
  );

  const passwordValidationError = useMemo(
    () => getPasswordValidationError(formData.newPassword),
    [formData.newPassword]
  );

  const validationErrors = useMemo(() => {
    const errors = {};

    if (touched.currentPassword && !formData.currentPassword) {
      errors.currentPassword = "Current password is required";
    }

    if (touched.newPassword) {
      if (!formData.newPassword) {
        errors.newPassword = "New password is required";
      } else if (passwordValidationError) {
        errors.newPassword = passwordValidationError;
      } else if (
        formData.currentPassword &&
        formData.newPassword === formData.currentPassword
      ) {
        errors.newPassword =
          "New password must be different from current password";
      }
    }

    if (touched.confirmPassword) {
      if (!formData.confirmPassword) {
        errors.confirmPassword = "Confirm your new password";
      } else if (formData.confirmPassword !== formData.newPassword) {
        errors.confirmPassword = "Confirm password must match";
      }
    }

    return errors;
  }, [formData, passwordValidationError, touched]);

  const isFormValid =
    Boolean(formData.currentPassword) &&
    Boolean(formData.newPassword) &&
    Boolean(formData.confirmPassword) &&
    !passwordValidationError &&
    formData.currentPassword !== formData.newPassword &&
    formData.newPassword === formData.confirmPassword;

  const isUpdateDisabled = !isFormValid || isPasswordUpdatePending;

  const currentPasswordMessage = validationErrors.currentPassword || "";
  const newPasswordMessage = validationErrors.newPassword || "";
  const confirmPasswordMessage = validationErrors.confirmPassword
    ? validationErrors.confirmPassword
    : touched.confirmPassword && formData.confirmPassword
      ? "Passwords match."
      : "";

  useEffect(() => {
    if (!toast?.id) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setToast(null);
    }, 3600);

    return () => window.clearTimeout(timer);
  }, [toast?.id]);

  const handleFieldChange = (event) => {
    const { name, value } = event.target;

    changePasswordMutation.reset();

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleFieldBlur = (event) => {
    const { name } = event.target;

    setTouched((current) => ({
      ...current,
      [name]: true,
    }));
  };

  const togglePasswordVisibility = (fieldName) => {
    setPasswordVisibility((current) => ({
      ...current,
      [fieldName]: !current[fieldName],
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setTouched({
      currentPassword: true,
      newPassword: true,
      confirmPassword: true,
    });

    if (!isFormValid) {
      return;
    }

    try {
      await changePasswordMutation.mutateAsync({
        currentPassword: formData.currentPassword,
        newPassword: formData.newPassword,
      });
    } catch (error) {
      return error;
    }

    return undefined;
  };

  return (
    <>
      <ToastNotice toast={toast} onDismiss={() => setToast(null)} />

      <section className="cc-password-page">
        <div className="cc-password-dot-grid cc-password-dot-grid--top" aria-hidden="true" />
        <div className="cc-password-dot-grid cc-password-dot-grid--bottom" aria-hidden="true" />
        <svg
          aria-hidden="true"
          className="cc-password-heartbeat"
          fill="none"
          viewBox="0 0 360 100"
        >
          <path
            d="M2 54h94l20-1 16-32 28 62 25-43 18 14h155"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="4"
          />
        </svg>

        <div className="cc-password-layout">
          <section className="cc-password-hero" aria-label="Account security">
            <PasswordSecurityIllustration />
            <h2>
              Your Security
              <br />
              Our <span>Priority</span>
            </h2>
            <p>
              A stronger password keeps your PLUXCODE account safe and secure.
            </p>
            <span className="cc-password-hero-accent" aria-hidden="true" />
          </section>

          <Card className="cc-password-card">
            <CardHeader className="cc-password-card-header">
              <div className="cc-password-lock-badge" aria-hidden="true">
                <LockKeyhole />
              </div>
              <CardTitle className="cc-password-title">
                Change Password
              </CardTitle>
              <CardDescription className="cc-password-description">
                Keep your account secure. Update your password regularly.
              </CardDescription>
              <span className="cc-password-title-accent" aria-hidden="true" />
            </CardHeader>

            <CardContent className="cc-password-card-content">
              <form className="space-y-4 sm:space-y-[18px]" onSubmit={handleSubmit}>
                <PasswordField
                  autoComplete="current-password"
                  disabled={isPasswordUpdatePending}
                  error={validationErrors.currentPassword}
                  label="Current Password"
                  message={currentPasswordMessage}
                  messageClassName={
                    validationErrors.currentPassword ? "text-rose-600" : undefined
                  }
                  name="currentPassword"
                  placeholder="Enter your current password"
                  passwordVisible={passwordVisibility.currentPassword}
                  value={formData.currentPassword}
                  onToggleVisibility={() =>
                    togglePasswordVisibility("currentPassword")
                  }
                  onBlur={handleFieldBlur}
                  onChange={handleFieldChange}
                />

                <div className="space-y-2.5">
                  <PasswordField
                    autoComplete="new-password"
                    disabled={isPasswordUpdatePending}
                    error={validationErrors.newPassword}
                    label="New Password"
                    message={newPasswordMessage}
                    messageClassName={
                      validationErrors.newPassword ? "text-rose-600" : undefined
                    }
                    name="newPassword"
                    placeholder="Create a strong password"
                    passwordVisible={passwordVisibility.newPassword}
                    value={formData.newPassword}
                    onToggleVisibility={() => togglePasswordVisibility("newPassword")}
                    onBlur={handleFieldBlur}
                    onChange={handleFieldChange}
                  />

                  <div className="cc-password-strength">
                    <p className="cc-password-guidance">
                      Use at least 8 characters with uppercase and lowercase
                      letters, a number, and a special character.
                    </p>
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-300 ease-out",
                            strengthMeta.tone === "emerald" && "bg-emerald-500",
                            strengthMeta.tone === "amber" && "bg-amber-400",
                            strengthMeta.tone === "rose" && "bg-rose-500",
                            strengthMeta.tone === "slate" && "bg-slate-300"
                          )}
                          style={{ width: `${strengthMeta.width}%` }}
                        />
                      </div>
                      <span
                        className={cn(
                          "min-w-[58px] text-right text-xs font-bold transition-colors duration-200",
                          strengthMeta.tone === "emerald" && "text-emerald-600",
                          strengthMeta.tone === "amber" && "text-amber-600",
                          strengthMeta.tone === "rose" && "text-rose-600",
                          strengthMeta.tone === "slate" && "text-slate-500"
                        )}
                      >
                        Password strength: {strengthMeta.label}
                      </span>
                    </div>
                  </div>
                </div>

                <PasswordField
                  autoComplete="new-password"
                  disabled={isPasswordUpdatePending}
                  error={validationErrors.confirmPassword}
                  label="Confirm New Password"
                  message={confirmPasswordMessage}
                  messageClassName={
                    validationErrors.confirmPassword
                      ? "text-rose-600"
                      : "text-emerald-600"
                  }
                  name="confirmPassword"
                  placeholder="Re-enter your new password"
                  passwordVisible={passwordVisibility.confirmPassword}
                  value={formData.confirmPassword}
                  onToggleVisibility={() =>
                    togglePasswordVisibility("confirmPassword")
                  }
                  onBlur={handleFieldBlur}
                  onChange={handleFieldChange}
                />

              <Button
                className="cc-password-submit mt-1 h-12 w-full rounded-full text-white transition-all duration-200"
                disabled={isUpdateDisabled}
                type="submit"
              >
                {isPasswordUpdatePending ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Updating...
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4" />
                    Update Password
                  </>
                )}
              </Button>
            </form>
            </CardContent>
          </Card>

          <div className="cc-password-ambient" aria-hidden="true">
            <span className="cc-password-ambient-plus cc-password-ambient-plus--one">
              +
            </span>
            <span className="cc-password-ambient-plus cc-password-ambient-plus--two">
              +
            </span>
          </div>
        </div>
      </section>
    </>
  );
};

export default ChangePasswordSettings;
