export const BREAKOUT_WIDTH = 480;
export const BREAKOUT_HEIGHT = 360;
export const PADDLE_Y = 332;
export const PADDLE_HEIGHT = 10;
export const BALL_RADIUS = 6;

export type Brick = { x: number; y: number; w: number; h: number; hp: number; max: number };
export type BreakoutState = {
  status: 'ready' | 'serve' | 'running' | 'cleared' | 'over';
  level: number;
  lives: number;
  score: number;
  /** Paddle centre. */
  paddle: number;
  paddleWidth: number;
  ball: { x: number; y: number; vx: number; vy: number };
  speed: number;
  bricks: Brick[];
};

/** Rows of ten: "." empty, digits are hit points. Levels repeat with a faster ball. */
export const breakoutLevels = [
  ['1111111111', '1111111111', '1111111111', '1111111111', '1111111111'],
  ['....11....', '...1111...', '..112211..', '.11122111.', '1111111111', '..11..11..'],
  ['2.2.2.2.2.', '.1.1.1.1.1', '2.2.2.2.2.', '.1.1.1.1.1', '2222222222'],
  ['2222222222', '2........2', '2.111111.2', '2.1.22.1.2', '2.111111.2', '2222222222'],
  ['11......11', '2211..1122', '.22111122.', '..222222..', '1..1111..1', '11......11']
];

const MARGIN = 16;
const GAP = 4;
const TOP = 44;
const BRICK_HEIGHT = 16;
const MAX_ANGLE = (62 * Math.PI) / 180;

export function buildBricks(level: number): Brick[] {
  const rows = breakoutLevels[(level - 1) % breakoutLevels.length];
  const width = (BREAKOUT_WIDTH - MARGIN * 2 - GAP * 9) / 10;
  const bricks: Brick[] = [];
  rows.forEach((row, rowIndex) => {
    [...row].forEach((cell, column) => {
      const hp = Number(cell);
      if (!hp) return;
      bricks.push({
        x: MARGIN + column * (width + GAP),
        y: TOP + rowIndex * (BRICK_HEIGHT + GAP),
        w: width,
        h: BRICK_HEIGHT,
        hp,
        max: hp
      });
    });
  });
  return bricks;
}

function levelSpeed(level: number) {
  return Math.min(470, 290 + (level - 1) * 28);
}

function attached(paddle: number) {
  return { x: paddle, y: PADDLE_Y - BALL_RADIUS - 1, vx: 0, vy: 0 };
}

export function createBreakout(level = 1): BreakoutState {
  const paddle = BREAKOUT_WIDTH / 2;
  return {
    status: 'ready',
    level,
    lives: 3,
    score: 0,
    paddle,
    paddleWidth: 78,
    ball: attached(paddle),
    speed: levelSpeed(level),
    bricks: buildBricks(level)
  };
}

export function movePaddle(state: BreakoutState, center: number): BreakoutState {
  if (state.status === 'over' || state.status === 'cleared') return state;
  const half = state.paddleWidth / 2;
  const paddle = Math.min(BREAKOUT_WIDTH - half, Math.max(half, center));
  const waiting = state.status === 'ready' || state.status === 'serve';
  return { ...state, paddle, ball: waiting ? attached(paddle) : state.ball };
}

export function launchBall(state: BreakoutState, random: () => number = Math.random): BreakoutState {
  if (state.status !== 'ready' && state.status !== 'serve') return state;
  const angle = (random() * 2 - 1) * (Math.PI / 6);
  return {
    ...state,
    status: 'running',
    ball: { ...state.ball, vx: Math.sin(angle) * state.speed, vy: -Math.cos(angle) * state.speed }
  };
}

export function nextBreakoutLevel(state: BreakoutState): BreakoutState {
  if (state.status !== 'cleared') return state;
  const level = state.level + 1;
  const paddle = BREAKOUT_WIDTH / 2;
  return {
    ...state,
    status: 'serve',
    level,
    paddle,
    ball: attached(paddle),
    speed: levelSpeed(level),
    bricks: buildBricks(level)
  };
}

export function stepBreakout(state: BreakoutState, elapsed: number): BreakoutState {
  if (state.status !== 'running') return state;
  const dt = Math.min(0.05, Math.max(0, elapsed));
  let { x, y, vx, vy } = state.ball;
  let speed = state.speed;
  let bricks = state.bricks;
  let score = state.score;
  const steps = Math.max(1, Math.ceil((speed * dt) / (BALL_RADIUS * 0.7)));
  const r = BALL_RADIUS;
  for (let step = 0; step < steps; step += 1) {
    const previousY = y;
    x += (vx * dt) / steps;
    y += (vy * dt) / steps;
    if (x - r < 0) {
      x = r;
      vx = Math.abs(vx);
    } else if (x + r > BREAKOUT_WIDTH) {
      x = BREAKOUT_WIDTH - r;
      vx = -Math.abs(vx);
    }
    if (y - r < 0) {
      y = r;
      vy = Math.abs(vy);
    }
    const half = state.paddleWidth / 2;
    if (
      vy > 0 &&
      y + r >= PADDLE_Y &&
      previousY + r <= PADDLE_Y + PADDLE_HEIGHT * 0.6 &&
      Math.abs(x - state.paddle) <= half + r
    ) {
      const offset = Math.max(-1, Math.min(1, (x - state.paddle) / half));
      vx = Math.sin(offset * MAX_ANGLE) * speed;
      vy = -Math.cos(offset * MAX_ANGLE) * speed;
      y = PADDLE_Y - r;
    }
    const hitIndex = bricks.findIndex((brick) => {
      const nearestX = Math.max(brick.x, Math.min(x, brick.x + brick.w));
      const nearestY = Math.max(brick.y, Math.min(y, brick.y + brick.h));
      return (x - nearestX) ** 2 + (y - nearestY) ** 2 < r * r;
    });
    if (hitIndex >= 0) {
      const brick = bricks[hitIndex];
      const overlapX = Math.min(x + r - brick.x, brick.x + brick.w - (x - r));
      const overlapY = Math.min(y + r - brick.y, brick.y + brick.h - (y - r));
      if (overlapX < overlapY) {
        vx = x < brick.x + brick.w / 2 ? -Math.abs(vx) : Math.abs(vx);
        x = vx < 0 ? brick.x - r : brick.x + brick.w + r;
      } else {
        vy = y < brick.y + brick.h / 2 ? -Math.abs(vy) : Math.abs(vy);
        y = vy < 0 ? brick.y - r : brick.y + brick.h + r;
      }
      bricks = bricks.slice();
      if (brick.hp > 1) bricks[hitIndex] = { ...brick, hp: brick.hp - 1 };
      else bricks.splice(hitIndex, 1);
      score += 10;
      const faster = Math.min(levelSpeed(state.level) + 140, speed + 2.5);
      vx *= faster / speed;
      vy *= faster / speed;
      speed = faster;
      if (!bricks.length) return { ...state, status: 'cleared', bricks, score, speed, ball: { x, y, vx: 0, vy: 0 } };
    }
    if (y - r > BREAKOUT_HEIGHT) {
      const lives = state.lives - 1;
      return {
        ...state,
        lives,
        score,
        bricks,
        speed: levelSpeed(state.level),
        status: lives > 0 ? 'serve' : 'over',
        ball: attached(state.paddle)
      };
    }
  }
  return { ...state, ball: { x, y, vx, vy }, speed, bricks, score };
}
