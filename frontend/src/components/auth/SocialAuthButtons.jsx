import "./SocialAuthButtons.css";

const providers = [
  {
    id: "google",
    label: "Google",
    icon: (
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.1v5h6.6c3.9-3.6 6.1-8.8 6.1-14.8Z" />
        <path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.5H5.8v5.2C9.2 39.5 16 44 24 44Z" />
        <path fill="#4CAF50" d="M12.6 27.7a12 12 0 0 1 0-7.4v-5.2H5.8a20 20 0 0 0 0 17.8l6.8-5.2Z" />
        <path fill="#1976D2" d="M24 11.8c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4 16 4 9.2 8.5 5.8 15.1l6.8 5.2c1.6-4.9 6.1-8.5 11.4-8.5Z" />
      </svg>
    ),
  },
  {
    id: "github",
    label: "GitHub",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 .9a11.1 11.1 0 0 0-3.5 21.7c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.3-1.2-1.6-1.2-1.6-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.7 2.5 1.2 3.1.9.1-.7.4-1.2.7-1.5-2.7-.3-5.5-1.4-5.5-6.1 0-1.4.5-2.5 1.2-3.4-.1-.3-.5-1.6.1-3.3 0 0 1-.3 3.5 1.3a12 12 0 0 1 6.4 0C18 3.6 19 3.9 19 3.9c.7 1.7.3 3 .1 3.3.8.9 1.2 2 1.2 3.4 0 4.7-2.8 5.8-5.5 6.1.4.4.8 1 .8 2v3.3c0 .3.2.7.8.6A11.1 11.1 0 0 0 12 .9Z"
        />
      </svg>
    ),
  },
  {
    id: "microsoft",
    label: "Microsoft",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#F25022" d="M2 2h9v9H2z" />
        <path fill="#7FBA00" d="M13 2h9v9h-9z" />
        <path fill="#00A4EF" d="M2 13h9v9H2z" />
        <path fill="#FFB900" d="M13 13h9v9h-9z" />
      </svg>
    ),
  },
];

const SocialAuthButtons = ({ intent = "login", disabled = false }) => {
  const action = intent === "signup" ? "Sign up" : "Sign in";

  const startSocialAuth = (provider) => {
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || "/api";
    const authUrl = new URL(
      `${apiBaseUrl.replace(/\/+$/, "")}/auth/oauth/${provider}`,
      window.location.origin
    );
    authUrl.searchParams.set("mode", intent);
    window.location.assign(authUrl.toString());
  };

  return (
    <section className="cc-social-auth" aria-label={`${action} with a social account`}>
      <div className="cc-social-auth-divider">
        <span />
        <span>{action} with</span>
        <span />
      </div>
      <div className="cc-social-auth-providers">
        {providers.map((provider) => (
          <button
            key={provider.id}
            aria-label={`${action} with ${provider.label}`}
            className="cc-social-auth-button"
            disabled={disabled}
            title={`${action} with ${provider.label}`}
            type="button"
            onClick={() => startSocialAuth(provider.id)}
          >
            {provider.icon}
          </button>
        ))}
      </div>
    </section>
  );
};

export default SocialAuthButtons;
