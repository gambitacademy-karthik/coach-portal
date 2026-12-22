import { memo, useMemo } from 'react'
import { PIECE_THEME } from '../lib/supabase.js'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

function parseBoard(fen) {
  const placement = String(fen || '').trim() === '' || String(fen).trim() === 'start'
    ? START_FEN.split(' ')[0]
    : String(fen).trim().split(/\s+/)[0]

  const rows = []
  const rankStrings = placement.split('/')
  for (let r = 0; r < 8; r++) {
    const row = []
    const rankStr = rankStrings[r] || '8'
    for (const ch of rankStr) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) row.push(null)
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b'
        row.push({ color, type: ch.toUpperCase() })
      }
    }
    while (row.length < 8) row.push(null)
    rows.push(row.slice(0, 8))
  }
  return rows
}

/**
 * Lightweight read-only chessboard rendered from a FEN string.
 * Replaces the jQuery chessboard.js instances used by the legacy page.
 */
function ChessBoard({ fen, orientation = 'white', className = '' }) {
  const board = useMemo(() => parseBoard(fen), [fen])

  // Visual rank order: white orientation shows rank 8 first; flipped shows rank 1 first.
  const rankOrder = orientation === 'black' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const fileOrder = orientation === 'black' ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]

  const squares = []
  for (const rankIdx of rankOrder) {
    for (const fileIdx of fileOrder) {
      const piece = board[rankIdx]?.[fileIdx] || null
      // a1 is dark: light squares have odd (file + rank) sum.
      const isLight = (fileIdx + rankIdx) % 2 === 1
      squares.push(
        <div
          key={`${FILES[fileIdx]}${rankIdx + 1}`}
          className={`sg-square ${isLight ? 'sg-square-light' : 'sg-square-dark'}`}
          data-square={`${FILES[fileIdx]}${rankIdx + 1}`}
        >
          {piece && (
            <img
              alt=""
              aria-hidden="true"
              className="sg-piece"
              draggable={false}
              src={PIECE_THEME.replace('{piece}', `${piece.color}${piece.type}`)}
            />
          )}
        </div>,
      )
    }
  }

  return <div className={`sg-board ${className}`.trim()}>{squares}</div>
}

export default memo(ChessBoard)
