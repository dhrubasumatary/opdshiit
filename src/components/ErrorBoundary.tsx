import * as React from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { Button } from "./ui/button";

type State = { hasError: boolean };

export class ErrorBoundary extends React.Component<
  {
    children: React.ReactNode;
    fallbackTitle?: string;
    onReset?: () => void;
  },
  State
> {
  constructor(props: {
    children: React.ReactNode;
    fallbackTitle?: string;
    onReset?: () => void;
  }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("OPD Desk UI error boundary caught:", error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="opd-inset-card w-full max-w-md space-y-4 rounded-2xl p-6 text-center">
          <div className="mx-auto flex size-10 items-center justify-center rounded-xl bg-destructive-bg text-destructive-text">
            <AlertCircle className="size-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">
              {this.props.fallbackTitle ?? "Something went wrong"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Your saved records are safe. Try refreshing this view.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onReset?.();
              }}
            >
              <RotateCcw className="size-3.5" />
              Try again
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => window.location.reload()}
            >
              Reload app
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
