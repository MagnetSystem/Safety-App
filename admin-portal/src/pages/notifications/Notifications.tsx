import QueryError from '../../components/QueryError';
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, AlertTriangle, FileText, Upload, Loader2, ChevronRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/auth";
import { reportPath } from "../../lib/paths";
import Pagination from "../../components/Pagination";
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type AppNotification,
} from "../../services/notificationsService";
import { queryKeys } from "../../lib/queryKeys";
import type { Paginated } from "../../types/report";

function iconFor(type: string) {
  if (type.includes("EMERGENCY")) return { icon: <AlertTriangle size={18} />, cls: "bg-destructive/15 text-destructive" };
  if (type.includes("EVIDENCE")) return { icon: <Upload size={18} />, cls: "bg-info/15 text-info" };
  return { icon: <FileText size={18} />, cls: "bg-primary/15 text-primary" };
}

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

const PAGE_SIZE = 20;

export default function Notifications() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const listKey = queryKeys.notifications.list(PAGE_SIZE, page);
  const { data, isLoading: loading, isError, refetch } = useQuery({
    queryKey: listKey,
    queryFn: () => getNotifications({ page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });
  const notifications = data?.items ?? [];
  const total = data?.total ?? 0;

  const patchList = (updater: (items: AppNotification[]) => AppNotification[]) => {
    queryClient.setQueryData<Paginated<AppNotification>>(listKey, (old) =>
      old ? { ...old, items: updater(old.items) } : old,
    );
  };

  const handleClick = async (n: AppNotification) => {
    const caseId = n.data?.complaintId ?? n.data?.incidentId;
    if (typeof caseId === "string") {
      navigate(reportPath(role, caseId));
    } else if (typeof n.data?.memberId === "string") {
      navigate(`/members?member=${n.data.memberId}`);
    }
    
    if (n.isRead) return;
    
    try {
      await markNotificationRead(n.id);
      patchList((prev) => prev.map((x) => x.id === n.id ? { ...x, isRead: true } : x));
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    } catch {
      setActionError("Unable to mark notifications as read. Please try again.");
    }
  };

  const handleMarkAll = async () => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await markAllNotificationsRead();
      patchList((prev) => prev.map((x) => ({ ...x, isRead: true })));
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    } catch {
      setActionError("Unable to mark notifications as read. Please try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className="page-shell max-w-[800px]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="section-intro border-0 p-0">
          <p className="page-overline">Inbox</p>
          <h1>What's new.</h1>
          <p>New reports, SOS alerts and replies.</p>
        </div>
        <button disabled={busy || loading || isError || !notifications.length} onClick={handleMarkAll} className="text-sm font-medium text-primary hover:underline">
          Mark all as read
        </button>
      </div>

      {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      {isError ? <QueryError message="Unable to load notifications." retry={refetch} /> : loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="animate-spin mr-2" size={18} /> Loading…
        </div>
      ) : notifications.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
          <Bell size={28} className="opacity-40" />
          No notifications yet.
        </div>
      ) : (
        <div className="surface-card overflow-hidden">
          {notifications.map((n) => {
            const { icon, cls } = iconFor(n.type);
            return (
              <div
                role="button"
                tabIndex={0}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void handleClick(n); } }}
                key={n.id}
                onClick={() => handleClick(n)}
                className={`notification-item flex cursor-pointer gap-3 group ${!n.isRead ? "notification-unread" : ""}`}
              >
                <div className={`mt-0.5 self-start p-2 rounded-lg shrink-0 ${cls}`}>{icon}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between gap-2">
                    <p className="font-medium text-sm text-foreground">{n.title}</p>
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-primary shrink-0 mt-1.5" />}
                  </div>
                  <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">{n.body}</p>
                  <p className="text-[11px] font-medium text-muted-foreground/70 mt-1.5 uppercase tracking-wider">{timeAgo(n.createdAt)}</p>
                </div>
                {!!(n.data?.complaintId ?? n.data?.incidentId ?? n.data?.memberId) && (
                  <div className="flex items-center pl-1 shrink-0 text-muted-foreground/40 group-hover:text-primary/70 group-hover:translate-x-0.5 transition-all">
                    <ChevronRight size={18} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
    </div>
  );
}
