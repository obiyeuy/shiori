import { directionDelta, type Direction } from './kit';

/** Original levels in the common text format: # wall, . goal, $ box, * box on goal, @ player, + player on goal. */
export const sokobanLevels: { name: string; rows: string[] }[] = [
  { name: '起步', rows: ['########', '#      #', '# @$  .#', '#  $  .#', '#      #', '########'] },
  {
    name: '三角',
    rows: ['  ####', '###  #', '#  $ #', '# #. ##', '# .$  #', '#  .$ #', '### @ #', '  #####']
  },
  { name: '错位', rows: ['#######', '#.  # #', '# $   #', '# # $ #', '#   #.#', '#  @  #', '#######'] },
  { name: '绕行', rows: ['#######', '#.    #', '# #$# #', '#  @  #', '# #$# #', '#    .#', '#######'] },
  { name: '入库', rows: ['########', '#      #', '# $$$  #', '#   #  #', '#...#@ #', '########'] },
  {
    name: '双室',
    rows: [' ########', ' #   #  #', ' # $ $  #', '##.#.#$ #', '#  .    #', '#   @   #', '#########']
  },
  { name: '长廊', rows: ['#########', '#.  #   #', '#.$ $ $ #', '#.      #', '#### @ ##', '   #####'] },
  { name: '停车', rows: ['#######', '#.    #', '#.##$ #', '#. $  #', '# ##$ #', '#   @ #', '#######'] },
  {
    name: '十字',
    rows: [' #######', '##  .  ##', '#  $#$  #', '# .   . #', '#  $#$  #', '##  .  ##', ' #  @  #', ' #######']
  },
  {
    name: '角落',
    rows: ['########', '#..    #', '#..$$  #', '###  $ #', '  # $  #', '  #  @##', '  #####']
  }
];

export type SokobanState = {
  width: number;
  height: number;
  walls: boolean[];
  goals: boolean[];
  /** Cells inside the walls, used to draw the floor. */
  floor: boolean[];
  /** Sorted box positions. */
  boxes: number[];
  player: number;
  moves: number;
  pushes: number;
  status: 'playing' | 'won';
};

export function parseSokoban(rows: string[]): SokobanState {
  const width = Math.max(...rows.map((row) => row.length));
  const height = rows.length;
  const size = width * height;
  const walls = Array(size).fill(false);
  const goals = Array(size).fill(false);
  const boxes: number[] = [];
  let player = -1;
  rows.forEach((row, y) =>
    [...row.padEnd(width)].forEach((cell, x) => {
      const index = y * width + x;
      if (cell === '#') walls[index] = true;
      if (cell === '.' || cell === '*' || cell === '+') goals[index] = true;
      if (cell === '$' || cell === '*') boxes.push(index);
      if (cell === '@' || cell === '+') player = index;
    })
  );
  const floor = Array(size).fill(false);
  const stack = [player];
  while (stack.length) {
    const index = stack.pop()!;
    if (index < 0 || floor[index] || walls[index]) continue;
    floor[index] = true;
    const x = index % width;
    if (x > 0) stack.push(index - 1);
    if (x < width - 1) stack.push(index + 1);
    if (index >= width) stack.push(index - width);
    if (index < size - width) stack.push(index + width);
  }
  return {
    width,
    height,
    walls,
    goals,
    floor,
    boxes: boxes.sort((a, b) => a - b),
    player,
    moves: 0,
    pushes: 0,
    status: 'playing'
  };
}

/** The cell one step from `index`, or -1 off the board. */
export function stepFrom(state: Pick<SokobanState, 'width' | 'height'>, index: number, direction: Direction) {
  const { x: dx, y: dy } = directionDelta[direction];
  const x = (index % state.width) + dx;
  const y = Math.floor(index / state.width) + dy;
  return x < 0 || y < 0 || x >= state.width || y >= state.height ? -1 : y * state.width + x;
}

export function sokobanSolved(state: Pick<SokobanState, 'boxes' | 'goals'>) {
  return state.boxes.every((box) => state.goals[box]);
}

export function moveSokoban(state: SokobanState, direction: Direction): SokobanState {
  if (state.status === 'won') return state;
  const target = stepFrom(state, state.player, direction);
  if (target < 0 || state.walls[target]) return state;
  const boxIndex = state.boxes.indexOf(target);
  if (boxIndex < 0) return { ...state, player: target, moves: state.moves + 1 };
  const beyond = stepFrom(state, target, direction);
  if (beyond < 0 || state.walls[beyond] || state.boxes.includes(beyond)) return state;
  const boxes = state.boxes.slice();
  boxes[boxIndex] = beyond;
  boxes.sort((a, b) => a - b);
  const next = { ...state, boxes, player: target, moves: state.moves + 1, pushes: state.pushes + 1 };
  return { ...next, status: sokobanSolved(next) ? 'won' : 'playing' };
}
