import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import SocialAuthButtons from "@/components/auth/SocialAuthButtons";
import { exchangeSocialLogin } from "@/lib/api";
import { getDashboardPathByRole } from "@/lib/roles";

const errorMessages = {
  account_exists: "An account with this email already exists. Sign in instead.",
  account_not_found: "No account exists for this email yet. Create one to continue.",
  cancelled: "Social sign-in was cancelled.",
  invalid_ticket: "This sign-in link has expired. Please try again.",
  not_configured: "This social sign-in provider is not configured yet.",
};

const OAuthCallbackPage = () => {
  const { setAuthSession } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const started = useRef(false);
  const [intent, setIntent] = useState("login");
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const query = new URLSearchParams(location.search);
    const requestedIntent = query.get("mode") === "signup" ? "signup" : "login";
    setIntent(requestedIntent);

    const errorCode = query.get("error");
    if (errorCode) {
      setError(
        errorMessages[errorCode] ||
          "Unable to complete social sign-in. Please try again."
      );
      return;
    }

    const ticket = new URLSearchParams(window.location.hash.slice(1)).get("ticket");
    window.history.replaceState(null, "", window.location.pathname);
    if (!ticket) {
      setError("The sign-in response is missing or has expired. Please try again.");
      return;
    }

    exchangeSocialLogin(ticket)
      .then((session) => {
        setAuthSession(session, { freshLogin: true });
        navigate(getDashboardPathByRole(session?.user?.role), {
          replace: true,
          state: null,
        });
      })
      .catch((exchangeError) => {
        setError(
          exchangeError?.response?.data?.message ||
            "Unable to complete social sign-in. Please try again."
        );
      });
  }, [location.search, navigate, setAuthSession]);

  return (
    <main className="auth-theme-lock flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#ede9fe_0%,#f5f7ff_42%,#e0f2fe_76%,#e0e7ff_100%)] px-5 py-8 text-slate-950">
      <section
        aria-live="polite"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-xl sm:p-9"
      >
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-violet-50 text-violet-700">
          {error ? (
            <ShieldCheck size={23} aria-hidden="true" />
          ) : (
            <LoaderCircle size={23} className="animate-spin" aria-hidden="true" />
          )}
        </div>
        <h1 className="text-xl font-extrabold text-slate-950">
          {error ? "Sign-in could not be completed" : "Securing your sign-in"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {error || "Please wait while we finish signing you in to CureCode."}
        </p>
        {error && (
          <div className="mt-5 space-y-4">
            {error.includes("already exists") || error.includes("Sign in instead") ? (
              <Link
                className="inline-flex items-center gap-2 font-bold text-violet-700 hover:text-blue-700"
                to="/login"
              >
                Go to sign in <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : error.includes("Create one") ? (
              <Link
                className="inline-flex items-center gap-2 font-bold text-violet-700 hover:text-blue-700"
                to="/register"
              >
                Create an account <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : (
              <SocialAuthButtons intent={intent} />
            )}
          </div>
        )}
      </section>
    </main>
  );
};

export default OAuthCallbackPage;
