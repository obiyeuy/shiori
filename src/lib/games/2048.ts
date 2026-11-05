export type Direction = 'up' | 'down' | 'left' | 'right';
export type Board = number[];

export type MoveResult = {
  board: Board;
  gain: number;
  changed: boolean;
};

export function mergeLine(values: number[]) {
  const compact = values.filter((value) => value !== 0);
  const line: number[] = [];
  let gain = 0;

  for (let index = 0; index < compact.length; index += 1) {
    if (compact[index] === compact[index + 1]) {
      const merged = compact[index] * 2;
      line.push(merged);
      gain += merged;
      index += 1;
    } else {
      line.push(compact[index]);
    }
  }

  while (line.length < 4) line.push(0);
  return {line, gain};
}

export function moveBoard(input: Board, direction: Direction): MoveResult {
  const board = input.slice();
  let gain = 0;

  for (let row = 0; row < 4; row += 1) {
    const indices: number[] = [];
    for (let column = 0; column < 4; column += 1) {
      if (direction === 'left') indices.push(row * 4 + column);
      if (direction === 'right') indices.push(row * 4 + 3 - column);
      if (direction === 'up') indices.push(column * 4 + row);
      if (direction === 'down') indices.push((3 - column) * 4 + row);
    }

    const result = mergeLine(indices.map((index) => input[index]));
    gain += result.gain;
    indices.forEach((index, lineIndex) => {
      board[index] = result.line[lineIndex];
    });
  }

  return {
    board,
    gain,
    changed: board.some((value, index) => value !== input[index]),
  };
}

export function canMove(board: Board) {
  return board.some(
    (value, index) =>
      value === 0 ||
      (index % 4 < 3 && value === board[index + 1]) ||
      (index < 12 && value === board[index + 4]),
  );
}
