import QueryError from '../../components/QueryError';
import Modal from '../../components/Modal';
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { getMemberById, getMembers, resetMemberPassword } from "../../services/membersService";
import type { Student } from "../../types/organization";
import { useAuth } from "../../context/auth";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { queryKeys } from "../../lib/queryKeys";
import ParentPermission from "../../components/ParentPermission";
import Pagination from "../../components/Pagination";
import TableSkeleton from "../../components/TableSkeleton";
import PasswordDialog from "../../components/PasswordDialog";
import { resolveMemberFields, pickIdField, pickRoleField, memberFieldValue, groupFields, FALLBACK_PROFILE_FIELDS } from "../../lib/profileFields";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{label}</p>
      <p className="text-sm font-medium text-slate-700 mt-0.5 truncate" title={value || undefined}>{value || '—'}</p>
    </div>
  );
}

const PAGE_SIZE = 20;

export default function Members() {
  const { role } = useAuth();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const debouncedQuery = useDebouncedValue(query, query ? 300 : 0);
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const [pickedStudent, setSelectedStudent] = useState<Student | null>(null);
  const queryClient = useQueryClient();
  // A notification opens one member directly: /members?member=<id>
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedId = searchParams.get("member");
  const { data: linkedStudent } = useQuery({
    queryKey: queryKeys.members.detail(linkedId ?? ""),
    queryFn: () => getMemberById(linkedId!),
    enabled: !!linkedId,
  });
  const selectedStudent = pickedStudent ?? (linkedId ? linkedStudent ?? null : null);
  const closeStudent = () => {
    setSelectedStudent(null);
    if (linkedId) setSearchParams({}, { replace: true });
  };
  const [resetTarget, setResetTarget] = useState<Student | null>(null);
  const [resetError, setResetError] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const listParams = {
    search: debouncedQuery || undefined, page, pageSize: PAGE_SIZE, parentPermission: onlyWaiting ? "NEEDED" as const : undefined,
  };
  const { data, isLoading: loading, isError, refetch } = useQuery({
    queryKey: queryKeys.members.list(listParams),
    queryFn: () => getMembers(listParams),
    placeholderData: keepPreviousData,
  });
  const students = data?.items ?? [];
  const total = data?.total ?? 0;
  const error = isError ? "Could not load members." : "";

  const referenceFields = students[0] ? resolveMemberFields(students[0]) : FALLBACK_PROFILE_FIELDS;
  const idField = pickIdField(referenceFields);
  const roleField = pickRoleField(referenceFields);

  const handleResetPassword = async (newPassword: string) => {
    if (!resetTarget || resetBusy) return;
    setResetBusy(true);
    setResetError("");
    try {
      await resetMemberPassword(resetTarget.id, newPassword);
      setResetTarget(null);
    } catch {
      setResetError("Could not reset password.");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="page-shell">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="section-intro border-0 p-0">
          <p className="page-overline">Organization</p>
          <h1>The people you protect.</h1>
          <p>The members of your organization.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, ID, department..."
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-card border border-border text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={onlyWaiting} onChange={(e) => { setOnlyWaiting(e.target.checked); setPage(1); }} />
        Only members who need a parent&apos;s permission
      </label>

      {error && <QueryError message={error} retry={refetch} />}

      <div className="surface-card overflow-hidden">
        {isError && !data ? null : loading ? (
          <TableSkeleton />
        ) : students.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">{onlyWaiting ? "Nobody is waiting for a parent's permission." : "No members found."}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left font-medium px-4 py-3">Name</th>
                  <th className="text-left font-medium px-4 py-3">{idField.label}</th>
                  <th className="text-left font-medium px-4 py-3 hidden sm:table-cell">Mobile</th>
                  {roleField && (
                    <th className="text-left font-medium px-4 py-3 hidden md:table-cell">{roleField.label}</th>
                  )}
                  <th className="text-left font-medium px-4 py-3 hidden lg:table-cell">Email</th>
                  {role === 'support' && (
                    <th className="text-right font-medium px-4 py-3">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const fields = resolveMemberFields(s);
                  const rowIdField = pickIdField(fields);
                  const rowRoleField = pickRoleField(fields);
                  return (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    onKeyDown={event => { if (event.key === "Enter") setSelectedStudent(s); }}
                    onClick={() => setSelectedStudent(s)}
                    className="border-b border-border last:border-0 hover:bg-muted/30 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium">
                      {s.name}
                      {s.parentPermission === "NEEDED" && (
                        <span className="ml-2 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Needs parent&apos;s permission</span>
                      )}
                    </td>
                    <td className="px-4 py-3">{memberFieldValue(s, rowIdField) || "—"}</td>
                    <td className="px-4 py-3 hidden sm:table-cell">{s.mobile ?? "—"}</td>
                    {roleField && (
                      <td className="px-4 py-3 hidden md:table-cell">{rowRoleField ? memberFieldValue(s, rowRoleField) || "—" : "—"}</td>
                    )}
                    <td className="px-4 py-3 hidden lg:table-cell text-muted-foreground">{s.user?.email ?? "—"}</td>
                    {role === 'support' && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setResetError("");
                            setResetTarget(s);
                          }}
                          className="text-xs font-medium px-2.5 py-1 rounded-lg border border-border hover:bg-muted"
                        >
                          Reset Password
                        </button>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedStudent && (
        <Modal label={selectedStudent.name} onClose={closeStudent} size="sm">
          <div className="relative overflow-hidden">
            <button
              onClick={closeStudent}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 transition"
            >
              <X size={16} />
            </button>
            <div className="p-6 border-b border-slate-100 flex items-center gap-4">
              <div className="h-16 w-16 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xl font-bold border-2 border-primary/20 shrink-0">
                {selectedStudent.name?.split(' ').map(n => n[0]).join('').substring(0, 2) || 'ST'}
              </div>
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-slate-800 truncate">{selectedStudent.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${selectedStudent.user?.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {selectedStudent.user?.isActive ? 'Active Account' : 'Suspended Account'}
                  </span>
                  <span className="text-xs text-slate-500 font-medium truncate">
                    {memberFieldValue(selectedStudent, pickIdField(resolveMemberFields(selectedStudent))) || 'No ID'}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-50 space-y-6 max-h-[60vh] overflow-y-auto">
              <ParentPermission
                key={selectedStudent.id}
                member={selectedStudent}
                onChange={(updated) => {
                  setSelectedStudent(updated);
                  void queryClient.invalidateQueries({ queryKey: queryKeys.members.all });
                }}
              />
              {(() => {
                const groups = groupFields(resolveMemberFields(selectedStudent));
                const mainGroups = groups.filter((g) => g.group === 'identity' || g.group === 'role' || g.group === 'location');
                const sensitiveGroups = groups.filter((g) => g.group === 'emergency' || g.group === 'medical');
                return (
                  <>
                    <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">Contact</p>
                      <div className="grid grid-cols-2 gap-y-4 gap-x-4">
                        <Field label="Email" value={selectedStudent.user?.email || ''} />
                        {mainGroups.flatMap((g) => g.fields).filter((f) => f.key !== 'dateOfBirth').map((f) => (
                          <Field key={f.key} label={f.label} value={memberFieldValue(selectedStudent, f)} />
                        ))}
                      </div>
                    </div>
                    {sensitiveGroups.length > 0 && (
                      <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-4">
                        <p className="text-[11px] font-bold text-rose-400 uppercase tracking-wider mb-3">
                          Emergency &amp; medical — for crisis use only
                        </p>
                        <div className="grid grid-cols-2 gap-y-4 gap-x-4">
                          {sensitiveGroups.flatMap((g) => g.fields).map((f) => (
                            <Field key={f.key} label={f.label} value={memberFieldValue(selectedStudent, f)} />
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="p-4 border-t border-slate-100 flex justify-end bg-white">
              <button
                onClick={closeStudent}
                className="px-5 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 transition shadow-sm"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />

      <PasswordDialog
        open={!!resetTarget}
        title="Reset member password"
        description={resetTarget ? `Set a temporary password for ${resetTarget.user?.email || resetTarget.name}.` : undefined}
        submitting={resetBusy}
        error={resetError}
        onClose={() => setResetTarget(null)}
        onSubmit={handleResetPassword}
      />
    </div>
  );
}
