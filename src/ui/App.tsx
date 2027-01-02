/** The app shell: which page is showing, the games in progress, and saved settings. */
import { useCallback, useEffect, useState } from 'react';
import { decisionsIn, newGame, summarize } from '../app/game';
import { euchreStore, loadSettings, saveSettings, type GameKind, type GameRecord, type GameStore, type Settings } from '../app/storage';
import * as trump from '../app/trump';
import { trumpStore, type TrumpGame } from '../app/trump';
import { Guide } from './Guide';
import { Home } from './Home';
import { Lab } from './Lab';
import { Play } from './Play';
import { Practice } from './Practice';
import { Review } from './Review';
import { GameNotFound } from './ReviewParts';
import { Stats } from './Stats';
import { TrumpGuide } from './trump/Guide';
import { TrumpPlay } from './trump/Play';
import { TrumpReview } from './trump/Review';
import { TrumpStats } from './trump/Stats';

/** A page in the main menu. */
interface Tab {
  id: string;
  label: string;
  /** The only game it is about, if not both. */
  only?: GameKind;
}

/**
 * Pages reachable from the address bar as `#/name`. Others are the tables
 * (`table`, `trump-table`) and the reviews (`review/<id>`, `trump-review/<id>`).
 */
const TABS: readonly Tab[] = [
  { id: 'home', label: 'Play' },
  { id: 'practice', label: 'Practice', only: 'euchre' },
  { id: 'lab', label: 'Lab', only: 'euchre' },
  { id: 'stats', label: 'Record' },
  { id: 'guide', label: 'Guide' },
];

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

/** What {@link useSavedGame} needs from a game of any kind. */
interface AnyGame {
  id: string;
  startedAt: number;
  winner: number | null;
  analyses: Record<string, unknown>;
}

/** The game of one kind in progress, and ways to change it. */
interface SavedGame<G> {
  game: G | null;
  setGame: (game: G | null) => void;
  /** Applies a change if the game it was made for is still the current one. */
  update: (change: (game: G) => G) => void;
}

/**
 * Keeps the game in progress safe. Once it is finished and every real choice
 * in it has been analysed, it joins the record. The functions passed in must
 * not change between renders.
 */
function useSavedGame<G extends AnyGame, S extends { id: string }>(
  store: GameStore<G, S>,
  decisions: (game: G) => { key: string }[],
  summary: (game: G) => S,
): SavedGame<G> {
  const [game, setGame] = useState<G | null>(() => store.loadCurrent());
  useEffect(() => {
    if (!game) return;
    if (game.winner !== null && decisions(game).every((d) => game.analyses[d.key])) {
      store.saveGame(game);
      store.saveSummary(summary(game));
      store.saveCurrent(null);
    } else {
      store.saveCurrent(game);
    }
  }, [game, store, decisions, summary]);

  // Updates only reach the game they were made for, so that a late analysis or
  // move from an abandoned game cannot touch its successor.
  const id = game?.id;
  const update = useCallback((change: (g: G) => G) => setGame((g) => (g && g.id === id ? change(g) : g)), [id]);
  return { game, setGame, update };
}

/** The whole application. */
export function App() {
  const [route, setRoute] = useState(parseRoute);
  const [settings, setSettings] = useState(loadSettings);
  const euchre = useSavedGame(euchreStore, decisionsIn, summarize);
  const trumps = useSavedGame(trumpStore, trump.decisionsIn, trump.summarize);

  useEffect(() => {
    const onHash = (): void => {
      setRoute(parseRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => saveSettings(settings), [settings]);

  const playsTrump = settings.game === 'trump';
  const table = playsTrump ? 'trump-table' : 'table';
  const start = (chosen: Settings): void => {
    setSettings(chosen);
    if (playsTrump) trumps.setGame(trump.newGame(chosen));
    else euchre.setGame(newGame(chosen));
    goTo(table);
  };

  if (route.page === 'table' && euchre.game) {
    return (
      <Play
        key={euchre.game.id}
        game={euchre.game}
        settings={settings}
        onChange={euchre.update}
        onLeave={() => goTo('home')}
        onReview={(g) => goTo(`review/${g.id}`)}
        onNewGame={() => {
          euchreStore.saveCurrent(null);
          euchre.setGame(null);
          goTo('home');
        }}
      />
    );
  }
  if (route.page === 'trump-table' && trumps.game) {
    return (
      <TrumpPlay
        key={trumps.game.id}
        game={trumps.game}
        settings={settings}
        onChange={trumps.update}
        onLeave={() => goTo('home')}
        onReview={(g) => goTo(`trump-review/${g.id}`)}
        onNewGame={() => {
          trumpStore.saveCurrent(null);
          trumps.setGame(null);
          goTo('home');
        }}
      />
    );
  }

  const open = playsTrump ? trumps.game : euchre.game;
  const page = ['table', 'trump-table'].includes(route.page) ? 'home' : route.page;
  const content = (): React.ReactNode => {
    switch (page) {
      case 'practice':
        return <Practice rules={settings.rules} />;
      case 'lab':
        return <Lab rules={settings.rules} />;
      case 'stats':
        return playsTrump ? <TrumpStats /> : <Stats />;
      case 'guide':
        return playsTrump ? <TrumpGuide rules={settings.trumpRules} /> : <Guide rules={settings.rules} />;
      case 'review':
        return <ReviewRoute key={route.arg} id={route.arg} game={euchre.game} onChange={euchre.update} />;
      case 'trump-review':
        return <TrumpReviewRoute key={route.arg} id={route.arg} game={trumps.game} onChange={trumps.update} />;
      default:
        return (
          <Home
            settings={settings}
            open={open?.winner === null ? { scores: open.scores, target: open.rules.target } : null}
            onStart={start}
            onChange={setSettings}
            onResume={() => goTo(table)}
          />
        );
    }
  };
  return (
    <div className="shell">
      <nav className="tabs" aria-label="Main">
        <span className="brand">{playsTrump ? 'Trump' : 'Euchre'} Trainer</span>
        {TABS.filter((t) => !t.only || t.only === settings.game).map((t) => {
          const current = t.id === page || (t.id === 'stats' && page.endsWith('review'));
          return (
            <a key={t.id} href={`#/${t.id}`} aria-current={current ? 'page' : undefined}>
              {t.label}
            </a>
          );
        })}
      </nav>
      {content()}
    </div>
  );
}

/** Props of the two review routes: the address's game id, the current game, and how to change it. */
interface ReviewRouteProps<G> {
  id: string;
  game: G | null;
  onChange: (update: (game: G) => G) => void;
}

function ReviewRoute({ id, game, onChange }: ReviewRouteProps<GameRecord>) {
  const [stored] = useState(() => euchreStore.loadGames().find((g) => g.id === id) ?? null);
  if (game?.id === id) {
    return <Review game={game} onChange={onChange} onBack={() => goTo(game.winner === null ? 'table' : 'home')} />;
  }
  if (stored) return <Review game={stored} onChange={() => undefined} onBack={() => goTo('stats')} />;
  return <GameNotFound kept={euchreStore.kept} />;
}

function TrumpReviewRoute({ id, game, onChange }: ReviewRouteProps<TrumpGame>) {
  const [stored] = useState(() => trumpStore.loadGames().find((g) => g.id === id) ?? null);
  if (game?.id === id) {
    return <TrumpReview game={game} onChange={onChange} onBack={() => goTo(game.winner === null ? 'trump-table' : 'home')} />;
  }
  if (stored) return <TrumpReview game={stored} onChange={() => undefined} onBack={() => goTo('stats')} />;
  return <GameNotFound kept={trumpStore.kept} />;
}
