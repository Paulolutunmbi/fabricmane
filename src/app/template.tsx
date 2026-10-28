/** Re-mounts on every navigation, which replays the soft page-in animation (see globals.css). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
