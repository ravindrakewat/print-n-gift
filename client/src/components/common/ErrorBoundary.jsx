import React from 'react';
import { ErrorState } from '../ui';

/**
 * Catches render errors so one broken component doesn't blank the whole page.
 * Technical details are shown only in development builds.
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught an error:', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="container page">
        <ErrorState
          title="This page hit a problem"
          message="Something went wrong while showing this page. Reloading usually fixes it."
          onRetry={() => window.location.reload()}
        />
        {import.meta.env.DEV && error.stack && (
          <pre style={{ maxWidth: 800, margin: '1rem auto', padding: '1rem', overflow: 'auto', fontSize: '0.75rem', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', borderRadius: 8 }}>
            {error.stack}
          </pre>
        )}
      </div>
    );
  }
}

export default ErrorBoundary;
