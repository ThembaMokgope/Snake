/*
  Blue-Green Snake - game logic
  Change GRID_SIZE to adjust the number of squares.
  Change START_SPEED to adjust the starting speed in milliseconds.
  Lower speed values make the snake move faster.
*/

const GRID_SIZE = 20;
const TILE_SIZE = 24;
const START_SPEED = 155;
const MIN_SPEED = 65;
const SPEED_INCREASE = 13;
const POINTS_PER_LEVEL = 5;
const OBSTACLES_PER_LEVEL = 3; // New blocks added each level.
const MAX_OBSTACLES = 45;
const OBSTACLE_COLOR = '#333333';

const canvas = document.getElementById('game-board');
const context = canvas.getContext('2d');
const scoreLabel = document.getElementById('score');
const bestScoreLabel = document.getElementById('best-score');
const levelLabel = document.getElementById('level');
const statusLabel = document.getElementById('status');

const directions = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

let snake = [];
let food = null;
let obstacles = [];
let currentLevel = 1;
let direction = directions.right;
let nextDirection = directions.right;
let score = 0;
let bestScore = loadBestScore();
let running = false;
let paused = false;
let directionChangedThisTurn = false;
let gameTimer = null;
let touchStart = null;

bestScoreLabel.textContent = bestScore;

function loadBestScore() {
  try { return Number(localStorage.getItem('brownSnakeBest')) || 0; }
  catch (error) { return 0; }
}

function saveBestScore() {
  try { localStorage.setItem('brownSnakeBest', String(bestScore)); }
  catch (error) { /* The game still works if storage is disabled. */ }
}

function updateScoreboard() {
  scoreLabel.textContent = score;
  levelLabel.textContent = Math.floor(score / POINTS_PER_LEVEL) + 1;
  if (score > bestScore) {
    bestScore = score;
    bestScoreLabel.textContent = bestScore;
    saveBestScore();
  }
}

function placeFood() {
  const availableSquares = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const occupied = snake.some(segment => segment.x === x && segment.y === y);
      const blocked = obstacles.some(block => block.x === x && block.y === y);
      if (!occupied && !blocked) availableSquares.push({ x, y });
    }
  }
  if (availableSquares.length === 0) return null;
  return availableSquares[Math.floor(Math.random() * availableSquares.length)];
}

// Place new obstacles when a level starts. Never cover the snake or food.
// Keep the immediate area around the head open to avoid unfair collisions.
function addLevelObstacles() {
  const safeHead = snake[0];
  const candidates = [];

  for (let y = 1; y < GRID_SIZE - 1; y++) {
    for (let x = 1; x < GRID_SIZE - 1; x++) {
      const onSnake = snake.some(part => part.x === x && part.y === y);
      const onFood = food && food.x === x && food.y === y;
      const alreadyBlocked = obstacles.some(block => block.x === x && block.y === y);
      const nearHead = Math.abs(x - safeHead.x) <= 2 &&
                       Math.abs(y - safeHead.y) <= 2;

      if (!onSnake && !onFood && !alreadyBlocked && !nearHead) {
        candidates.push({ x, y });
      }
    }
  }

  const count = Math.min(OBSTACLES_PER_LEVEL, MAX_OBSTACLES - obstacles.length);
  for (let i = 0; i < count && candidates.length > 0; i++) {
    const index = Math.floor(Math.random() * candidates.length);
    obstacles.push(candidates.splice(index, 1)[0]);
  }
}

function drawSquare(x, y, colour) {
  context.fillStyle = colour;
  context.fillRect(x * TILE_SIZE + 2, y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);
}

