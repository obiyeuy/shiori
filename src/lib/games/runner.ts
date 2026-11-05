export type RunnerObstacle = { x: number; width: number; height: number };
export type RunnerState = {
  status: 'ready' | 'running' | 'over';
  width: number;
  playerY: number;
  velocity: number;
  distance: number;
  speed: number;
  obstacles: RunnerObstacle[];
  nextSpawn: number;
};
export function createRunner(width = 720): RunnerState {
  return { status: 'ready', width, playerY: 0, velocity: 0, distance: 0, speed: 260, obstacles: [], nextSpawn: 340 };
}
export function jumpRunner(game: RunnerState): RunnerState {
  if (game.status === 'over' || game.playerY > 0 || game.velocity > 0) return game;
  return { ...game, status: 'running', velocity: 570 };
}
export function stepRunner(game: RunnerState, elapsed: number, random: () => number = Math.random): RunnerState {
  if (game.status !== 'running') return game;
  const dt = Math.min(0.05, Math.max(0, elapsed));
  const speed = Math.min(460, 260 + game.distance / 180);
  const distance = game.distance + speed * dt;
  const playerY = Math.max(0, game.playerY + game.velocity * dt - 800 * dt * dt);
  const velocity = playerY > 0 ? game.velocity - 1600 * dt : 0;
  const obstacles = game.obstacles
    .map((item) => ({ ...item, x: item.x - speed * dt }))
    .filter((item) => item.x + item.width > 0);
  let nextSpawn = game.nextSpawn;
  if (distance >= nextSpawn) {
    obstacles.push({
      x: game.width + 40,
      width: 24 + Math.floor(random() * 12),
      height: 28 + Math.floor(random() * 20)
    });
    nextSpawn = distance + speed * (1.45 + random() * 0.65);
  }
  const hit = obstacles.some((item) => item.x < 108 && item.x + item.width > 78 && playerY < item.height - 6);
  return { ...game, status: hit ? 'over' : 'running', playerY, velocity, distance, speed, obstacles, nextSpawn };
}
