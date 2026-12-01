import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useBuilds } from "@/state/builds";

/** Last line of defence: one bad render must never blank the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error("render error", error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full flex-1 items-center justify-center p-8">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">This view hit a problem</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">Your builds are saved. Go back to the build list and try again.</p>
          <p className="mt-2 truncate text-[12px] text-muted-foreground/70" data-selectable>
            {this.state.error.message}
          </p>
          <Button className="mt-5" onClick={() => { useBuilds.getState().setActive(null); this.setState({ error: null }); }}>
            Back to builds
          </Button>
        </div>
      </div>
    );
  }
}
