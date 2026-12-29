import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "../../context/auth";
import { contactSupport } from "../../services/supportService";

export const SUPPORT_EMAIL = "support@magnetsys.com";

export default function SupportPanel() {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const send = useMutation({ mutationFn: () => contactSupport(message.trim()), onSuccess: () => setMessage("") });

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (!send.isPending) send.mutate(); }}
      className="surface-card max-w-xl space-y-3 p-5"
    >
      <h2 className="font-medium">Contact Sayaa support</h2>
      <p className="text-sm text-slate-500">We reply by email to {user?.email}.</p>
      <label className="block text-sm">
        Your message
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          minLength={5}
          maxLength={4000}
          rows={6}
          className="mt-1 w-full rounded-xl border px-3 py-2"
        />
      </label>
      {send.isSuccess && <p role="status" className="rounded-xl bg-success/10 px-3 py-2 text-sm text-success">Message sent. We'll reply by email.</p>}
      {send.isError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          Your message was not sent. Try again, or email <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      )}
      <button type="submit" disabled={send.isPending || message.trim().length < 5} className="min-h-11 rounded-xl bg-action px-4 text-sm text-white disabled:opacity-60">
        {send.isPending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
