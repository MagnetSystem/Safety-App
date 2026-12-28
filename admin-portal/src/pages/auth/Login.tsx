import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Shield, Crown, Loader2 } from "lucide-react";
import { isAxiosError } from "axios";
import { useAuth } from "../../context/auth";
import GoogleSignIn from "../../components/GoogleSignIn";
import { loginWithGoogle } from "../../services/authService";
import { resolveOrgAppRole, type Role } from "../../types/user";

export default function Login() {
  const navigate = useNavigate();
  const { login, applySession } = useAuth();
  const [role, setRole] = useState<"org" | "support">("org");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", password: "" });
  const [remember, setRemember] = useState(true);
  // Set while an existing account still has to confirm its password to connect Google.
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googlePassword, setGooglePassword] = useState("");
  const showDemo = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_LOGIN === "true";

  const enter = (actualRole: Role) => {
    if (actualRole === "support") {
      navigate("/super-admin");
    } else if (actualRole === "owner" || actualRole === "admin" || actualRole === "staff") {
      navigate(localStorage.getItem("safety_onboarding") === "true" ? "/onboarding" : "/");
    } else {
      setError("This account is not authorized to access the admin portal.");
    }
  };

  const handleGoogle = async (idToken: string, password?: string) => {
    setError("");
    setLoading(true);
    try {
      const session = await loginWithGoogle(idToken, password);
      const actualRole = resolveOrgAppRole(session.user.role);
      if (actualRole) await applySession(session, {}, remember);
      enter(actualRole);
    } catch (failure) {
      const data = isAxiosError(failure) ? failure.response?.data : undefined;
      if (data?.code === "GOOGLE_PASSWORD_NEEDED") {
        setGooglePassword("");
        setGoogleToken(idToken);
      } else if (data?.code === "GOOGLE_NO_ACCOUNT") {
        setError(`${data.message} Ask your organization's owner to add you, or register your organization.`);
      } else if (password && isAxiosError(failure) && failure.response?.status === 401) {
        setError("That password is not right. Please try again.");
      } else {
        setError(typeof data?.message === "string" ? data.message : "Could not sign in with Google. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      enter(await login(form.email, form.password, remember));
    } catch {
      setError("Invalid email or password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (googleToken) {
    return (
      <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 shadow-[0_1px_3px_rgb(15_23_42_/_0.04)]">
        <h1 className="text-xl font-semibold text-foreground text-center">Connect Google</h1>
        <p className="text-sm text-muted-foreground mt-1 mb-6 text-center">
          You already have a Sayaa account with this email. Enter its password once. After that, Google signs you in.
        </p>
        {error && (
          <div role="alert" className="mb-5 px-3.5 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
            {error}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGoogle(googleToken, googlePassword);
          }}
          className="space-y-5"
        >
          <div>
            <label htmlFor="google-password" className="block text-sm font-medium text-foreground mb-1.5">
              Sayaa password
            </label>
            <input
              id="google-password"
              type="password"
              required
              autoFocus
              autoComplete="current-password"
              value={googlePassword}
              onChange={(e) => setGooglePassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-background border border-border text-sm
                         focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg font-medium text-sm bg-primary text-primary-foreground hover:opacity-90
                       disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            Connect and sign in
          </button>
        </form>
        <div className="flex justify-between mt-5 text-xs text-primary">
          <button type="button" className="hover:underline" onClick={() => { setGoogleToken(null); setError(""); }}>
            Back
          </button>
          <Link to="/forgot-password" className="hover:underline">Forgot password?</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 shadow-[0_1px_3px_rgb(15_23_42_/_0.04)]">
      {/* Role Toggle */}
      <div className="flex p-1 bg-muted rounded-lg mb-8">
        <button
          type="button"
          onClick={() => { setRole("org"); setError(""); }}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium rounded-md transition-all duration-300 ${
            role === "org"
              ? "bg-white shadow-sm text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Shield size={16} />
          Organization
        </button>
        <button
          type="button"
          onClick={() => { setRole("support"); setError(""); }}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-medium rounded-md transition-all duration-300 ${
            role === "support"
              ? "bg-white shadow-sm text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Crown size={16} />
          Support
        </button>
      </div>

      {/* Header */}
      <div className="text-center mb-8">
        <div
          className={`inline-flex items-center justify-center h-12 w-12 rounded-xl mb-4 transition-colors duration-300 ${
            role === "org"
              ? "bg-primary/15 text-primary"
              : "bg-amber-500/15 text-amber-600"
          }`}
        >
          {role === "org" ? <Shield size={24} /> : <Crown size={24} />}
        </div>
        <h1 className="text-xl font-semibold text-foreground">
          {role === "org" ? "Organization login" : "Support login"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {role === "org"
            ? "Sign in as Owner, Admin, or Staff"
            : "Sign in to manage the platform"}
        </p>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-5 px-3.5 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm animate-shake">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Email */}
        <div>
          <label className="block text-sm font-medium text-foreground mb-1.5">
            Email address
          </label>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder={role === "org" ? "you@organization.com" : "support@platform.com"}
            className="w-full px-3.5 py-2.5 rounded-lg bg-background border border-border text-sm
                       focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50
                       placeholder:text-muted-foreground transition-all duration-200"
          />
        </div>

        {/* Password */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-sm font-medium text-foreground">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Enter your password"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-background border border-border text-sm
                         focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50
                         placeholder:text-muted-foreground transition-all duration-200"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {/* Remember me */}
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="remember"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="h-4 w-4 rounded border-border text-primary focus:ring-primary/30 accent-primary"
          />
          <label htmlFor="remember" className="text-sm text-muted-foreground">
            Remember me on this device
          </label>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={loading}
          className={`w-full py-2.5 rounded-lg font-medium text-sm
                     transition-all duration-300 disabled:opacity-60 disabled:cursor-not-allowed
                     flex items-center justify-center gap-2 ${
                       role === "org"
                         ? "bg-primary text-primary-foreground hover:opacity-90"
                         : "bg-amber-600 text-white hover:bg-amber-700"
                     }`}
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </button>
      </form>

      {role === "org" && <GoogleSignIn onToken={(idToken) => void handleGoogle(idToken)} />}

      {showDemo && (
        <div className="mt-5 p-3 rounded-lg bg-muted/50 border border-border">
          <p className="text-xs text-muted-foreground text-center">
            Demo login:{" "}
            {role === "org" ? "admin@gec-demo.edu" : "superadmin@campussafety.dev"} / ChangeMe123!
          </p>
        </div>
      )}

      {role === "org" && (
        <p className="text-center text-xs text-muted-foreground mt-3">
          New organization?{" "}
          <Link to="/register" className="text-primary hover:underline font-medium">
            Register your organization
          </Link>
        </p>
      )}
      <p className="text-center text-xs text-muted-foreground mt-2">
        Sayaa — for authorized staff only
      </p>
    </div>
  );
}
