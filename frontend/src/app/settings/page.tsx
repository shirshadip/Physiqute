import { SettingsPage } from "@/components/SettingsPage";

export const metadata = {
  title: "Settings — Physiqute",
  description: "Configure appearance, simulation defaults, overlays, shortcuts, and storage.",
};

export default function SettingsRoute() {
  return <SettingsPage />;
}
