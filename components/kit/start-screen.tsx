/** Shown before the kit knows who is signed in. */
export function StartScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center animate-slide-up" role="status">
      <p className="text-muted-foreground">Loading...</p>
    </div>
  );
}
