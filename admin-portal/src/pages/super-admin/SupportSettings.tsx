import { AccountPanel } from "../settings/Settings";
import { useAuth } from "../../context/auth";

export default function SupportSettings() {
  const { user } = useAuth();

  return (
    <div className="page-shell">
      <div className="section-intro border-0 p-0">
        <p className="page-overline">Platform</p>
        <h1>Your account</h1>
        <p>Password for the platform support login. Organizations and organization types are in the menu on the left.</p>
      </div>
      <AccountPanel name={user?.name ?? "Support"} email={user?.email ?? ""} allowName={false} />
    </div>
  );
}
