import { describe, expect, it } from 'vitest';
import {
  BLOCKS_COLS,
  BLOCKS_ROWS,
  LOCK_DELAY,
  LOCK_RESETS,
  advanceBlocks,
  createBlocks,
  dropDistance,
  gravityInterval,
  hardDropBlocks,
  holdBlocks,
  pieceCells,
  rotateBlocks,
  shapeCells,
  shiftBlocks,
  softDropBlocks,
  startBlocks,
  type BlocksState,
  type PieceType
} from '../../src/lib/games/blocks';
import { seededRandom } from '../helpers/seeded-random';

const withPiece = (type: PieceType, patch: Partial<BlocksState> = {}): BlocksState => {
  const game = startBlocks(createBlocks(seededRandom(3)));
  return { ...game, piece: { type, rotation: 0, x: 3, y: 0 }, ...patch };
};
/** An O piece resting on the floor of an empty well. */
const landed = () => withPiece('O', { piece: { type: 'O', rotation: 0, x: 4, y: BLOCKS_ROWS - 2 } });
const filled = (game: BlocksState) => game.board.filter(Boolean).length;

describe('falling blocks rules', () => {
  it('deals every piece once per bag of seven', () => {
    const game = createBlocks(seededRandom(7));
    expect(new Set([game.piece.type, ...game.queue.slice(0, 6)]).size).toBe(7);
    expect(game.status).toBe('ready');
    expect(advanceBlocks(game, 1000)).toBe(game);
  });

  it('rotates clockwise and kicks away from walls', () => {
    expect(shapeCells('T', 1)).toEqual(
      expect.arrayContaining([
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 1, y: 2 }
      ])
    );
    const vertical = withPiece('I', { piece: { type: 'I', rotation: 1, x: -2, y: 4 } });
    const kicked = rotateBlocks(vertical);
    expect(kicked.piece.rotation).toBe(2);
    expect(pieceCells(kicked.piece).every((cell) => cell.x >= 0 && cell.x < BLOCKS_COLS)).toBe(true);
  });

  it('stops at walls and scores soft and hard drops', () => {
    let game = withPiece('O');
    for (let step = 0; step < 10; step += 1) game = shiftBlocks(game, -1);
    expect(Math.min(...pieceCells(game.piece).map((cell) => cell.x))).toBe(0);
    expect(softDropBlocks(game).score).toBe(1);
    const distance = dropDistance(game);
    const dropped = hardDropBlocks(game);
    expect(distance).toBe(BLOCKS_ROWS - 2);
    expect(dropped.score).toBe(distance * 2);
    expect(filled(dropped)).toBe(4);
    expect(dropped.piece.y).toBe(0);
  });

  it('falls one row per gravity interval', () => {
    const game = withPiece('T');
    const interval = gravityInterval(1);
    expect(advanceBlocks(game, interval - 1).piece.y).toBe(0);
    const fallen = advanceBlocks(game, interval * 3 + 5);
    expect(fallen.piece.y).toBe(3);
    expect(fallen.fall).toBe(5);
    expect(gravityInterval(10)).toBeLessThan(interval);
  });

  it('waits before locking a landed piece and restarts the wait when it moves', () => {
    let game = advanceBlocks(landed(), LOCK_DELAY - 100);
    expect(filled(game)).toBe(0);
    expect(game.lock).toBe(100);
    game = shiftBlocks(game, -1);
    expect(game.lock).toBe(LOCK_DELAY);
    expect(game.resets).toBe(1);
    expect(filled(advanceBlocks(game, LOCK_DELAY - 1))).toBe(0);
    const locked = advanceBlocks(game, LOCK_DELAY);
    expect(filled(locked)).toBe(4);
    expect(locked.piece.y).toBe(0);
    expect(locked.resets).toBe(0);
  });

  it('stops restarting the wait once the restarts are used up', () => {
    let game = landed();
    for (let move = 0; move < LOCK_RESETS + 10 && filled(game) === 0; move += 1) {
      game = shiftBlocks(game, move % 2 ? 1 : -1);
      game = advanceBlocks(game, LOCK_DELAY / 2);
    }
    expect(filled(game)).toBe(4);
  });

  it('locks at once when soft dropping a landed piece or hard dropping', () => {
    expect(filled(softDropBlocks(landed()))).toBe(4);
    expect(filled(hardDropBlocks(withPiece('T')))).toBe(4);
  });

  it('holds a piece once per turn and swaps it back later', () => {
    const game = withPiece('T', { queue: ['I', 'O', 'S', 'Z', 'J', 'L', 'T'] });
    const held = holdBlocks(game);
    expect(held.hold).toBe('T');
    expect(held.piece.type).toBe('I');
    expect(held.queue[0]).toBe('O');
    expect(holdBlocks(held)).toBe(held);
    const next = hardDropBlocks(held);
    expect(next.held).toBe(false);
    const swapped = holdBlocks(next);
    expect(swapped.piece.type).toBe('T');
    expect(swapped.hold).toBe('O');
    expect(swapped.piece.y).toBe(0);
  });

  it('clears full rows and scores by level', () => {
    const board = Array(BLOCKS_COLS * BLOCKS_ROWS).fill(null);
    for (let x = 0; x < BLOCKS_COLS; x += 1) if (x < 3 || x > 6) board[(BLOCKS_ROWS - 1) * BLOCKS_COLS + x] = 'Z';
    board[(BLOCKS_ROWS - 2) * BLOCKS_COLS] = 'S';
    const game = withPiece('I', { board, level: 2 });
    const cleared = hardDropBlocks(game);
    expect(cleared.lines).toBe(1);
    expect(cleared.cleared).toEqual([BLOCKS_ROWS - 1]);
    expect(cleared.score).toBe(dropDistance(game) * 2 + 100 * 2);
    expect(cleared.board[(BLOCKS_ROWS - 1) * BLOCKS_COLS]).toBe('S');
    expect(filled(cleared)).toBe(1);
  });

  it('ends when a new piece cannot enter the board', () => {
    const board = Array(BLOCKS_COLS * BLOCKS_ROWS).fill(null);
    for (let y = 2; y < BLOCKS_ROWS; y += 1) board[y * BLOCKS_COLS + 4] = 'L';
    const over = hardDropBlocks(withPiece('O', { board, piece: { type: 'O', rotation: 0, x: 4, y: 0 } }));
    expect(over.status).toBe('over');
    expect(shiftBlocks(over, 1)).toBe(over);
    expect(holdBlocks(over)).toBe(over);
  });
});
