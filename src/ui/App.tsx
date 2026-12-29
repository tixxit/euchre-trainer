/** The app shell: which page is showing, the game in progress, and saved settings. */
import { useCallback, useEffect, useState } from 'react';
import { decisionsIn, newGame, summarize } from '../app/game';
import {
  loadCurrentGame,
  loadGames,
  loadSettings,
  saveCurrentGame,
  saveGame,
  saveSettings,
  saveSummary,
  type GameRecord,
  type Settings,
} from '../app/storage';
import { Guide } from './Guide';
import { Home } from './Home';
import { Lab } from './Lab';
import { Play } from './Play';
import { Practice } from './Practice';
import { Review } from './Review';
import { Stats } from './Stats';

/** Pages reachable from the address bar, as `#/name` or `#/review/<game id>`. */
const TABS = [
  { id: 'home', label: 'Play' },
  { id: 'practice', label: 'Practice' },
  { id: 'lab', label: 'Lab' },
  { id: 'stats', label: 'Record' },
  { id: 'guide', label: 'Guide' },
] as const;

interface Route {
  page: string;
  arg: string;
}

function parseRoute(): Route {
  const [page = 'home', arg = ''] = window.location.hash.replace(/^#\//, '').split('/');
  return { page: page || 'home', arg };
}

/** Navigates by changing the address, so the back button works. */
export function goTo(path: string): void {
  window.location.hash = `/${path}`;
}

/** Whether every real choice in a finished game has been analysed. */
function readyToRecord(game: GameRecord): boolean {
  return game.winner !== null && decisionsIn(game).every((d) => game.analyses[d.key]);
}

/** The whole application. */
export function App() {
  const [route, setRoute] = useState(parseRoute);
  const [settings, setSettings] = useState(loadSettings);
  const [game, setGame] = useState<GameRecord | null>(loadCurrentGame);

  useEffect(() => {
    const onHash = (): void => {
      setRoute(parseRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => saveSettings(settings), [settings]);

  // Keep the game in progress safe; once finished and fully analysed it joins the record.
  useEffect(() => {
    if (!game) return;
    if (readyToRecord(game)) {
      saveGame(game);
      saveSummary(summarize(game));
      saveCurrentGame(null);
    } else {
      saveCurrentGame(game);
    }
  }, [game]);

  // Updates only reach the game they were made for, so that a late analysis or
  // move from an abandoned game cannot touch its successor.
  const gameId = game?.id;
  const updateGame = useCallback(
    (update: (g: GameRecord) => GameRecord) => setGame((g) => (g && g.id === gameId ? update(g) : g)),
    [gameId],
  );

  const start = (chosen: Settings): void => {
    setSettings(chosen);
    setGame(newGame(chosen));
    goTo('table');
  };
  const abandon = (): void => {
    saveCurrentGame(null);
    setGame(null);
    goTo('home');
  };

  if (route.page === 'table' && game) {
    return (
      <Play
        key={game.id}
        game={game}
        settings={settings}
        onChange={updateGame}
        onLeave={() => goTo('home')}
        onReview={(g) => goTo(`review/${g.id}`)}
        onNewGame={abandon}
      />
    );
  }

  const page = route.page === 'table' ? 'home' : route.page;
  return (
    <div className="shell">
      <nav className="tabs" aria-label="Main">
        <span className="brand">Euchre Trainer</span>
        {TABS.map((t) => {
          const current = t.id === page || (t.id === 'stats' && page === 'review');
          return (
            <a key={t.id} href={`#/${t.id}`} aria-current={current ? 'page' : undefined}>
              {t.label}
            </a>
          );
        })}
      </nav>
      {page === 'practice' ? (
        <Practice rules={settings.rules} />
      ) : page === 'lab' ? (
        <Lab rules={settings.rules} />
      ) : page === 'stats' ? (
        <Stats />
      ) : page === 'guide' ? (
        <Guide rules={settings.rules} />
      ) : page === 'review' ? (
        <ReviewRoute id={route.arg} game={game} onChange={updateGame} />
      ) : (
        <Home settings={settings} game={game?.winner === null ? game : null} onStart={start} onChange={setSettings} onResume={() => goTo('table')} />
      )}
    </div>
  );
}

function ReviewRoute({ id, game, onChange }: { id: string; game: GameRecord | null; onChange: (u: (g: GameRecord) => GameRecord) => void }) {
  const [stored] = useState(() => loadGames().find((g) => g.id === id) ?? null);
  if (game?.id === id) {
    return <Review game={game} onChange={onChange} onBack={() => goTo(game.winner === null ? 'table' : 'home')} />;
  }
  if (stored) return <Review game={stored} onChange={() => undefined} onBack={() => goTo('stats')} />;
  return (
    <main className="page">
      <h1>Game not found</h1>
      <p>Only the 20 most recent games are kept in full. <a href="#/stats">See your record</a>.</p>
    </main>
  );
}
