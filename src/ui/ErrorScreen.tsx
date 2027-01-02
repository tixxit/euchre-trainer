import { Component, type ReactNode } from 'react';
import { euchreStore } from '../app/storage';
import { trumpStore } from '../app/trump';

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
    const discard = (): void => {
      // Only the game on screen can be at fault, so keep the other one.
      (window.location.hash.startsWith('#/trump') ? trumpStore : euchreStore).saveCurrent(null);
      restart();
    };
    return (
      <main className="page">
        <h1>The trainer hit an error</h1>
        <p>{this.state.error.message}</p>
        <p>Your game was saved as of the last move. If reloading does not help, discard the game in progress; your record is kept.</p>
        <div className="stack">
          <button type="button" className="btn primary" onClick={restart}>Reload</button>
          <button type="button" className="btn" onClick={discard}>Discard the game in progress</button>
        </div>
      </main>
    );
  }
}
