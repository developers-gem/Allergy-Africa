import { Link } from "react-router";
import { NotificationPreferences } from "@/features/notifications/NotificationPreferences.jsx";

/** /account/notifications: notification preferences, with a link to the notifications themselves. */
export function NotificationSettingsPage() {
  return (
    <div className="space-y-4">
      <title>Notification preferences — AllergyAfrica</title>
      <NotificationPreferences />
      <p className="text-sm text-muted-foreground">
        Notifications appear on the site only; we don&apos;t email them yet. <Link to="/notifications" className="font-semibold text-primary-ink underline">See your notifications</Link>
      </p>
    </div>
  );
}