// Draw the food as a round orange ball, not a square.
function drawFood() {
  if (!food) return;

  const centreX = food.x * TILE_SIZE + TILE_SIZE / 2;
  const centreY = food.y * TILE_SIZE + TILE_SIZE / 2;
  const radius = TILE_SIZE * 0.36;

  context.save();
  context.fillStyle = '#ff9200';
  context.shadowColor = '#ffad33';
  context.shadowBlur = 12;
  context.beginPath();
  context.arc(centreX, centreY, radius, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawBoard() {
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.strokeStyle = '#e9e3dc';
  context.lineWidth = 1;
  for (let line = 0; line <= GRID_SIZE; line++) {
    const position = line * TILE_SIZE;
    context.beginPath();
    context.moveTo(position, 0);
    context.lineTo(position, canvas.height);
    context.moveTo(0, position);
    context.lineTo(canvas.width, position);
    context.stroke();
  }

  // Dark blocks contrast clearly against the white playing field.
  obstacles.forEach(block => drawSquare(block.x, block.y, OBSTACLE_COLOR));
  drawFood();
  snake.forEach((segment, index) => {
    drawSquare(segment.x, segment.y, index === 0 ? '#b00020' : '#f0293d');
  });

  if (!running || paused) {
    context.fillStyle = '#ffffffd9';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#07565f';
    context.textAlign = 'center';
    context.font = 'bold 28px Arial';
    const message = paused ? 'PAUSED' : statusLabel.textContent === 'Game over!' ? 'GAME OVER' : 'READY';
    context.fillText(message, canvas.width / 2, canvas.height / 2);
  }
}

function scheduleNextMove() {
  clearTimeout(gameTimer);
  if (!running || paused) return;
  const level = Math.floor(score / POINTS_PER_LEVEL);
  const delay = Math.max(MIN_SPEED, START_SPEED - level * SPEED_INCREASE);
  gameTimer = setTimeout(moveSnake, delay);
}

function endGame(message) {
  running = false;
  clearTimeout(gameTimer);
  statusLabel.textContent = message;
  drawBoard();
}

function moveSnake() {
  direction = nextDirection;
  directionChangedThisTurn = false;
  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };

  const ateFood = food && head.x === food.x && head.y === food.y;
  // Moving into the old tail position is safe unless the snake is growing.
  const bodyToCheck = ateFood ? snake : snake.slice(0, -1);
  const hitWall = head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE;
  const hitBody = bodyToCheck.some(segment => segment.x === head.x && segment.y === head.y);

  const hitObstacle = obstacles.some(block => block.x === head.x && block.y === head.y);

  if (hitWall || hitBody || hitObstacle) {
    endGame('Game over!');
    return;
  }

  snake.unshift(head);
  if (ateFood) {
    score += 1;
    updateScoreboard();
    const newLevel = Math.floor(score / POINTS_PER_LEVEL) + 1;
    if (newLevel > currentLevel) {
      currentLevel = newLevel;
      addLevelObstacles();
      statusLabel.textContent = `Level ${currentLevel}: Watch out for obstacles!`;
    }
    food = placeFood();
    if (!food) {
      endGame('You win!');
      return;
    }
  } else {
    snake.pop();
  }

  drawBoard();
  scheduleNextMove();
}

function startGame() {
  clearTimeout(gameTimer);
  snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
  direction = directions.right;
  nextDirection = directions.right;
  directionChangedThisTurn = false;
  score = 0;
  currentLevel = 1;
  obstacles = [];
  running = true;
  paused = false;
  food = placeFood();
  statusLabel.textContent = 'Catch the food!';
  updateScoreboard();
  drawBoard();
  scheduleNextMove();
}

function changeDirection(name) {
  const requestedDirection = directions[name];
  if (!requestedDirection || !running || paused || directionChangedThisTurn) return;
  const isReverse = requestedDirection.x === -direction.x && requestedDirection.y === -direction.y;
  if (isReverse) return;
  nextDirection = requestedDirection;
  directionChangedThisTurn = true;
}

function togglePause() {
  if (!running) return;
  paused = !paused;
  statusLabel.textContent = paused ? 'Paused' : `Level ${currentLevel}: Avoid obstacles!`;
  drawBoard();
  scheduleNextMove();
}

// Keyboard, button and touch input all use the same direction function.
document.getElementById('start-button').addEventListener('click', startGame);
document.getElementById('pause-button').addEventListener('click', togglePause);

document.querySelectorAll('[data-direction]').forEach(button => {
  button.addEventListener('click', () => changeDirection(button.dataset.direction));
});

document.addEventListener('keydown', event => {
  const keyMap = {
    arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
    arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right'
  };
  const directionName = keyMap[event.key.toLowerCase()];
  if (directionName) {
    event.preventDefault();
    changeDirection(directionName);
  }
  if (event.code === 'Space') {
    event.preventDefault();
    togglePause();
  }
});

canvas.addEventListener('touchstart', event => {
  touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
}, { passive: true });

canvas.addEventListener('touchend', event => {
  if (!touchStart) return;
  const dx = event.changedTouches[0].clientX - touchStart.x;
  const dy = event.changedTouches[0].clientY - touchStart.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) > 18) {
    const name = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'right' : 'left')
      : (dy > 0 ? 'down' : 'up');
    changeDirection(name);
  }
  touchStart = null;
}, { passive: true });

// Show a preview before the first game starts.
snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
food = { x: 15, y: 10 };
drawBoard();
