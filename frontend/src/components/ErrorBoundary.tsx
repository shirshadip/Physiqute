"use client";

import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected rendering error.",
    };
  }

  componentDidCatch(error: Error) {
    console.error("[Physiqute Studio ErrorBoundary]", error);
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center w-full h-full p-6 bg-[var(--canvas-bg)] text-center">
          <div className="max-w-sm p-5 rounded-xl border border-red-500/40 bg-[var(--panel)] space-y-3">
            <h2 className="text-sm font-bold text-red-400">
              Viewport recovered from an error
            </h2>
            <p className="text-xs text-[var(--fg-muted)] font-mono break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              className="px-4 py-1.5 rounded-md bg-[var(--accent)] text-slate-950 text-xs font-semibold cursor-pointer hover:opacity-90"
            >
              Reset Viewport
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
