// Default launcher (FAB) icon: outlined support headset with a mic boom,
// stroked in currentColor so it follows the FAB's text color (white).
// The console's widget-config preview draws the same paths
// (LauncherIconPreview in apps/dashboard/src/components/config/WidgetConfigTab.tsx);
// keep them in sync.
export function LauncherIcon({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      style="display:block"
    >
      <path d="M4 14v-3a8 8 0 1 1 16 0v3" />
      <path d="M4 14a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M15 14a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2z" />
      <path d="M20 17v1.5a3.5 3.5 0 0 1-3.5 3.5H12" />
    </svg>
  );
}
