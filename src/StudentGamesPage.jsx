import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { supabase } from './lib/supabase.js'
import ChessBoard from './components/ChessBoard.jsx'
import './StudentGamesPage.css'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const TIME_MIN_OPTIONS = ['1', '3', '5', '10', 'custom']
const TIME_INC_OPTIONS = ['1', '3', '5', '10', 'custom']

let idCounter = 0
function nextLocalId(prefix) {
  idCounter += 1
  return `${prefix}-${Date.now()}-${idCounter}-${Math.floor(Math.random() * 1000)}`
}

function getDefaultDateRange() {
  const now = new Date()
  const past7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  return {
    from: past7.toISOString().split('T')[0],
    to: now.toISOString().split('T')[0],
  }
}

function loadGameFromRow(row) {
  const game = new Chess()
  const pgn = String(row?.pgn || '').trim()
  if (pgn) {
    try {
      game.loadPgn(pgn)
      return game
    } catch {
      /* fall through to FEN */
    }
  }
  if (row?.fen) {
    try {
      game.load(String(row.fen))
    } catch {
      /* keep start position */
    }
  }
  return game
}

function formatDateTime(value) {
  return new Date(value || Date.now()).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function countPgnMoves(pgn) {
  return pgn ? String(pgn).split(/\d+\./).filter(Boolean).length : 0
}

function isValidFen(fen) {
  const trimmed = String(fen || '').trim()
  if (!trimmed) return false
  try {
    const test = new Chess()
    test.load(trimmed)
    return true
  } catch {
    return false
  }
}

export default function StudentGamesPage({ onNavigate }) {
  const defaultRange = useMemo(() => getDefaultDateRange(), [])

  const [view, setView] = useState('summary')
  const [games, setGames] = useState([])
  const [gamesLoading, setGamesLoading] = useState(true)
  const [students, setStudents] = useState([])
  const [studentsMaster, setStudentsMaster] = useState({})
  const [batches, setBatches] = useState([])
  const [summaryMetrics, setSummaryMetrics] = useState({})
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [toasts, setToasts] = useState([])

  const [summarySearch, setSummarySearch] = useState('')
  const [summaryBatch, setSummaryBatch] = useState('all')
  const [summaryStatus, setSummaryStatus] = useState('all')

  const [filterSearch, setFilterSearch] = useState('')
  const [filterBatch, setFilterBatch] = useState('all')
  const [filterCategory, setFilterCategory] = useState('all')
  const [filterDateFrom, setFilterDateFrom] = useState(defaultRange.from)
  const [filterDateTo, setFilterDateTo] = useState(defaultRange.to)

  const [review, setReview] = useState(null)
  const [endMatchFor, setEndMatchFor] = useState(null)

  const [pairingsOpen, setPairingsOpen] = useState(false)
  const [timeMinChoice, setTimeMinChoice] = useState('10')
  const [customMin, setCustomMin] = useState('15')
  const [timeIncChoice, setTimeIncChoice] = useState('5')
  const [customInc, setCustomInc] = useState('3')
  const [allowResign, setAllowResign] = useState(true)
  const [allowDraw, setAllowDraw] = useState(true)
  const [setupFenOpen, setSetupFenOpen] = useState(false)
  const [initialFen, setInitialFen] = useState(START_FEN)
  const [pairingRows, setPairingRows] = useState([])

  const studentsRef = useRef([])
  const reviewRef = useRef(null)
  const reviewGameRef = useRef(null)

  const pushToast = useCallback((message) => {
    const id = nextLocalId('toast')
    setToasts((prev) => [...prev, { id, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id))
    }, 2500)
  }, [])

  const updateReview = useCallback((next) => {
    reviewRef.current = next
    setReview(next)
  }, [])

  // ---- Data loaders (same Supabase queries / tables as the legacy page) ----
  const fetchStudentsMasterData = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('students')
        .select('id, f_name, l_name, batch, status')
        .eq('status', 'Active')
        .order('f_name')

      if (error || !Array.isArray(data)) return studentsRef.current

      const mapped = data.map((s) => ({
        id: s.id,
        name: `${s.f_name || ''} ${s.l_name || ''}`.trim() || 'Student',
        batch: s.batch || 'General Academy',
        status: s.status,
      }))
      studentsRef.current = mapped
      setStudents(mapped)

      const master = {}
      mapped.forEach((s) => {
        master[s.id] = s
      })
      setStudentsMaster(master)
      return mapped
    } catch {
      return studentsRef.current
    }
  }, [])

  const fetchBatches = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('batches').select('*').order('name')
      if (!error && Array.isArray(data)) setBatches(data)
    } catch {
      /* ignore */
    }
  }, [])

  const fetchAllGamesTable = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('online_games')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(400)

      if (!error && Array.isArray(data)) {
        setGames(data)
      }
    } catch {
      /* ignore */
    } finally {
      setGamesLoading(false)
    }
  }, [])

  const loadStudentsSummaryTable = useCallback(async (studentsList) => {
    try {
      const list = Array.isArray(studentsList) ? studentsList : studentsRef.current
      const { data: gameRows, error } = await supabase
        .from('online_games')
        .select('id, white_id, black_id, result, created_at')
        .order('created_at', { ascending: false })

      if (error || !gameRows) return

      const map = {}
      list.forEach((s) => {
        map[s.id] = {
          id: s.id,
          name: s.name || 'Student',
          batch: s.batch || 'General Academy',
          totalGames: 0,
          botGames: 0,
          botWins: 0,
          pvpGames: 0,
          pvpWins: 0,
          lastDate: null,
        }
      })

      gameRows.forEach((g) => {
        const wId = g.white_id
        const bId = g.black_id
        const isBotGame = g.id && String(g.id).startsWith('bot_')

        if (wId && map[wId]) {
          map[wId].totalGames++
          if (isBotGame) {
            map[wId].botGames++
            if (g.result === '1-0') map[wId].botWins++
          } else {
            map[wId].pvpGames++
            if (g.result === '1-0') map[wId].pvpWins++
          }
          if (!map[wId].lastDate || new Date(g.created_at) > new Date(map[wId].lastDate)) {
            map[wId].lastDate = g.created_at
          }
        }

        if (bId && map[bId]) {
          map[bId].totalGames++
          if (isBotGame) {
            map[bId].botGames++
            if (g.result === '0-1') map[bId].botWins++
          } else {
            map[bId].pvpGames++
            if (g.result === '0-1') map[bId].pvpWins++
          }
          if (!map[bId].lastDate || new Date(g.created_at) > new Date(map[bId].lastDate)) {
            map[bId].lastDate = g.created_at
          }
        }
      })

      setSummaryMetrics(map)
    } catch {
      /* ignore */
    } finally {
      setSummaryLoading(false)
    }
  }, [])

  // ---- Realtime: apply row changes directly to React state ------------------
  const applyRealtimeReviewUpdate = useCallback((row) => {
    const cur = reviewRef.current
    if (!cur || cur.gameId !== row.id) return

    const fresh = loadGameFromRow(row)
    const movesList = fresh.history({ verbose: true })
    const wasFollowingLive = cur.currentMoveIdx >= cur.movesList.length - 1
    const idx = wasFollowingLive ? movesList.length : Math.min(cur.currentMoveIdx, movesList.length)

    let displayGame = fresh
    if (!wasFollowingLive && idx < movesList.length) {
      displayGame = loadGameFromRow(row)
      while (displayGame.history().length > idx) displayGame.undo()
    }
    reviewGameRef.current = displayGame

    updateReview({
      ...cur,
      status: row.status ?? cur.status,
      result: row.result ?? cur.result,
      resultReason: row.result_reason ?? cur.resultReason,
      whiteName: row.white_name ?? cur.whiteName,
      blackName: row.black_name ?? cur.blackName,
      timeControl: row.time_control ?? cur.timeControl,
      movesList,
      currentMoveIdx: idx,
      currentFen: displayGame.fen(),
    })
  }, [updateReview])

  useEffect(() => {
    const channel = supabase
      .channel(`coach-portal-full-realtime-${nextLocalId('ch')}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'online_games' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setGames((prev) => [payload.new, ...prev.filter((g) => g.id !== payload.new.id)])
        } else if (payload.eventType === 'UPDATE') {
          setGames((prev) => {
            const idx = prev.findIndex((g) => g.id === payload.new.id)
            if (idx === -1) return [payload.new, ...prev]
            const next = prev.slice()
            next[idx] = payload.new
            return next
          })
          applyRealtimeReviewUpdate(payload.new)
        } else if (payload.eventType === 'DELETE') {
          setGames((prev) => prev.filter((g) => g.id !== payload.old.id))
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, () => {
        void fetchBatches()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, () => {
        void fetchStudentsMasterData()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [applyRealtimeReviewUpdate, fetchBatches, fetchStudentsMasterData])

  // ---- Initial load (same order as the legacy page) -------------------------
  useEffect(() => {
    let cancelled = false
    const boot = async () => {
      const list = await fetchStudentsMasterData()
      await fetchBatches()
      if (cancelled) return
      await loadStudentsSummaryTable(list)
      if (cancelled) return
      await fetchAllGamesTable()
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [fetchBatches, fetchAllGamesTable, fetchStudentsMasterData, loadStudentsSummaryTable])

  // ---- View switching --------------------------------------------------------
  const switchMainView = useCallback((nextView) => {
    updateReview(null)
    reviewGameRef.current = null
    setView(nextView)
    if (nextView === 'summary') void loadStudentsSummaryTable()
    else if (nextView === 'all-games') void fetchAllGamesTable()
    // 'live-arena' is derived from the realtime games state, same as renderLiveArena() used the cached rows.
  }, [fetchAllGamesTable, loadStudentsSummaryTable, updateReview])

  // ---- Derived lists ----------------------------------------------------------
  const summaryList = useMemo(() => {
    const q = summarySearch.toLowerCase().trim()
    return Object.keys(summaryMetrics)
      .map((key) => summaryMetrics[key])
      .filter((s) => {
        if (q && !s.name.toLowerCase().includes(q) && !s.id.toLowerCase().includes(q)) return false
        if (summaryBatch !== 'all' && s.batch !== summaryBatch) return false
        if (summaryStatus === 'with_games' && s.totalGames === 0) return false
        if (summaryStatus === 'no_games' && s.totalGames > 0) return false
        return true
      })
  }, [summaryBatch, summaryMetrics, summarySearch, summaryStatus])

  const filteredGames = useMemo(() => {
    const q = filterSearch.toLowerCase().trim()
    const fromTime = filterDateFrom ? new Date(filterDateFrom).setHours(0, 0, 0, 0) : null
    const toTime = filterDateTo ? new Date(filterDateTo).setHours(23, 59, 59, 999) : null

    return games.filter((g) => {
      if (q) {
        const wName = (g.white_name || '').toLowerCase()
        const wId = (g.white_id || '').toLowerCase()
        const bName = (g.black_name || '').toLowerCase()
        const bId = (g.black_id || '').toLowerCase()
        if (!wName.includes(q) && !wId.includes(q) && !bName.includes(q) && !bId.includes(q)) return false
      }

      const isBot = g.id && String(g.id).startsWith('bot_')
      if (filterCategory === 'bot' && !isBot) return false
      if (filterCategory === 'pvp' && isBot) return false

      if (filterBatch && filterBatch !== 'all') {
        const whiteStudent = studentsMaster[g.white_id]
        const blackStudent = studentsMaster[g.black_id]
        const wBatch = whiteStudent ? whiteStudent.batch : ''
        const bBatch = blackStudent ? blackStudent.batch : ''
        if (wBatch !== filterBatch && bBatch !== filterBatch) return false
      }

      if (g.created_at) {
        const matchTime = new Date(g.created_at).getTime()
        if (fromTime && matchTime < fromTime) return false
        if (toTime && matchTime > toTime) return false
      }

      return true
    })
  }, [filterBatch, filterCategory, filterDateFrom, filterDateTo, filterSearch, games, studentsMaster])

  const liveGames = useMemo(() => games.filter((g) => g.status === 'in_progress'), [games])

  // ---- Review viewer -----------------------------------------------------------
  const loadCoachReview = useCallback(async (gameId, fromView = 'all-games') => {
    try {
      const { data: g } = await supabase.from('online_games').select('*').eq('id', gameId).single()
      if (!g) return

      const game = loadGameFromRow(g)
      reviewGameRef.current = game
      const movesList = game.history({ verbose: true })

      updateReview({
        gameId: g.id,
        origin: fromView,
        whiteName: g.white_name,
        blackName: g.black_name,
        result: g.result,
        resultReason: g.result_reason,
        status: g.status,
        timeControl: g.time_control,
        movesList,
        currentMoveIdx: movesList.length,
        currentFen: game.fen(),
        orientation: 'white',
      })
      setView('review')
    } catch {
      /* ignore */
    }
  }, [updateReview])

  const jumpReviewMove = useCallback((targetIdx) => {
    const cur = reviewRef.current
    const game = reviewGameRef.current
    if (!cur || !game) return

    const idx = Math.max(0, Math.min(targetIdx, cur.movesList.length))
    while (game.history().length > idx) game.undo()
    while (game.history().length < idx) {
      const m = cur.movesList[game.history().length]
      if (!m) break
      try {
        game.move({ from: m.from, to: m.to, promotion: m.promotion })
      } catch {
        break
      }
    }
    updateReview({ ...cur, currentMoveIdx: idx, currentFen: game.fen() })
  }, [updateReview])

  const stepReviewMove = useCallback((delta) => {
    const cur = reviewRef.current
    if (!cur) return
    jumpReviewMove(cur.currentMoveIdx + delta)
  }, [jumpReviewMove])

  const flipReviewBoard = useCallback(() => {
    const cur = reviewRef.current
    if (!cur) return
    updateReview({ ...cur, orientation: cur.orientation === 'white' ? 'black' : 'white' })
  }, [updateReview])

  const closeReviewModal = useCallback(() => {
    const origin = reviewRef.current?.origin || 'all-games'
    updateReview(null)
    reviewGameRef.current = null
    setView(origin)
    if (origin === 'all-games') void fetchAllGamesTable()
  }, [fetchAllGamesTable, updateReview])

  // ---- Coach force-end / conclude match ---------------------------------------
  const confirmConcludeMatch = useCallback(async (result, reason) => {
    const gameId = endMatchFor
    if (!gameId) return

    const targetGame = games.find((g) => g.id === gameId)
    const isOnlinePvP = targetGame && !String(targetGame.id).startsWith('bot_')

    try {
      await supabase
        .from('online_games')
        .update({
          status: result === '*' ? 'aborted' : 'completed',
          result,
          result_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', gameId)

      // Broadcast to players if it was an online PvP game so their screens conclude immediately
      if (isOnlinePvP) {
        const matchChannel = supabase.channel(`game-room-${gameId}`)
        await new Promise((resolve) => {
          let settled = false
          const finish = () => {
            if (!settled) {
              settled = true
              resolve()
            }
          }
          try {
            matchChannel.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                Promise.resolve(
                  matchChannel.send({
                    type: 'broadcast',
                    event: result === '*' ? 'game-abort' : 'draw-accepted',
                    payload: { matchId: gameId, byName: 'Coach' },
                  }),
                ).finally(finish)
              }
            })
            window.setTimeout(finish, 1500)
          } catch {
            finish()
          }
        })
        try {
          await supabase.removeChannel(matchChannel)
        } catch {
          /* ignore */
        }
      }

      setEndMatchFor(null)
      pushToast(`Match concluded: ${reason}`)

      if (reviewRef.current?.gameId === gameId) closeReviewModal()

      void fetchAllGamesTable()
      void loadStudentsSummaryTable()
    } catch {
      pushToast('Error concluding match in database.')
    }
  }, [closeReviewModal, endMatchFor, fetchAllGamesTable, games, loadStudentsSummaryTable, pushToast])

  // ---- Pairings creator ---------------------------------------------------------
  const addPairingRow = useCallback(() => {
    setPairingRows((prev) => [...prev, { id: nextLocalId('pair-row'), whiteId: '', blackId: '' }])
  }, [])

  const openPairingsModal = useCallback(() => {
    setPairingRows((prev) => (prev.length === 0
      ? [{ id: nextLocalId('pair-row'), whiteId: '', blackId: '' }, { id: nextLocalId('pair-row'), whiteId: '', blackId: '' }]
      : prev))
    setPairingsOpen(true)
  }, [])

  const updatePairingRow = useCallback((rowId, field, value) => {
    setPairingRows((prev) => prev.map((row) => (row.id === rowId ? { ...row, [field]: value } : row)))
  }, [])

  const removePairingRow = useCallback((rowId) => {
    setPairingRows((prev) => prev.filter((row) => row.id !== rowId))
  }, [])

  const executeStartGames = useCallback(async () => {
    const studentName = (studentId) => {
      const found = students.find((s) => String(s.id) === String(studentId))
      return found ? found.name : studentId
    }

    const pairs = []
    pairingRows.forEach((row) => {
      const wId = row.whiteId
      const bId = row.blackId
      if (wId && bId && wId !== bId) {
        pairs.push({
          whiteId: wId,
          whiteName: studentName(wId),
          blackId: bId,
          blackName: studentName(bId),
        })
      }
    })

    if (pairs.length === 0) {
      window.alert('Please select valid White and Black players for at least one pairing!')
      return
    }

    let totalMin = 10
    if (timeMinChoice === 'custom') totalMin = parseInt(customMin, 10) || 10
    else totalMin = parseInt(timeMinChoice, 10)

    let incSec = 5
    if (timeIncChoice === 'custom') incSec = parseInt(customInc, 10) || 0
    else incSec = parseInt(timeIncChoice, 10)

    const totalSec = totalMin * 60
    const customFen = initialFen.trim() || START_FEN
    const stamp = Date.now()

    const insertRows = pairs.map((p, index) => ({
      id: `match_${p.whiteId}_${p.blackId}_${stamp}_${Math.floor(Math.random() * 1000) + index}`,
      white_id: p.whiteId,
      white_name: p.whiteName,
      black_id: p.blackId,
      black_name: p.blackName,
      time_control: totalSec,
      increment: incSec,
      white_time_remaining: totalSec,
      black_time_remaining: totalSec,
      status: 'in_progress',
      fen: customFen,
      pgn: '',
      moves: [],
    }))

    try {
      const { error } = await supabase.from('online_games').insert(insertRows)
      if (!error) {
        setPairingsOpen(false)
        switchMainView('live-arena')
        void fetchAllGamesTable()
      } else {
        window.alert('Failed to start paired games.')
      }
    } catch {
      window.alert('Error creating games.')
    }
  }, [customInc, customMin, fetchAllGamesTable, initialFen, pairingRows, students, switchMainView, timeIncChoice, timeMinChoice])

  const previewFen = useMemo(() => (isValidFen(initialFen) ? initialFen.trim() : START_FEN), [initialFen])

  const clearSummaryFilters = useCallback(() => {
    setSummarySearch('')
    setSummaryBatch('all')
    setSummaryStatus('all')
  }, [])

  const clearAllFilters = useCallback(() => {
    const range = getDefaultDateRange()
    setFilterSearch('')
    setFilterBatch('all')
    setFilterCategory('all')
    setFilterDateFrom(range.from)
    setFilterDateTo(range.to)
  }, [])

  const inspectStudentGames = useCallback((studentId) => {
    setView('all-games')
    setFilterSearch(studentId)
    updateReview(null)
    void fetchAllGamesTable()
  }, [fetchAllGamesTable, updateReview])

  const navClass = (target) => {
    if (target === 'live-arena') {
      return view === target
        ? 'px-3.5 py-1.5 rounded-xl font-bold bg-indigo-600 text-white shadow transition flex items-center gap-1'
        : 'px-3.5 py-1.5 rounded-xl font-bold text-emerald-400 hover:text-emerald-300 transition flex items-center gap-1'
    }
    return view === target
      ? 'px-3.5 py-1.5 rounded-xl font-bold bg-indigo-600 text-white shadow transition'
      : 'px-3.5 py-1.5 rounded-xl font-bold text-slate-400 hover:text-white transition'
  }

  // ---- Render -------------------------------------------------------------------
  return (
    <div className="sg-root min-h-screen flex flex-col bg-[#050811] text-slate-100 antialiased">
      <div id="toast-container" className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-bold bg-indigo-600 text-white">
            {toast.message}
          </div>
        ))}
      </div>

      {/* COACH TOP NAVIGATION BAR */}
      <header className="border-b border-slate-800/80 bg-slate-900/95 sticky top-0 z-40 px-4 sm:px-6 py-3 backdrop-blur">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="bg-amber-400 text-blue-950 p-2.5 rounded-2xl font-black text-xl shadow-lg">👑</div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-white tracking-wide">
                  Coach Portal{' '}
                  <span className="bg-amber-400/20 text-amber-300 border border-amber-400/30 text-[10px] px-2 py-0.5 rounded-md font-mono">Super User</span>
                </h1>
                <span id="realtime-status-pill" className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-md text-[10px] font-mono font-bold flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>Supabase Realtime</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Curriculum Management, Games Analytics &amp; Pairings</p>
            </div>
          </div>

          <div className="flex items-center bg-slate-950 border border-slate-800 p-1 rounded-2xl text-xs flex-wrap gap-1">
            <button type="button" id="nav-btn-summary" onClick={() => switchMainView('summary')} className={navClass('summary')}>
              📊 Students Activity
            </button>
            <button type="button" id="nav-btn-all-games" onClick={() => switchMainView('all-games')} className={navClass('all-games')}>
              📜 All Matches &amp; Batches
            </button>
            <button type="button" id="nav-btn-live-arena" onClick={() => switchMainView('live-arena')} className={navClass('live-arena')}>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>⚡ Live Arena</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={openPairingsModal} className="bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold px-3.5 py-1.5 rounded-xl text-xs shadow-lg transition active:scale-95 flex items-center gap-1.5">
              <span>+ Create Pairings</span>
            </button>
            <button type="button" onClick={() => onNavigate?.('dashboard')} className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold transition">
              ❮ Back
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full px-4 py-5 flex-1 space-y-5">
        {/* VIEW 1: STUDENTS ACTIVITY SUMMARY */}
        {view === 'summary' && (
          <div id="view-student-summary" className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="summary-search-input">
                    1. Student Name / STU-ID Search
                  </label>
                  <input
                    id="summary-search-input"
                    type="text"
                    value={summarySearch}
                    onChange={(event) => setSummarySearch(event.target.value)}
                    placeholder="Search name or STU-ID..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500 transition"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="summary-batch-select">
                    2. Batch Filter
                  </label>
                  <select
                    id="summary-batch-select"
                    value={summaryBatch}
                    onChange={(event) => setSummaryBatch(event.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 transition"
                  >
                    <option value="all">All Batches</option>
                    {batches.map((b) => (
                      <option key={b.name} value={b.name}>{b.name} ({b.mode || 'Online'})</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4 flex items-center gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="summary-status-select">
                      3. Activity Status
                    </label>
                    <select
                      id="summary-status-select"
                      value={summaryStatus}
                      onChange={(event) => setSummaryStatus(event.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 transition font-bold"
                    >
                      <option value="all">Active Students (All)</option>
                      <option value="with_games">Has Played Matches</option>
                      <option value="no_games">Zero Matches Played</option>
                    </select>
                  </div>
                  <button type="button" onClick={clearSummaryFilters} className="bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300 font-bold px-4 py-2 rounded-xl text-xs transition h-[34px] mt-auto">
                    Clear
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 text-sm">🎓</div>
                  <div>
                    <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                      Student Activity &amp; Games Analytics
                      <span id="active-student-count-badge" className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                        {summaryList.length} Active Students
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-400">Total matches, computer bot results, live online matches, and streak tracking.</p>
                  </div>
                </div>
                <button type="button" onClick={() => loadStudentsSummaryTable()} className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5">
                  🔄 Refresh Metrics
                </button>
              </div>

              <div className="overflow-x-auto max-h-[560px]">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 bg-slate-950/80 sticky top-0 font-bold border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-3.5">Student ID &amp; Name</th>
                      <th className="py-3 px-3.5">Batch</th>
                      <th className="py-3 px-3.5 text-center">Total Games</th>
                      <th className="py-3 px-3.5 text-center">vs Computer</th>
                      <th className="py-3 px-3.5 text-center">Online PvP</th>
                      <th className="py-3 px-3.5 text-center">Win Rate</th>
                      <th className="py-3 px-3.5">Last Active</th>
                      <th className="py-3 px-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody id="student-summary-tbody" className="divide-y divide-slate-800/60 font-mono">
                    {summaryLoading ? (
                      <tr><td colSpan={8} className="py-12 text-center text-slate-500">Loading student activity from database...</td></tr>
                    ) : summaryList.length === 0 ? (
                      <tr><td colSpan={8} className="py-10 text-center text-slate-500">No active students match the selected batch or search filters.</td></tr>
                    ) : summaryList.map((s) => {
                      const totalWins = s.botWins + s.pvpWins
                      const winRate = s.totalGames ? Math.round((totalWins / s.totalGames) * 100) : 0
                      return (
                        <tr key={s.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-indigo-600/30 border border-indigo-400/40 flex items-center justify-center font-bold text-indigo-300 text-xs">
                                {(s.name || 'S').charAt(0)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-200 text-xs">{s.name}</div>
                                <div className="text-[10px] text-slate-500">{s.id}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3.5 text-slate-300 text-xs font-sans">{s.batch}</td>
                          <td className="py-3 px-3.5 text-center font-black text-white text-xs">{s.totalGames}</td>
                          <td className="py-3 px-3.5 text-center text-slate-300 text-xs">
                            <span className="text-emerald-400 font-bold">{s.botWins}W</span> / {s.botGames - s.botWins}L
                          </td>
                          <td className="py-3 px-3.5 text-center text-slate-300 text-xs">
                            <span className="text-emerald-400 font-bold">{s.pvpWins}W</span> / {s.pvpGames - s.pvpWins}L
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${winRate >= 50 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}`}>
                              {winRate}%
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-slate-400 text-xs">{s.lastDate ? formatDateTime(s.lastDate) : '--'}</td>
                          <td className="py-3 px-3.5 text-right">
                            <button type="button" onClick={() => inspectStudentGames(s.id)} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1 rounded-lg text-xs transition">
                              View Games ➔
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: ALL MATCHES */}
        {view === 'all-games' && (
          <div id="view-all-games" className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="filter-search-input">
                    1. Student Name Search
                  </label>
                  <input
                    id="filter-search-input"
                    type="text"
                    value={filterSearch}
                    onChange={(event) => setFilterSearch(event.target.value)}
                    placeholder="Search name or STU-ID..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500 transition"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="filter-batch-select">
                    2. Batch Filter
                  </label>
                  <select
                    id="filter-batch-select"
                    value={filterBatch}
                    onChange={(event) => setFilterBatch(event.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 transition"
                  >
                    <option value="all">All Batches</option>
                    {batches.map((b) => (
                      <option key={b.name} value={b.name}>{b.name} ({b.mode || 'Online'})</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5" htmlFor="filter-date-from">
                    3. Date Range Filter
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="filter-date-from"
                      type="date"
                      value={filterDateFrom}
                      onChange={(event) => setFilterDateFrom(event.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 font-mono outline-none focus:border-indigo-500 transition"
                    />
                    <input
                      id="filter-date-to"
                      type="date"
                      value={filterDateTo}
                      onChange={(event) => setFilterDateTo(event.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 font-mono outline-none focus:border-indigo-500 transition"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 flex items-center gap-2">
                  <select
                    id="filter-category-select"
                    value={filterCategory}
                    onChange={(event) => setFilterCategory(event.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 transition font-bold"
                  >
                    <option value="all">All</option>
                    <option value="bot">Bots</option>
                    <option value="pvp">PvP</option>
                  </select>
                  <button type="button" onClick={clearAllFilters} className="bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/40 text-rose-300 font-bold px-3 py-2 rounded-xl text-xs transition">
                    Clear
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-sm">📜</span>
                  <h3 className="text-sm font-extrabold text-white">Complete Game Records</h3>
                  <span id="filtered-games-count" className="text-[10px] bg-slate-950 text-indigo-400 border border-slate-800 px-2.5 py-0.5 rounded-full font-mono font-bold">
                    {filteredGames.length} Matches
                  </span>
                </div>
                <button type="button" onClick={() => fetchAllGamesTable()} className="text-xs text-indigo-400 hover:text-indigo-300 font-bold transition flex items-center gap-1">
                  🔄 Refresh
                </button>
              </div>

              <div className="overflow-x-auto max-h-[540px]">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 bg-slate-950/80 sticky top-0 font-bold border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">White (Player)</th>
                      <th className="py-2.5 px-3">Black (Opponent)</th>
                      <th className="py-2.5 px-3">Result</th>
                      <th className="py-2.5 px-3">Total Moves</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="all-games-tbody" className="divide-y divide-slate-800/60 font-mono">
                    {gamesLoading ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-500">Loading game history...</td></tr>
                    ) : filteredGames.length === 0 ? (
                      <tr><td colSpan={6} className="py-10 text-center text-slate-500">No match records found for the selected batch and filters.</td></tr>
                    ) : filteredGames.map((g) => {
                      const isBot = g.id && String(g.id).startsWith('bot_')
                      const totalMoves = countPgnMoves(g.pgn)
                      let resBadge = <span className="text-slate-400 font-bold">1/2-1/2</span>
                      if (g.result === '1-0') resBadge = <span className="text-emerald-400 font-bold">1-0 (White)</span>
                      else if (g.result === '0-1') resBadge = <span className="text-rose-400 font-bold">0-1 (Black)</span>
                      else if (g.result === '*' || g.status === 'in_progress') resBadge = <span className="text-amber-400 font-bold animate-pulse">In Progress ⚡</span>
                      return (
                        <tr key={g.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-2.5 px-3 text-slate-400">{formatDateTime(g.created_at)}</td>
                          <td className="py-2.5 px-3 text-slate-200 font-bold">
                            {g.white_name} <span className="text-[10px] text-slate-500">({g.white_id})</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-200 font-bold">
                            {g.black_name} <span className="text-[10px] text-slate-500">({g.black_id})</span>
                          </td>
                          <td className="py-2.5 px-3">
                            {resBadge} <span className="text-[10px] text-slate-500">({g.result_reason || 'End'})</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-400">
                            {totalMoves} moves{' '}
                            {isBot
                              ? <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">Bot</span>
                              : <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">Online PvP</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button type="button" onClick={() => loadCoachReview(g.id, 'all-games')} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold px-3 py-1 rounded-lg text-xs transition">
                              Review ➔
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: LIVE ARENA */}
        {view === 'live-arena' && (
          <div id="view-live-arena" className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping"></span>
                  <div>
                    <h3 className="text-sm font-extrabold text-white">Live Matches In Progress</h3>
                    <p className="text-[11px] text-slate-400">Spectate active games, or conclude abandoned games with desired rulings.</p>
                  </div>
                </div>
                <button type="button" onClick={() => fetchAllGamesTable()} className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-bold transition">
                  🔄 Refresh Arena
                </button>
              </div>

              <div id="live-arena-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {liveGames.length === 0 ? (
                  <div className="col-span-full py-12 text-center text-slate-500">No active student matches in progress.</div>
                ) : liveGames.map((g) => {
                  const totalMoves = countPgnMoves(g.pgn)
                  const isBot = g.id && String(g.id).startsWith('bot_')
                  return (
                    <div key={g.id} className="bg-slate-950 border border-slate-800 rounded-3xl p-4 shadow-xl flex flex-col justify-between space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                        <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
                          <span>{isBot ? 'Bot Challenge' : 'PvP Live'}</span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{totalMoves} moves</span>
                      </div>

                      <div className="flex items-center justify-between text-xs px-1">
                        <div className="font-bold text-white truncate max-w-[110px]">♔ {g.white_name}</div>
                        <div className="font-bold text-slate-400">vs</div>
                        <div className="font-bold text-white truncate max-w-[110px]">♚ {g.black_name}</div>
                      </div>

                      <div className="w-full flex justify-center py-1">
                        <div className="w-44 h-44 rounded-xl overflow-hidden border border-slate-800 shadow-inner">
                          <ChessBoard fen={g.fen || 'start'} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button type="button" onClick={() => loadCoachReview(g.id, 'live-arena')} className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-xl text-xs transition">
                          Inspect Live ➔
                        </button>
                        <button type="button" onClick={() => setEndMatchFor(g.id)} className="bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 font-bold py-2 rounded-xl text-xs transition">
                          End Match ⚙️
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: EMBEDDED REVIEW */}
        {view === 'review' && review && (
          <div id="coach-review-screen" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 px-5 py-3 rounded-2xl shadow">
              <div className="flex items-center gap-3">
                <button type="button" onClick={closeReviewModal} className="bg-amber-400 hover:bg-amber-300 text-blue-950 font-black px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition active:scale-95">
                  ❮ Close Review
                </button>
                <div>
                  <h3 id="review-match-title" className="text-sm font-extrabold text-white leading-tight">
                    {`${review.whiteName} vs ${review.blackName} (${review.result || '*'})`}
                  </h3>
                  <p id="review-match-meta" className="text-[11px] text-slate-400">
                    {`${review.resultReason || (review.status === 'in_progress' ? 'Live in Progress' : 'Finished')} • ${review.timeControl ? review.timeControl / 60 + 'm' : 'Untimed'}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {review.status === 'in_progress' && (
                  <button
                    type="button"
                    id="in-review-end-btn"
                    onClick={() => setEndMatchFor(review.gameId)}
                    className="bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 border border-rose-500/50 font-bold px-3 py-1.5 rounded-xl text-xs transition"
                  >
                    ⚙️ Conclude Match (Coach)
                  </button>
                )}
                <span
                  id="review-status-badge"
                  className={
                    review.status === 'in_progress'
                      ? 'px-3 py-1 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold text-emerald-400'
                      : 'px-3 py-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono font-bold text-amber-300'
                  }
                >
                  {review.status === 'in_progress' ? 'Live Spectate' : 'Concluded'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 flex flex-col items-center w-full space-y-3">
                <div className="board-coord-container">
                  <div id="review-rank-labels" className="board-rank-labels">
                    <span>8</span><span>7</span><span>6</span><span>5</span><span>4</span><span>3</span><span>2</span><span>1</span>
                  </div>
                  <div id="review-board" className="board-box rounded-xl overflow-hidden border border-slate-700/60 shadow-inner">
                    <ChessBoard fen={review.currentFen} orientation={review.orientation} />
                  </div>
                  <div id="review-file-labels" className="board-file-labels">
                    <span>a</span><span>b</span><span>c</span><span>d</span><span>e</span><span>f</span><span>g</span><span>h</span>
                  </div>
                </div>

                <div className="w-full max-w-[540px] grid grid-cols-5 gap-2">
                  <button type="button" onClick={() => jumpReviewMove(0)} className="bg-slate-900 border border-slate-800 text-slate-300 py-2.5 rounded-xl text-xs font-bold transition">|❮</button>
                  <button type="button" onClick={() => stepReviewMove(-1)} className="bg-slate-900 border border-slate-800 text-slate-300 py-2.5 rounded-xl text-xs font-bold transition">❮</button>
                  <button type="button" onClick={() => stepReviewMove(1)} className="bg-slate-900 border border-slate-800 text-slate-300 py-2.5 rounded-xl text-xs font-bold transition">❯</button>
                  <button type="button" onClick={() => jumpReviewMove(review.movesList.length)} className="bg-slate-900 border border-slate-800 text-slate-300 py-2.5 rounded-xl text-xs font-bold transition">❯|</button>
                  <button type="button" onClick={flipReviewBoard} className="bg-slate-900 border border-slate-800 text-amber-400 py-2.5 rounded-xl text-xs font-bold transition">🔄 Flip</button>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-3xl p-4 shadow-xl flex flex-col h-[520px]">
                <h4 className="text-xs font-extrabold uppercase text-slate-400 mb-2 border-b border-slate-800 pb-2">Annotated Move History</h4>
                <div id="review-moves-container" className="flex-1 overflow-y-auto pr-1 space-y-1 font-mono text-xs">
                  <div className="grid grid-cols-12 gap-1 text-slate-300">
                    {review.movesList.reduce((acc, _move, i) => {
                      if (i % 2 === 0) {
                        const wMove = review.movesList[i]
                        const bMove = review.movesList[i + 1]
                        acc.push(
                          <Fragment key={i}>
                            <span className="col-span-2 text-slate-500 font-bold text-right">{i / 2 + 1}.</span>
                            <span
                              onClick={() => jumpReviewMove(i + 1)}
                              className={`col-span-5 px-1.5 py-0.5 rounded cursor-pointer hover:bg-indigo-600/30 ${review.currentMoveIdx === i + 1 ? 'bg-indigo-600 font-bold text-white' : ''}`}
                            >
                              {wMove.san}
                            </span>
                            {bMove ? (
                              <span
                                onClick={() => jumpReviewMove(i + 2)}
                                className={`col-span-5 px-1.5 py-0.5 rounded cursor-pointer hover:bg-indigo-600/30 ${review.currentMoveIdx === i + 2 ? 'bg-indigo-600 font-bold text-white' : ''}`}
                              >
                                {bMove.san}
                              </span>
                            ) : (
                              <span className="col-span-5"></span>
                            )}
                          </Fragment>,
                        )
                      }
                      return acc
                    }, [])}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: CONCLUDE MATCH */}
      {endMatchFor && (
        <div id="end-match-modal" className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 w-full max-w-sm rounded-3xl p-6 shadow-2xl text-center relative">
            <div className="w-14 h-14 bg-rose-500/20 text-rose-400 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-3 border border-rose-500/40">
              ⚙️
            </div>
            <h3 className="text-base font-extrabold text-white mb-1">Conclude Match</h3>
            <p className="text-xs text-slate-400 mb-5">Select official outcome for this discontinued or ongoing match:</p>

            <div className="grid grid-cols-1 gap-2.5 text-xs font-bold">
              <button type="button" onClick={() => confirmConcludeMatch('1/2-1/2', 'Coach Decision - Draw')} className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl transition">
                🤝 Declare Draw (1/2-1/2)
              </button>
              <button type="button" onClick={() => confirmConcludeMatch('1-0', 'Coach Decision - White Win')} className="w-full py-2.5 bg-emerald-600/30 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 rounded-xl transition">
                ♔ Award Win to White (1-0)
              </button>
              <button type="button" onClick={() => confirmConcludeMatch('0-1', 'Coach Decision - Black Win')} className="w-full py-2.5 bg-indigo-600/30 hover:bg-indigo-600/40 text-indigo-300 border border-indigo-500/40 rounded-xl transition">
                ♚ Award Win to Black (0-1)
              </button>
              <button type="button" onClick={() => confirmConcludeMatch('*', 'Aborted by Coach')} className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl shadow transition">
                ⛔ Abort &amp; Cancel Match
              </button>
            </div>

            <button type="button" onClick={() => setEndMatchFor(null)} className="mt-4 text-xs text-slate-400 hover:text-slate-200 transition font-semibold">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* MODAL: CREATE PAIRINGS */}
      {pairingsOpen && (
        <div id="pairings-modal" className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white text-slate-900 w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Create Pairings</h3>
                <p className="text-[11px] text-slate-500">Showing active students only.</p>
              </div>
              <button type="button" onClick={() => setPairingsOpen(false)} className="text-slate-400 hover:text-slate-700 font-bold text-xl leading-none px-1">✕</button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-700">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="font-bold text-slate-700 text-xs w-44">Time Control (in Min)</label>
                <div className="flex flex-1 max-w-md">
                  {TIME_MIN_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${timeMinChoice === val ? 'active' : ''}`}
                      onClick={() => setTimeMinChoice(val)}
                    >
                      {val === 'custom' ? 'Custom' : val}
                    </button>
                  ))}
                </div>
              </div>
              {timeMinChoice === 'custom' && (
                <div className="flex justify-end">
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={customMin}
                    onChange={(event) => setCustomMin(event.target.value)}
                    placeholder="Enter custom mins..."
                    className="w-48 p-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="font-bold text-slate-700 text-xs w-44">Time Increment (in Sec)</label>
                <div className="flex flex-1 max-w-md">
                  {TIME_INC_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${timeIncChoice === val ? 'active' : ''}`}
                      onClick={() => setTimeIncChoice(val)}
                    >
                      {val === 'custom' ? 'Custom' : val}
                    </button>
                  ))}
                </div>
              </div>
              {timeIncChoice === 'custom' && (
                <div className="flex justify-end">
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={customInc}
                    onChange={(event) => setCustomInc(event.target.value)}
                    placeholder="Enter custom inc (sec)..."
                    className="w-48 p-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              )}

              <div className="flex items-center gap-12 pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700 select-none">
                  <input type="checkbox" checked={allowResign} onChange={(event) => setAllowResign(event.target.checked)} className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-0" />
                  <span>Allow Resign</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700 select-none">
                  <input type="checkbox" checked={allowDraw} onChange={(event) => setAllowDraw(event.target.checked)} className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-0" />
                  <span>Allow Draw</span>
                </label>
              </div>

              <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <span>▼</span> Initial Position
                  </span>
                  <button type="button" onClick={() => setSetupFenOpen((open) => !open)} className="border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
                    <span>☵</span> Setup Position (FEN)
                  </button>
                </div>

                {setupFenOpen && (
                  <div>
                    <input
                      type="text"
                      value={initialFen}
                      onChange={(event) => setInitialFen(event.target.value)}
                      placeholder="Paste FEN position string here..."
                      className="w-full p-2.5 border border-slate-300 rounded-lg text-xs font-mono bg-white text-slate-800"
                    />
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <div className="w-28 h-28 rounded-lg overflow-hidden border border-slate-300 shadow-sm">
                    <ChessBoard fen={previewFen} />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <p className="font-bold text-slate-700">Standard Starting Board</p>
                    <p>All pairings generated will start with this exact board position.</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-12 gap-3 font-bold text-slate-800 text-xs border-b border-slate-100 pb-2">
                  <div className="col-span-5">White</div>
                  <div className="col-span-5">Black</div>
                  <div className="col-span-2 text-right">Actions</div>
                </div>

                <div id="pairings-rows-container" className="space-y-2.5">
                  {pairingRows.map((row) => (
                    <div key={row.id} className="grid grid-cols-12 gap-3 items-center pairing-row">
                      <div className="col-span-5">
                        <select
                          value={row.whiteId}
                          onChange={(event) => updatePairingRow(row.id, 'whiteId', event.target.value)}
                          className="w-full border border-slate-300 rounded-lg p-2 text-xs font-semibold text-slate-800 outline-none"
                        >
                          <option value="">Select a Player</option>
                          {students.map((s) => (
                            <option key={s.id} value={s.id}>{`${s.name} (${s.id})`}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-5">
                        <select
                          value={row.blackId}
                          onChange={(event) => updatePairingRow(row.id, 'blackId', event.target.value)}
                          className="w-full border border-slate-300 rounded-lg p-2 text-xs font-semibold text-slate-800 outline-none"
                        >
                          <option value="">Select a Player</option>
                          {students.map((s) => (
                            <option key={s.id} value={s.id}>{`${s.name} (${s.id})`}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2 text-right">
                        <button type="button" onClick={() => removePairingRow(row.id)} className="text-indigo-600 hover:text-indigo-800 font-bold text-xs">
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <button type="button" onClick={addPairingRow} className="w-full py-2.5 border border-indigo-500/40 text-indigo-600 hover:bg-indigo-50 font-bold rounded-xl text-xs transition flex items-center justify-center gap-1.5">
                  <span>+</span> Add Pairing
                </button>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-3">
              <button type="button" onClick={() => setPairingsOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs transition">
                Cancel
              </button>
              <button type="button" onClick={executeStartGames} className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-md transition active:scale-95">
                Start Games
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
