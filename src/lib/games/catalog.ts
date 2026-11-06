export type GameCategory = 'arcade' | 'puzzle' | 'board';

export type GameEntry = {
  slug: string;
  title: string;
  english: string;
  category: GameCategory;
  /** Short genre label shown on the card and in the page title. */
  kind: string;
  blurb: string;
  controls: string;
  note: string;
  description: string;
};

export const gameCategories: { id: GameCategory; label: string; english: string; intro: string }[] = [
  { id: 'arcade', label: '街机动作', english: 'ARCADE', intro: '手指快一点，反应再快一点。' },
  { id: 'puzzle', label: '益智解谜', english: 'PUZZLES', intro: '慢慢想，不着急。' },
  { id: 'board', label: '棋盘对弈', english: 'BOARD GAMES', intro: '和电脑下一盘，或和朋友轮流落子。' }
];

const entries: GameEntry[] = [
  {
    slug: 'snake',
    title: '贪吃蛇',
    english: 'Snake',
    category: 'arcade',
    kind: '经典街机',
    blurb: '吃得越多，身体越长，速度也越快。别撞到墙和自己。',
    controls: '方向键 / WASD / 滑动',
    note: '本地最高纪录',
    description: '经典贪吃蛇。方向键、WASD 或滑动屏幕控制方向，吃到果子就会变长。'
  },
  {
    slug: 'blocks',
    title: '落块',
    english: 'Falling Blocks',
    category: 'arcade',
    kind: '方块消行',
    blurb: '旋转、移动、落下。填满一整行，它就会消失。',
    controls: '方向键 / 空格 / 屏幕按键',
    note: '暂存方块 · 最高纪录',
    description: '经典下落方块消行游戏。旋转并摆放七种方块，填满整行即可消除。'
  },
  {
    slug: 'runner',
    title: '逐风',
    english: 'Moonlit Run',
    category: 'arcade',
    kind: '无尽跑酷',
    blurb: '一只小狐狸，一段月光路。起跳，越过下一道障碍。',
    controls: '空格 / ↑ / 轻触跳跃',
    note: '本地最高纪录',
    description: '陪小狐狸跑过一段月光路。空格、方向键或轻触跳跃，越过障碍。'
  },
  {
    slug: 'breakout',
    title: '打砖块',
    english: 'Brick Breaker',
    category: 'arcade',
    kind: '弹球闯关',
    blurb: '用挡板接住小球，把上方的砖墙一块块敲掉。',
    controls: '鼠标或手指拖动 / ← →',
    note: '多个关卡 · 最高纪录',
    description: '经典打砖块。移动挡板反弹小球，击碎所有砖块进入下一关。'
  },
  {
    slug: 'pong',
    title: '乒乓',
    english: 'Paddle Rally',
    category: 'arcade',
    kind: '经典对打',
    blurb: '上下移动球拍，和电脑来回对打，先得 7 分获胜。',
    controls: '鼠标或手指拖动 / ↑ ↓',
    note: '三档电脑',
    description: '经典乒乓对打。上下移动球拍接球，先拿到 7 分的一方获胜。'
  },
  {
    slug: 'whack',
    title: '打地鼠',
    english: 'Pop-up Moles',
    category: 'arcade',
    kind: '反应挑战',
    blurb: '三十秒里，地鼠一冒头就敲下去。金色的分更多。',
    controls: '点击 / 九宫格按键',
    note: '本地最高纪录',
    description: '30 秒打地鼠挑战。点击或用九宫格按键敲中冒头的地鼠。'
  },
  {
    slug: '2048',
    title: '2048',
    english: 'Twenty Forty-Eight',
    category: 'puzzle',
    kind: '数字益智',
    blurb: '让相同的数字相遇，离 2048 再近一步。',
    controls: '方向键 / WASD / 滑动',
    note: '自动存档',
    description: '独立游戏页面。合并相同数字，挑战 2048。'
  },
  {
    slug: 'minesweeper',
    title: '扫雷',
    english: 'Minesweeper',
    category: 'puzzle',
    kind: '逻辑推理',
    blurb: '数字是线索，旗子是判断。第一下永远安全。',
    controls: '点击翻开 / 右键或长按插旗',
    note: '三种难度 · 最快用时',
    description: '经典扫雷。根据数字推理地雷位置，翻开所有安全格子即可获胜。'
  },
  {
    slug: 'sudoku',
    title: '数独',
    english: 'Sudoku',
    category: 'puzzle',
    kind: '数字逻辑',
    blurb: '填满 1 到 9，每行、每列、每宫都不重复。',
    controls: '点击或方向键 / 数字键填写',
    note: '笔记模式 · 自动存档',
    description: '经典数独，每题唯一解。支持笔记、撤销、冲突提示与自动存档。'
  },
  {
    slug: 'sliding',
    title: '数字华容道',
    english: 'Sliding Puzzle',
    category: 'puzzle',
    kind: '滑块拼图',
    blurb: '只有一个空位，把打乱的数字推回原来的顺序。',
    controls: '点击方块 / 方向键 / 滑动',
    note: '三种尺寸 · 最少步数',
    description: '数字华容道。利用唯一的空位滑动方块，把数字按顺序排好。'
  },
  {
    slug: 'sokoban',
    title: '推箱子',
    english: 'Box Pusher',
    category: 'puzzle',
    kind: '仓库谜题',
    blurb: '只能推，不能拉。把每只箱子送到标记上。',
    controls: '方向键 / WASD / 滑动',
    note: '原创关卡 · 可撤销',
    description: '经典推箱子，含多个原创关卡。只能推不能拉，把箱子全部推到目标点。'
  },
  {
    slug: 'memory',
    title: '记忆翻牌',
    english: 'Memory Match',
    category: 'puzzle',
    kind: '记忆配对',
    blurb: '一次翻开两张，记住位置，找出所有成对的字。',
    controls: '点击翻牌 / 方向键与回车',
    note: '三种难度 · 最少步数',
    description: '记忆翻牌配对。每次翻开两张牌，找出所有相同的汉字。'
  },
  {
    slug: 'lights-out',
    title: '熄灯',
    english: 'Lights Off',
    category: 'puzzle',
    kind: '开关谜题',
    blurb: '按下一盏灯，它和上下左右一起翻转。把灯全部熄灭。',
    controls: '点击 / 方向键与回车',
    note: '关卡递进 · 提示',
    description: '熄灯谜题。每次按下会翻转一盏灯和它的四邻，目标是熄灭全部灯。'
  },
  {
    slug: 'hanoi',
    title: '汉诺塔',
    english: 'Tower of Hanoi',
    category: 'puzzle',
    kind: '递归谜题',
    blurb: '大盘不能压在小盘上，把整座塔搬到最右边。',
    controls: '点击柱子 / 数字键 1 2 3',
    note: '3–8 层 · 最少步数',
    description: '汉诺塔。每次移动一个圆盘，大盘不能压小盘，把整座塔移到最右侧。'
  },
  {
    slug: 'gomoku',
    title: '五子棋',
    english: 'Gomoku',
    category: 'board',
    kind: '连珠对弈',
    blurb: '黑白交替落子，先连成五子的一方获胜。',
    controls: '点击落子 / 方向键与回车',
    note: '人机或双人 · 悔棋',
    description: '五子棋，可以和电脑下，也可以两人对弈。黑白交替落子，横、竖、斜先连成五子者胜。'
  },
  {
    slug: 'reversi',
    title: '黑白棋',
    english: 'Reversi',
    category: 'board',
    kind: '翻转对弈',
    blurb: '夹住对方的棋子就能翻转它们，终局子多者胜。',
    controls: '点击落子 / 方向键与回车',
    note: '三档电脑 · 悔棋',
    description: '和电脑下黑白棋。夹住对方棋子即可翻转，终局时棋子多的一方获胜。'
  },
  {
    slug: 'connect-four',
    title: '四子棋',
    english: 'Four in a Row',
    category: 'board',
    kind: '重力连线',
    blurb: '棋子会落到最底，横、竖、斜先连成四子者胜。',
    controls: '点击列 / ← → 与回车 / 数字键',
    note: '三档电脑 · 双人 · 悔棋',
    description: '四子棋。棋子落到该列最底部，横、竖、斜先连成四子的一方获胜。'
  },
  {
    slug: 'tic-tac-toe',
    title: '井字棋',
    english: 'Tic-Tac-Toe',
    category: 'board',
    kind: '三连对弈',
    blurb: '最短的对弈，也藏着完美的策略。',
    controls: '点击格子 / 数字键 1–9',
    note: '人机或双人 · 战绩',
    description: '井字棋。三行三列，先连成一线者胜，可与电脑或朋友对弈。'
  }
];

const order = new Map(gameCategories.map((category, index) => [category.id, index]));

/** Catalog order: grouped by category, keeping the authored order inside each group. */
export const games: readonly GameEntry[] = entries
  .map((entry, index) => ({ entry, index }))
  .sort((a, b) => order.get(a.entry.category)! - order.get(b.entry.category)! || a.index - b.index)
  .map(({ entry }) => entry);

export function gameBySlug(slug: string): GameEntry {
  const game = games.find((entry) => entry.slug === slug);
  if (!game) throw new Error(`Unknown game: ${slug}`);
  return game;
}

/** Two-digit position in the catalog, used for the "PLAYROOM / 07" labels. */
export function gameNumber(slug: string) {
  return String(games.findIndex((entry) => entry.slug === slug) + 1).padStart(2, '0');
}
