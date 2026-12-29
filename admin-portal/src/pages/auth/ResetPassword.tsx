import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, Eye, EyeOff, Lock } from "lucide-react";
import { resetPassword } from "../../services/authService";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  // Members use the phone app, so there is no web page for them to sign in to.
  const fromApp = params.get("from") === "app";
  const [done, setDone] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ password: "", confirm: "" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) {
      setError("Passwords do not match");
      return;
    }
    if (!token) {
      setError("This reset link is missing its token. Request a new one.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword(token, form.password);
      setDone(true);
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        "This reset link is invalid or has expired.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 text-center shadow-[0_1px_3px_rgb(15_23_42_/_0.04)]">
        <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-success/15 text-success mb-4">
          <Check size={22} />
        </div>
        <h1 className="text-xl font-semibold">Password updated</h1>
        <p className="text-sm text-muted-foreground mt-2">
          {fromApp ? "Open the Sayaa app on your phone and sign in with your new password." : "You can now sign in with your new password."}
        </p>
        {fromApp ? (
          <a href="studentapp://login" className="mt-6 block py-3 rounded-lg bg-primary text-primary-foreground font-medium text-sm">Open the Sayaa app</a>
        ) : (
          <Link to="/login" className="mt-6 block py-3 rounded-lg bg-primary text-primary-foreground font-medium text-sm">Sign in</Link>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-white p-6 sm:p-8 shadow-[0_1px_3px_rgb(15_23_42_/_0.04)]">
      <div className="mb-6">
        <div className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-primary/15 text-primary mb-3">
          <Lock size={20} />
        </div>
        <h1 className="text-xl font-semibold">Set new password</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Choose a strong password for your account
        </p>
      </div>

      {error && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="block text-sm font-medium mb-1.5">New password</label>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="At least 8 characters"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-background border border-border text-sm
                         focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1.5">Confirm password</label>
          <div className="relative">
            <input
              type={showConfirm ? "text" : "password"}
              required
              value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })}
              placeholder="Re-enter password"
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-background border border-border text-sm
                         focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(!showConfirm)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            >
              {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground font-medium text-sm
                     hover:opacity-90 transition disabled:opacity-60"
        >
          {loading ? "Updating..." : "Reset password"}
        </button>
      </form>

      <p className="text-center text-sm text-muted-foreground mt-6">
        <Link to="/forgot-password" className="text-primary hover:underline">
          Send me a new link
        </Link>
      </p>
    </div>
  );
}
