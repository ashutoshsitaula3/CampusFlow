import { Component, type ReactNode } from 'react';

export function Loading({ label }: { label: string }) {
  return (
    <div className="status" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({ title, detail, action }: { title: string; detail?: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="status status-error" role="alert">
      <p className="status-title">{title}</p>
      {detail && <p className="status-detail">{detail}</p>}
      {action && <button type="button" className="btn" onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

/** Catches render errors so one broken panel never blanks the whole planner. */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return <ErrorState title="Something went wrong in this view." detail={this.state.error.message} action={{ label: 'Try again', onClick: () => { this.setState({ error: null }); this.props.onReset?.(); } }} />;
    }
    return this.props.children;
  }
}
