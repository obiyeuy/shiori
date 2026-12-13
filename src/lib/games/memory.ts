import { shuffle } from './kit';

/** Card faces: single characters that read well in LXGW WenKai. */
export const memoryFaces = [
  '日',
  '月',
  '星',
  '云',
  '山',
  '水',
  '风',
  '雨',
  '花',
  '草',
  '竹',
  '梅',
  '兰',
  '菊',
  '茶',
  '书',
  '琴',
  '棋'
];

export type MemoryLevel = 'easy' | 'normal' | 'hard';
export const memoryLevels: Record<MemoryLevel, { label: string; cols: number; pairs: number }> = {
  easy: { label: '简单', cols: 4, pairs: 6 },
  normal: { label: '标准', cols: 4, pairs: 8 },
  hard: { label: '挑战', cols: 6, pairs: 18 }
};

export type MemoryCard = { face: string; matched: boolean };
export type MemoryState = {
  cards: MemoryCard[];
  /** Face-up cards that are not matched yet (at most two). */
  open: number[];
  moves: number;
  matches: number;
  status: 'playing' | 'won';
};

export function createMemory(pairs: number, random: () => number = Math.random): MemoryState {
  const faces = shuffle(memoryFaces, random).slice(0, pairs);
  const cards = shuffle([...faces, ...faces], random).map((face) => ({ face, matched: false }));
  return { cards, open: [], moves: 0, matches: 0, status: 'playing' };
}

/** True while two different cards are face up and waiting to be turned back. */
export function memoryMismatch(state: MemoryState) {
  return state.open.length === 2;
}

export function flipCard(state: MemoryState, index: number): MemoryState {
  const card = state.cards[index];
  if (state.status === 'won' || !card || card.matched || state.open.includes(index) || memoryMismatch(state))
    return state;
  if (!state.open.length) return { ...state, open: [index] };
  const first = state.open[0];
  const moves = state.moves + 1;
  if (state.cards[first].face !== card.face) return { ...state, open: [first, index], moves };
  const cards = state.cards.map((item, position) =>
    position === first || position === index ? { ...item, matched: true } : item
  );
  const matches = state.matches + 1;
  return { ...state, cards, open: [], moves, matches, status: matches * 2 === cards.length ? 'won' : 'playing' };
}

export function settleMemory(state: MemoryState): MemoryState {
  return memoryMismatch(state) ? { ...state, open: [] } : state;
}
