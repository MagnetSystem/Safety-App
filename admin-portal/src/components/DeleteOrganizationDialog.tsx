import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Loader2 } from 'lucide-react';
import Modal from './Modal';
import { deleteOrganization } from '../services/organizationsService';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Asks for the organization's name before deleting it, because nothing can bring it back. */
export default function DeleteOrganizationDialog({ organization, onClose, onDeleted }: {
  organization: { id: string; name: string; members: number; staff: number; reports: number };
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matches = typed.trim() === organization.name.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches || busy) return;
    setBusy(true);
    setError('');
    try {
      const { filesLeft } = await deleteOrganization(organization.id, typed.trim());
      onDeleted(
        `${organization.name} was deleted.` +
          (filesLeft ? ` ${count(filesLeft, 'attached file', 'attached files')} could not be removed from storage. Ask your developer to delete them.` : ''),
      );
    } catch (err) {
      const message = isAxiosError(err) ? (err.response?.data as { message?: unknown } | undefined)?.message : undefined;
      setError(typeof message === 'string' ? message : 'Could not confirm the delete. Close this and check the list before you try again.');
      setBusy(false);
    }
  };

  return (
    <Modal label="Delete organization" onClose={onClose} busy={busy} size="sm">
      <form onSubmit={submit}>
        <div className="p-5 space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Delete {organization.name}?</h2>
            <p className="text-sm text-slate-500 mt-1">This cannot be undone. It deletes:</p>
          </div>
          <ul className="list-disc pl-5 text-sm space-y-1">
            <li>{count(organization.members, 'member account', 'member accounts')}, with their details</li>
            <li>{count(organization.staff, 'staff account', 'staff accounts')}, including the owner</li>
            <li>{count(organization.reports, 'report or SOS alert', 'reports and SOS alerts')}, with messages and files</li>
          </ul>
          <p className="text-sm">These people can no longer sign in or send an SOS. Tell them first.</p>
          <div>
            <label htmlFor="delete-organization-name" className="block text-sm font-medium mb-1">
              Type <b>{organization.name}</b> to confirm
            </label>
            <input
              id="delete-organization-name"
              autoFocus
              autoComplete="off"
              value={typed}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <div className="p-4 bg-slate-50 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-border hover:bg-muted">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!matches || busy}
            className="px-4 py-2 text-sm rounded-lg text-white inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            Delete organization
          </button>
        </div>
      </form>
    </Modal>
  );
}
