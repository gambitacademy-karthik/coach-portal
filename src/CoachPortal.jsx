import { StrictMode, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import coachEditorBoardCss from '@coach-shared/coach-editor-board/coach-editor-board.css?raw'
import coachEditorBoardJs from '@coach-shared/coach-editor-board/coach-editor-board.js?raw'
import './CoachPortal.css'
import StudentGamesPage from './StudentGamesPage.jsx'

const pages = [
  { id: 'dashboard', filename: 'Coach Portal - V1.3.html', title: 'Coach Portal' },
  { id: 'games', filename: 'Coach Portal - Student Games.html', title: 'Student Games' },
  { id: 'puzzles', filename: 'Super User for Puzzles V2.2.html', title: 'Puzzle Manager' },
  { id: 'studies', filename: 'Super user for Studies V2.2.html', title: 'Study Manager' },
  { id: 'practice', filename: 'Super User PracticeV1.2.html', title: 'Practice Manager' },
  { id: 'training', filename: 'Super User TrainingV1.3.html', title: 'Training Manager' },
]

const pageLoaders = {
  dashboard: () => import('../pages/Coach Portal - V1.3.html?raw'),
  puzzles: () => import('../pages/Super User for Puzzles V2.2.html?raw'),
  studies: () => import('../pages/Super user for Studies V2.2.html?raw'),
  practice: () => import('../pages/Super User PracticeV1.2.html?raw'),
  training: () => import('../pages/Super User TrainingV1.3.html?raw'),
}

const pageByFilename = Object.fromEntries(pages.map((page) => [page.filename.toLowerCase(), page.id]))

const supabaseSessionScript = `
<script>
(function () {
  if (!window.supabase || window.supabase.__coachAuthPatched) return;
  var createClient = window.supabase.createClient.bind(window.supabase);
  window.supabase.createClient = function (url, key, options) {
    var config = options || {};
    var auth = Object.assign({}, config.auth || {}, {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
      storage: window.localStorage,
      storageKey: 'gambit_coach_auth'
    });
    return createClient(url, key, Object.assign({}, config, { auth: auth }));
  };
  window.supabase.__coachAuthPatched = true;
})();
</script>
`

const boardFeaturesScript = `
<script>
(function () {
  var pageByFilename = ${JSON.stringify(pageByFilename)};

  function navigateTo(page) {
    window.parent.postMessage({ type: 'COACH_PORTAL_NAVIGATE', page: page }, '*');
  }

  document.addEventListener('click', function (event) {
    var target = event.target.closest('a[target="_top"], [onclick*="window.top.location"]');
    if (!target) return;

    var destination = target.getAttribute('href');
    if (!destination) {
      var inlineNavigation = target.getAttribute('onclick') || '';
      var match = inlineNavigation.match(/window\\.top\\.location\\.href\\s*=\\s*['"]([^'"]+)['"]/);
      if (match) destination = match[1];
    }
    if (!destination) return;

    var filename = decodeURIComponent(new URL(destination, document.baseURI).pathname.split('/').pop()).toLowerCase();
    var page = pageByFilename[filename] || (filename === 'index.html' ? 'dashboard' : null);
    if (!page) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    navigateTo(page);
  }, true);

  window.addEventListener('load', function () {
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    var audioContext = null;
    var soundEnabled = true;
    var soundButton = null;
    var lastPositions = new WeakMap();
    var scanTimer = null;

    try {
      soundEnabled = window.localStorage.getItem('gambit_board_sound_enabled') !== 'false';
    } catch (error) {
      console.warn('Unable to restore the chess sound setting', error);
    }

    var styles = document.createElement('style');
    styles.textContent = [
      '.square-55d63.highlight-selected{background-color:rgba(59,130,246,.6)!important;box-shadow:inset 0 0 0 3px #3b82f6!important}',
      '.square-55d63.highlight-hint{background-color:rgba(16,185,129,.5)!important;box-shadow:inset 0 0 0 3px #10b981!important}',
      '.square-55d63.highlight-piece-hint{background-color:rgba(239,68,68,.75)!important;box-shadow:inset 0 0 0 3px #ef4444!important}',
      '#coach-board-sound-toggle{position:fixed;right:16px;bottom:16px;z-index:39;padding:9px 13px;border:1px solid #475569;border-radius:12px;background:#0f172a;color:#f8fafc;box-shadow:0 8px 24px rgba(0,0,0,.4);font:700 12px system-ui,sans-serif;cursor:pointer}',
      '#coach-board-sound-toggle:focus-visible{outline:2px solid #fbbf24;outline-offset:2px}'
    ].join('');
    document.head.appendChild(styles);

    function updateSoundButton() {
      if (!soundButton) return;
      soundButton.textContent = soundEnabled ? '🔊 Sound On' : '🔇 Sound Off';
      soundButton.setAttribute('aria-pressed', String(soundEnabled));
      soundButton.title = soundEnabled ? 'Turn chess move sounds off' : 'Turn chess move sounds on';
    }

    function unlockAudio() {
      if (!AudioContextClass || !soundEnabled) return;
      try {
        audioContext = audioContext || new AudioContextClass();
        if (audioContext.state === 'suspended') {
          audioContext.resume().catch(function (error) {
            console.warn('Chess move audio could not be enabled', error);
          });
        }
      } catch (error) {
        console.warn('Chess move audio is unavailable', error);
      }
    }

    function playMoveSound() {
      if (!soundEnabled || !audioContext || audioContext.state !== 'running') return;
      var oscillator = audioContext.createOscillator();
      var gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(620, audioContext.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(390, audioContext.currentTime + 0.075);
      gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, audioContext.currentTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.09);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.095);
    }

    function scanBoards() {
      var boards = document.querySelectorAll('.board-b72b1');
      if (boards.length && !soundButton) {
        soundButton = document.createElement('button');
        soundButton.id = 'coach-board-sound-toggle';
        soundButton.type = 'button';
        soundButton.addEventListener('click', function () {
          soundEnabled = !soundEnabled;
          try {
            window.localStorage.setItem('gambit_board_sound_enabled', String(soundEnabled));
          } catch (error) {
            console.error('Unable to save the chess sound setting', error);
          }
          updateSoundButton();
        });
        document.body.appendChild(soundButton);
        updateSoundButton();
      }

      boards.forEach(function (board) {
        var squares = Array.prototype.slice.call(board.querySelectorAll('.square-55d63'));
        if (squares.length !== 64) return;
        var position = squares
          .map(function (square) {
            var piece = square.querySelector('.piece-417db');
            return (square.getAttribute('data-square') || '') + ':' + (piece ? piece.getAttribute('data-piece') || '' : '');
          })
          .sort()
          .join('|');
        var previous = lastPositions.get(board);
        lastPositions.set(board, position);
        if (previous && previous !== position) playMoveSound();
      });
    }

    document.addEventListener('pointerdown', function (event) {
      if (event.target.closest('.board-b72b1')) unlockAudio();
    }, { passive: true });

    var observer = new MutationObserver(function () {
      clearTimeout(scanTimer);
      scanTimer = setTimeout(scanBoards, 100);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-piece', 'data-square']
    });
    scanBoards();
  });
})();
</script>
`

const coachEditorBoardKit = `<style data-coach-editor-board>${coachEditorBoardCss}</style>
<script data-coach-editor-board>${coachEditorBoardJs.replace(/<\/script/gi, '<\\/script')}</script>
`

function injectCoachEditorBoard(html) {
  if (html.includes('data-coach-editor-board')) return html
  const headEnd = html.toLowerCase().indexOf('</head>')
  if (headEnd === -1) return `${coachEditorBoardKit}${html}`
  return `${html.slice(0, headEnd)}${coachEditorBoardKit}${html.slice(headEnd)}`
}

function preparePage(html) {
  const baseUrl = new URL('./', window.location.href).href
  const withBase = injectCoachEditorBoard(html)
    .replace(/<head\b[^>]*>/i, (head) => `${head}<base href="${baseUrl}">`)
    .replace(
      /(<script\b[^>]*src=["'][^"']*supabase[^"']*["'][^>]*>\s*<\/script>)/i,
      `$1${supabaseSessionScript}`,
    )
  const bodyEnd = withBase.toLowerCase().lastIndexOf('</body>')
  if (bodyEnd === -1) return `${withBase}${boardFeaturesScript}`
  return `${withBase.slice(0, bodyEnd)}${boardFeaturesScript}${withBase.slice(bodyEnd)}`
}

function getInitialPageId() {
  try {
    const pageParam = new URLSearchParams(window.location.search).get('page')
    if (pageParam && pages.some((page) => page.id === pageParam)) return pageParam
  } catch {
    /* ignore invalid URL */
  }
  return 'dashboard'
}

function CoachPortal() {
  const [activePageId, setActivePageId] = useState(getInitialPageId)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [pageLoad, setPageLoad] = useState({ pageId: null, html: null, error: null })
  const frameRef = useRef(null)
  const activePage = pages.find((page) => page.id === activePageId) || pages[0]

  // Student Games (computer vs online admin) is a native React page; the other
  // admin pages keep loading through the iframe html pipeline.
  const isReactPage = activePageId === 'games'

  useEffect(() => {
    if (isReactPage) return undefined
    let active = true
    const pageFilename = pages.find((page) => page.id === activePageId).filename
    pageLoaders[activePageId]()
      .then(({ default: html }) => {
        if (active) setPageLoad({ pageId: activePageId, html, error: null })
      })
      .catch((error) => {
        console.error(`Unable to load Coach Portal page "${pageFilename}"`, error)
        if (active) setPageLoad({ pageId: activePageId, html: null, error: 'This Coach Portal page could not be loaded. Please try again.' })
      })

    return () => {
      active = false
    }
  }, [activePageId, loadAttempt, isReactPage])

  useEffect(() => {
    function handleNavigation(event) {
      if (event.source !== frameRef.current?.contentWindow) return
      if (event.data?.type !== 'COACH_PORTAL_NAVIGATE') return
      if (pages.some((page) => page.id === event.data.page)) setActivePageId(event.data.page)
    }

    window.addEventListener('message', handleNavigation)
    return () => window.removeEventListener('message', handleNavigation)
  }, [])

  if (isReactPage) {
    return (
      <StudentGamesPage
        onNavigate={(page) => setActivePageId(pages.some((item) => item.id === page) ? page : 'dashboard')}
      />
    )
  }

  return (
    <main className="coach-portal-shell">
      {pageLoad.pageId === activePageId && pageLoad.html && (
        <iframe
          ref={frameRef}
          className="coach-portal-frame"
          title={activePage.title}
          srcDoc={preparePage(pageLoad.html)}
        />
      )}
      {pageLoad.pageId !== activePageId && (
        <p className="coach-portal-loading" role="status">Loading {activePage.title}…</p>
      )}
      {pageLoad.pageId === activePageId && pageLoad.error && (
        <div className="coach-portal-error" role="alert">
          <p>{pageLoad.error}</p>
          <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry</button>
        </div>
      )}
    </main>
  )
}

export default CoachPortal

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <CoachPortal />
  </StrictMode>,
)
