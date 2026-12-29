import { Component, type ReactNode } from 'react';
import { saveCurrentGame } from '../app/storage';

/** Catches failures while drawing the app and offers a way back. */
export class ErrorScreen extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    const restart = (): void => {
      window.location.hash = '#/home';
      window.location.reload();
    };
    return (
      <main className="page">
        <h1>The trainer hit an error</h1>
        <p>{this.state.error.message}</p>
        <p>Your game was saved as of the last move. If reloading does not help, discard the game in progress; your record is kept.</p>
        <div className="stack">
          <button type="button" className="btn primary" onClick={restart}>Reload</button>
          <button type="button" className="btn" onClick={() => { saveCurrentGame(null); restart(); }}>Discard the game in progress</button>
        </div>
      </main>
    );
  }
}
