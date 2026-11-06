import { directionDelta, type Direction } from './kit';

export type Cell = { x: number; y: number };
export type SnakeState = {
  cols: number;
  rows: number;
  /** Head first. */
  snake: Cell[];
  direction: Direction;
  /** Up to two turns typed between ticks, applied one per tick. */
  queue: Direction[];
  food: Cell | null;
  wrap: boolean;
  status: 'ready' | 'running' | 'over' | 'won';
  eaten: number;
};

const opposite: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export function placeFood(state: Pick<SnakeState, 'cols' | 'rows' | 'snake'>, random: () => number = Math.random) {
  const taken = new Set(state.snake.map((cell) => cell.y * state.cols + cell.x));
  const free: number[] = [];
  for (let index = 0; index < state.cols * state.rows; index += 1) if (!taken.has(index)) free.push(index);
  if (!free.length) return null;
  const pick = free[Math.floor(random() * free.length)];
  return { x: pick % state.cols, y: Math.floor(pick / state.cols) };
}

export function createSnake(
  { cols = 17, rows = 15, wrap = false }: { cols?: number; rows?: number; wrap?: boolean } = {},
  random: () => number = Math.random
): SnakeState {
  const y = Math.floor(rows / 2);
  const x = Math.floor(cols / 3);
  const snake = [
    { x, y },
    { x: x - 1, y },
    { x: x - 2, y }
  ];
  return {
    cols,
    rows,
    snake,
    direction: 'right',
    queue: [],
    food: placeFood({ cols, rows, snake }, random),
    wrap,
    status: 'ready',
    eaten: 0
  };
}

export function startSnake(state: SnakeState): SnakeState {
  return state.status === 'ready' ? { ...state, status: 'running' } : state;
}

export function turnSnake(state: SnakeState, direction: Direction): SnakeState {
  if (state.status === 'over' || state.status === 'won') return state;
  const last = state.queue.at(-1) ?? state.direction;
  if (direction === opposite[last]) return state;
  const queued = direction !== last && state.queue.length < 2;
  return { ...state, status: 'running', queue: queued ? [...state.queue, direction] : state.queue };
}

export function stepSnake(state: SnakeState, random: () => number = Math.random): SnakeState {
  if (state.status !== 'running') return state;
  const [turn, ...queue] = state.queue;
  const direction = turn ?? state.direction;
  const delta = directionDelta[direction];
  let head = { x: state.snake[0].x + delta.x, y: state.snake[0].y + delta.y };
  if (state.wrap) head = { x: (head.x + state.cols) % state.cols, y: (head.y + state.rows) % state.rows };
  const outside = head.x < 0 || head.y < 0 || head.x >= state.cols || head.y >= state.rows;
  const grow = !!state.food && head.x === state.food.x && head.y === state.food.y;
  // The tail leaves its cell on this tick unless the snake grows, so moving into it is allowed.
  const body = grow ? state.snake : state.snake.slice(0, -1);
  if (outside || body.some((cell) => cell.x === head.x && cell.y === head.y))
    return { ...state, direction, queue, status: 'over' };
  const snake = [head, ...body];
  if (!grow) return { ...state, snake, direction, queue };
  const food = placeFood({ cols: state.cols, rows: state.rows, snake }, random);
  return { ...state, snake, direction, queue, food, eaten: state.eaten + 1, status: food ? 'running' : 'won' };
}

/** Milliseconds between ticks; the snake speeds up as it eats. */
export function snakeInterval(eaten: number) {
  return Math.max(62, 150 - eaten * 3);
}
