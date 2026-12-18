import { Component, type ReactNode } from 'react';

/** Without this, one rendering error would leave a blank page in the middle of a workout. */
export class CrashScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <h1>Something went wrong</h1>
        <p className="muted">Everything you logged is saved on this device. Reload to carry on.</p>
        <button className="btn primary" onClick={() => { location.hash = '#/'; location.reload(); }}>Reload</button>
      </main>
    );
  }
}
