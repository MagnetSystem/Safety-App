import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Member, PermissionMethod } from '../types/organization';
import { correctBirthDate, giveParentPermission, withdrawParentPermission } from '../services/membersService';

const METHODS: { value: PermissionMethod; label: string }[] = [
  { value: 'SIGNED_FORM', label: 'Signed form' },
  { value: 'IN_PERSON', label: 'In person' },
  { value: 'PHONE', label: 'Phone call' },
  { value: 'EMAIL_OR_MESSAGE', label: 'Email or message' },
];

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';

const inputClass = 'mt-1 w-full px-3 py-2 rounded-xl border border-border bg-white text-sm';
const plainButton = 'px-3 py-2 text-sm rounded-lg border border-border bg-white hover:bg-muted disabled:opacity-50';
const mainButton = 'px-3 py-2 text-sm rounded-lg bg-action text-white hover:bg-action-hover disabled:opacity-50 inline-flex items-center gap-2';

function serverMessage(error: unknown) {
  const message = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  return (Array.isArray(message) ? message[0] : message) ?? 'Could not save this. Please try again.';
}

/** A member's date of birth and, when they are under 18, the record of a parent's permission. */
export default function ParentPermission({ member, onChange }: { member: Member; onChange: (member: Member) => void }) {
  const [form, setForm] = useState<'none' | 'confirm' | 'birthday' | 'remove'>('none');
  const [parentName, setParentName] = useState(member.guardianName ?? '');
  const [parentPhone, setParentPhone] = useState(member.guardianPhone ?? '');
  const [method, setMethod] = useState<PermissionMethod>('SIGNED_FORM');
  const [confirmed, setConfirmed] = useState(false);
  const [birthDate, setBirthDate] = useState(member.dateOfBirth?.slice(0, 10) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (job: () => Promise<Member>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onChange(await job());
      setForm('none');
      setConfirmed(false);
    } catch (failure) {
      setError(serverMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const cancel = (
    <button type="button" disabled={busy} className={plainButton} onClick={() => { setForm('none'); setError(''); }}>Cancel</button>
  );
  const spinner = busy && <Loader2 size={14} className="animate-spin" />;
  const needed = member.parentPermission === 'NEEDED';
  const given = member.parentPermission === 'GIVEN';

  return (
    <div className={`rounded-xl border p-4 space-y-3 text-sm ${needed ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-slate-700">
          <span className="font-semibold">Date of birth:</span> {day(member.dateOfBirth) || 'not given yet'}
        </p>
        {member.dateOfBirth && form === 'none' && (
          <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setForm('birthday')}>Correct it</button>
        )}
      </div>

      {needed && form === 'none' && (
        <>
          <p className="text-slate-700">
            <b>Parent&apos;s permission needed.</b> {member.name} is under 18. SOS works now. Reports and medical details
            open once you confirm that a parent or guardian agreed.
          </p>
          <button type="button" className={mainButton} onClick={() => setForm('confirm')}>Confirm permission</button>
        </>
      )}

      {given && form === 'none' && (
        <>
          <p className="text-slate-700">
            <b>Parent&apos;s permission confirmed.</b> {member.guardianName}
            {member.guardianPhone ? ` (${member.guardianPhone})` : ''} agreed.{' '}
            {METHODS.find((m) => m.value === member.parentPermissionMethod)?.label}, confirmed by {member.parentPermissionByName} on{' '}
            {day(member.parentPermissionAt)}.
          </p>
          <button type="button" className={plainButton} onClick={() => setForm('remove')}>Parent changed their mind</button>
        </>
      )}

      {form === 'confirm' && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => giveParentPermission(member.id, {
              parentName: parentName.trim(), parentPhone: parentPhone.trim() || undefined, method, confirmed: true,
            }));
          }}
        >
          <label className="block">Parent or guardian&apos;s name
            <input required minLength={2} autoFocus value={parentName} onChange={(e) => setParentName(e.target.value)} className={inputClass} />
          </label>
          <label className="block">Their phone (optional)
            <input type="tel" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} className={inputClass} />
          </label>
          <label className="block">How did they agree?
            <select value={method} onChange={(e) => setMethod(e.target.value as PermissionMethod)} className={inputClass}>
              {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
            <span>
              This parent or guardian has seen the <a href="/privacy" target="_blank" rel="noreferrer" className="text-primary underline">Sayaa privacy policy</a>{' '}
              and agrees that {member.name} may use Sayaa.
            </span>
          </label>
          <div className="flex justify-end gap-2">
            {cancel}
            <button type="submit" disabled={busy || !confirmed || parentName.trim().length < 2} className={mainButton}>{spinner}Save</button>
          </div>
        </form>
      )}

      {form === 'birthday' && (
        <form
          className="space-y-3"
          onSubmit={(event) => { event.preventDefault(); void run(() => correctBirthDate(member.id, birthDate)); }}
        >
          <label className="block">Correct date of birth
            <input type="date" required value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className={inputClass} />
          </label>
          <p className="text-slate-500">Check it against a school or official record first. This change is logged.</p>
          <div className="flex justify-end gap-2">
            {cancel}
            <button type="submit" disabled={busy || !birthDate} className={mainButton}>{spinner}Save</button>
          </div>
        </form>
      )}

      {form === 'remove' && (
        <div className="space-y-3">
          <p>Remove the permission? {member.name} can still send an SOS, but not reports. Their medical details will be deleted.</p>
          <div className="flex justify-end gap-2">
            {cancel}
            <button type="button" disabled={busy} className={mainButton} onClick={() => void run(() => withdrawParentPermission(member.id))}>{spinner}Remove</button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
