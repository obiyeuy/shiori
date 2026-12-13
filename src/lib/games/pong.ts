export const PONG_WIDTH = 480;
export const PONG_HEIGHT = 300;
export const PONG_PADDLE = 56;
export const PONG_BALL = 6;
export const PONG_TARGET = 7;
export const PLAYER_X = 20;
export const AI_X = PONG_WIDTH - 20;
const PADDLE_HALF_WIDTH = 4;
const MAX_ANGLE = (55 * Math.PI) / 180;

export type PongLevel = 'easy' | 'normal' | 'hard';
export const pongLevels: Record<PongLevel, { label: string; speed: number; error: number }> = {
  easy: { label: '轻松', speed: 185, error: 30 },
  normal: { label: '普通', speed: 255, error: 16 },
  hard: { label: '高手', speed: 340, error: 5 }
};

export type PongState = {
  status: 'ready' | 'serve' | 'running' | 'over';
  player: number;
  ai: number;
  ball: { x: number; y: number; vx: number; vy: number };
  speed: number;
  score: { player: number; ai: number };
  /** Seconds until the next serve. */
  serveTimer: number;
  /** +1 serves toward the computer, -1 toward the player. */
  serveTo: 1 | -1;
  /** Where the computer is aiming its paddle relative to the ball. */
  aim: number;
  winner: '' | 'player' | 'ai';
};

const START_SPEED = 260;
const centre = () => ({ x: PONG_WIDTH / 2, y: PONG_HEIGHT / 2, vx: 0, vy: 0 });

export function createPong(): PongState {
  return {
    status: 'ready',
    player: PONG_HEIGHT / 2,
    ai: PONG_HEIGHT / 2,
    ball: centre(),
    speed: START_SPEED,
    score: { player: 0, ai: 0 },
    serveTimer: 0,
    serveTo: 1,
    aim: 0,
    winner: ''
  };
}

function serve(state: PongState, random: () => number): PongState {
  const angle = (random() * 2 - 1) * (Math.PI / 7);
  return {
    ...state,
    status: 'running',
    speed: START_SPEED,
    ball: {
      ...centre(),
      vx: Math.cos(angle) * START_SPEED * state.serveTo,
      vy: Math.sin(angle) * START_SPEED
    }
  };
}

export function startPong(state: PongState, random: () => number = Math.random): PongState {
  return state.status === 'ready' ? serve(state, random) : state;
}

const clampPaddle = (value: number) => Math.min(PONG_HEIGHT - PONG_PADDLE / 2, Math.max(PONG_PADDLE / 2, value));

export function movePlayer(state: PongState, center: number): PongState {
  return state.status === 'over' ? state : { ...state, player: clampPaddle(center) };
}

export type PongInput = { axis: -1 | 0 | 1 };

export function stepPong(
  state: PongState,
  elapsed: number,
  input: PongInput,
  level: PongLevel = 'normal',
  random: () => number = Math.random
): PongState {
  if (state.status === 'over' || state.status === 'ready') return state;
  const dt = Math.min(0.05, Math.max(0, elapsed));
  const player = clampPaddle(state.player + input.axis * 380 * dt);
  const cpu = pongLevels[level] ?? pongLevels.normal;
  if (state.status === 'serve') {
    const serveTimer = state.serveTimer - dt;
    const settled = { ...state, player, serveTimer, ai: approach(state.ai, PONG_HEIGHT / 2, cpu.speed * dt) };
    return serveTimer <= 0 ? serve(settled, random) : settled;
  }
  let { x, y, vx, vy } = state.ball;
  let speed = state.speed;
  let aim = state.aim;
  const target = vx > 0 ? y + aim : PONG_HEIGHT / 2;
  const aiY = clampPaddle(approach(state.ai, target, cpu.speed * dt));
  const r = PONG_BALL;
  const steps = Math.max(1, Math.ceil((speed * dt) / (r * 0.7)));
  for (let step = 0; step < steps; step += 1) {
    x += (vx * dt) / steps;
    y += (vy * dt) / steps;
    if (y - r < 0) {
      y = r;
      vy = Math.abs(vy);
    } else if (y + r > PONG_HEIGHT) {
      y = PONG_HEIGHT - r;
      vy = -Math.abs(vy);
    }
    const hitsPlayer =
      vx < 0 &&
      x - r <= PLAYER_X + PADDLE_HALF_WIDTH &&
      x - r >= PLAYER_X - PADDLE_HALF_WIDTH - 10 &&
      Math.abs(y - player) <= PONG_PADDLE / 2 + r;
    const hitsAi =
      vx > 0 &&
      x + r >= AI_X - PADDLE_HALF_WIDTH &&
      x + r <= AI_X + PADDLE_HALF_WIDTH + 10 &&
      Math.abs(y - aiY) <= PONG_PADDLE / 2 + r;
    if (hitsPlayer || hitsAi) {
      const paddle = hitsPlayer ? player : aiY;
      const offset = Math.max(-1, Math.min(1, (y - paddle) / (PONG_PADDLE / 2)));
      speed = Math.min(620, speed * 1.07);
      const direction = hitsPlayer ? 1 : -1;
      vx = Math.cos(offset * MAX_ANGLE) * speed * direction;
      vy = Math.sin(offset * MAX_ANGLE) * speed;
      x = hitsPlayer ? PLAYER_X + PADDLE_HALF_WIDTH + r : AI_X - PADDLE_HALF_WIDTH - r;
      if (hitsPlayer) aim = (random() * 2 - 1) * cpu.error;
    }
    if (x + r < 0 || x - r > PONG_WIDTH) {
      const scorer = x - r > PONG_WIDTH ? 'player' : 'ai';
      const score = { ...state.score, [scorer]: state.score[scorer] + 1 };
      const won = score[scorer] >= PONG_TARGET;
      return {
        ...state,
        player,
        ai: aiY,
        score,
        speed: START_SPEED,
        ball: centre(),
        status: won ? 'over' : 'serve',
        serveTimer: 0.9,
        serveTo: scorer === 'player' ? 1 : -1,
        aim: 0,
        winner: won ? scorer : ''
      };
    }
  }
  return { ...state, player, ai: aiY, ball: { x, y, vx, vy }, speed, aim };
}

function approach(current: number, target: number, maxStep: number) {
  const delta = target - current;
  return Math.abs(delta) <= maxStep ? target : current + Math.sign(delta) * maxStep;
}
