import * as THREE from 'three';
import * as CANNON from 'cannon-es';

const GameState = {
  MENU: 'menu',
  EDITOR: 'editor',
  PLAYING: 'playing',
  WIN: 'win',
  LOSE: 'lose'
};

let gameState = GameState.MENU;

const PLATFORM_SIZE = 10;
const BALL_RADIUS = 0.3;
const HOLE_RADIUS = 0.4;
const GRAVITY = -20;
const TILT_SPEED = 0.02;
const MAX_TILT = 0.3;

let scene, camera, renderer;
let platform, ball, goal;
let walls = [];
let traps = [];
let goalMesh;

let world;
let platformBody, ballBody;
let wallBodies = [];
let trapBodies = [];

let ballMaterial, platformMaterial, contactMaterial;
let currentTiltX = 0;
let currentTiltZ = 0;

let keys = {
  ArrowUp: false,
  ArrowDown: false,
  ArrowLeft: false,
  ArrowRight: false
};

let startTime = 0;
let elapsedTime = 0;
let animationId;

let timerElement, levelInfoElement;
let startOverlay, winOverlay, loseOverlay, leaderboardOverlay, shareSuccessOverlay;
let finalTimeElement, playerNameInput;

const API_URL = 'http://localhost:3000/api';
const DEFAULT_LEVEL_ID = 'default';

let currentLevel = {
  id: DEFAULT_LEVEL_ID,
  name: '默认关卡',
  platformSize: 10,
  shareCode: null,
  walls: [
    { x: 0, z: 0, width: 0.2, depth: 4, height: 0.5 },
    { x: 2, z: -2, width: 0.2, depth: 3, height: 0.5 },
    { x: -2, z: 1, width: 0.2, depth: 3, height: 0.5 },
    { x: -3, z: 2, width: 2, depth: 0.2, height: 0.5 },
    { x: 1, z: 3, width: 2, depth: 0.2, height: 0.5 },
    { x: 3, z: -1, width: 0.2, depth: 2, height: 0.5 },
  ],
  traps: [
    { x: 3, z: 0, radius: 0.6 },
    { x: -2, z: -3, radius: 0.5 },
    { x: 1, z: 2, radius: 0.5 },
  ],
  goal: { x: 4, z: -4 },
  ballStart: { x: -4, z: 4 }
};

let particles = [];
let particleSystem;

let editorState = {
  selectedObject: null,
  selectedType: null,
  selectedIndex: -1
};

let editorKeys = {
  w: false, a: false, s: false, d: false,
  q: false, e: false
};

function init() {
  setupUI();
  setupScene();
  setupPhysics();
  createObjects();
  setupControls();
  setupLights();
  
  window.addEventListener('resize', onWindowResize);
  animate();
}

function setupUI() {
  timerElement = document.getElementById('timer');
  levelInfoElement = document.getElementById('level-info');
  
  startOverlay = document.getElementById('start-overlay');
  winOverlay = document.getElementById('win-overlay');
  loseOverlay = document.getElementById('lose-overlay');
  leaderboardOverlay = document.getElementById('leaderboard-overlay');
  shareSuccessOverlay = document.getElementById('share-success-overlay');
  finalTimeElement = document.getElementById('final-time');
  playerNameInput = document.getElementById('player-name');
  
  document.getElementById('start-btn').addEventListener('click', () => startGameWithLevel(currentLevel));
  document.getElementById('editor-btn').addEventListener('click', openEditor);
  document.getElementById('show-leaderboard-btn').addEventListener('click', () => showLeaderboard(currentLevel.id));
  document.getElementById('load-share-code-btn').addEventListener('click', loadLevelByShareCode);
  document.getElementById('play-again-win').addEventListener('click', () => startGameWithLevel(currentLevel));
  document.getElementById('play-again-lose').addEventListener('click', () => startGameWithLevel(currentLevel));
  document.getElementById('submit-score-btn').addEventListener('click', submitScore);
  document.getElementById('back-from-leaderboard').addEventListener('click', hideLeaderboard);
  document.getElementById('back-to-menu-win').addEventListener('click', backToMenu);
  document.getElementById('back-to-menu-lose').addEventListener('click', backToMenu);
  
  document.getElementById('save-level-btn').addEventListener('click', saveLevel);
  document.getElementById('play-level-btn').addEventListener('click', playEditorLevel);
  document.getElementById('exit-editor-btn').addEventListener('click', exitEditor);
  document.getElementById('add-wall-btn').addEventListener('click', addEditorWall);
  document.getElementById('add-trap-btn').addEventListener('click', addEditorTrap);
  
  document.getElementById('copy-share-code-btn').addEventListener('click', copyShareCode);
  document.getElementById('ok-share-btn').addEventListener('click', () => {
    shareSuccessOverlay.classList.add('hidden');
    openEditor();
  });
  
  setupEditorInputs();
}

function setupEditorInputs() {
  const inputs = ['level-name', 'platform-size', 'goal-x', 'goal-z', 'start-x', 'start-z'];
  
  inputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateLevelFromEditor);
      el.addEventListener('change', updateLevelFromEditor);
    }
  });
}

function updateLevelFromEditor() {
  if (gameState !== GameState.EDITOR) return;
  
  const levelName = document.getElementById('level-name').value || '我的关卡';
  const platformSize = parseFloat(document.getElementById('platform-size').value) || 10;
  const goalX = parseFloat(document.getElementById('goal-x').value) || 0;
  const goalZ = parseFloat(document.getElementById('goal-z').value) || 0;
  const startX = parseFloat(document.getElementById('start-x').value) || 0;
  const startZ = parseFloat(document.getElementById('start-z').value) || 0;
  
  currentLevel.name = levelName;
  currentLevel.platformSize = Math.max(5, Math.min(20, platformSize));
  currentLevel.goal = { x: goalX, z: goalZ };
  currentLevel.ballStart = { x: startX, z: startZ };
  
  levelInfoElement.textContent = `关卡: ${currentLevel.name}`;
  
  rebuildLevel();
}

function setupScene() {
  const container = document.getElementById('game-container');
  
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a2e);
  scene.fog = new THREE.Fog(0x1a1a2e, 10, 30);
  
  camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(0, 12, 12);
  camera.lookAt(0, 0, 0);
  
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
}

function setupPhysics() {
  world = new CANNON.World();
  world.gravity.set(0, GRAVITY, 0);
  world.broadphase = new CANNON.NaiveBroadphase();
  world.solver.iterations = 10;
  
  ballMaterial = new CANNON.Material('ballMaterial');
  platformMaterial = new CANNON.Material('platformMaterial');
  
  contactMaterial = new CANNON.ContactMaterial(
    ballMaterial,
    platformMaterial,
    {
      friction: 0.6,
      restitution: 0.2,
      contactEquationStiffness: 1e8,
      contactEquationRelaxation: 3
    }
  );
  
  world.addContactMaterial(contactMaterial);
}

function createObjects() {
  createPlatform();
  createBall();
  createGoal();
  createWalls();
  createTraps();
  createParticleSystem();
}

function createParticleSystem() {
  const particleCount = 200;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const sizes = new Float32Array(particleCount);
  
  const colorPalette = [
    new THREE.Color(0xff6b6b),
    new THREE.Color(0x4ecdc4),
    new THREE.Color(0xffe66d),
    new THREE.Color(0x95e1d3),
    new THREE.Color(0xf38181),
    new THREE.Color(0xaa96da),
    new THREE.Color(0xfcbad3),
    new THREE.Color(0xa8d8ea)
  ];
  
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = 0;
    positions[i * 3 + 1] = -100;
    positions[i * 3 + 2] = 0;
    
    const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    
    sizes[i] = Math.random() * 0.3 + 0.1;
  }
  
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  
  const material = new THREE.PointsMaterial({
    size: 0.2,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    sizeAttenuation: true
  });
  
  particleSystem = new THREE.Points(geometry, material);
  scene.add(particleSystem);
}

function triggerCelebration() {
  const positions = particleSystem.geometry.attributes.position.array;
  const velocities = [];
  const lifetime = [];
  
  const ballPos = ballBody.position;
  
  for (let i = 0; i < 200; i++) {
    positions[i * 3] = ballPos.x;
    positions[i * 3 + 1] = ballPos.y;
    positions[i * 3 + 2] = ballPos.z;
    
    const speed = Math.random() * 8 + 4;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI / 2;
    
    velocities.push({
      x: speed * Math.sin(phi) * Math.cos(theta),
      y: speed * Math.cos(phi) + 3,
      z: speed * Math.sin(phi) * Math.sin(theta)
    });
    
    lifetime.push(Math.random() * 2 + 2);
  }
  
  particles = {
    velocities,
    lifetime,
    startTime: performance.now()
  };
  
  particleSystem.visible = true;
}

function updateParticles() {
  if (!particles.velocities) return;
  
  const positions = particleSystem.geometry.attributes.position.array;
  const elapsed = (performance.now() - particles.startTime) / 1000;
  
  for (let i = 0; i < 200; i++) {
    if (elapsed > particles.lifetime[i]) {
      positions[i * 3 + 1] = -100;
      continue;
    }
    
    const v = particles.velocities[i];
    const t = elapsed;
    
    positions[i * 3] += v.x * 0.016;
    positions[i * 3 + 1] += (v.y - 9.8 * t) * 0.016;
    positions[i * 3 + 2] += v.z * 0.016;
  }
  
  particleSystem.geometry.attributes.position.needsUpdate = true;
  
  const maxLifetime = Math.max(...particles.lifetime);
  if (elapsed > maxLifetime) {
    particleSystem.visible = false;
    particles = {};
  }
}

function createPlatform() {
  if (platform) {
    scene.remove(platform);
    if (platformBody) world.removeBody(platformBody);
  }
  
  const size = currentLevel.platformSize || PLATFORM_SIZE;
  
  const platformGeometry = new THREE.BoxGeometry(size, 0.3, size);
  
  const platformMaterial = new THREE.MeshStandardMaterial({
    color: 0x8B4513,
    roughness: 0.8,
    metalness: 0.2
  });
  
  platform = new THREE.Mesh(platformGeometry, platformMaterial);
  platform.receiveShadow = true;
  platform.castShadow = false;
  scene.add(platform);
  
  const borderMaterial = new THREE.MeshStandardMaterial({
    color: 0x654321,
    roughness: 0.9
  });
  
  const borderHeight = 0.5;
  const borderThickness = 0.2;
  const halfSize = size / 2;
  
  const frontBorder = new THREE.Mesh(
    new THREE.BoxGeometry(size + borderThickness * 2, borderHeight, borderThickness),
    borderMaterial
  );
  frontBorder.position.set(0, borderHeight / 2, halfSize);
  frontBorder.castShadow = true;
  platform.add(frontBorder);
  
  const backBorder = frontBorder.clone();
  backBorder.position.set(0, borderHeight / 2, -halfSize);
  platform.add(backBorder);
  
  const leftBorder = new THREE.Mesh(
    new THREE.BoxGeometry(borderThickness, borderHeight, size),
    borderMaterial
  );
  leftBorder.position.set(-halfSize, borderHeight / 2, 0);
  leftBorder.castShadow = true;
  platform.add(leftBorder);
  
  const rightBorder = leftBorder.clone();
  rightBorder.position.set(halfSize, borderHeight / 2, 0);
  platform.add(rightBorder);
  
  platformBody = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Box(
      new CANNON.Vec3(size / 2, 0.15, size / 2)
    ),
    material: platformMaterial
  });
  world.addBody(platformBody);
}

function createBall() {
  if (ball) {
    scene.remove(ball);
    if (ballBody) world.removeBody(ballBody);
  }
  
  const ballGeometry = new THREE.SphereGeometry(BALL_RADIUS, 32, 32);
  
  const ballMat = new THREE.MeshStandardMaterial({
    color: 0xc0c0c0,
    roughness: 0.3,
    metalness: 0.7
  });
  
  ball = new THREE.Mesh(ballGeometry, ballMat);
  ball.castShadow = true;
  ball.receiveShadow = true;
  ball.position.set(
    currentLevel.ballStart.x,
    BALL_RADIUS + 1,
    currentLevel.ballStart.z
  );
  scene.add(ball);
  
  ballBody = new CANNON.Body({
    mass: 1,
    shape: new CANNON.Sphere(BALL_RADIUS),
    material: ballMaterial,
    linearDamping: 0.15,
    angularDamping: 0.3
  });
  ballBody.position.set(
    currentLevel.ballStart.x,
    BALL_RADIUS + 1,
    currentLevel.ballStart.z
  );
  world.addBody(ballBody);
}

function createGoal() {
  if (goalMesh) {
    platform.remove(goalMesh);
  }
  
  const holeGeometry = new THREE.CylinderGeometry(HOLE_RADIUS, HOLE_RADIUS, 0.1, 32);
  
  const holeMaterial = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 1,
    metalness: 0
  });
  
  const hole = new THREE.Mesh(holeGeometry, holeMaterial);
  hole.position.set(
    currentLevel.goal.x,
    0.16,
    currentLevel.goal.z
  );
  hole.rotation.x = -Math.PI / 2;
  platform.add(hole);
  
  const ringGeometry = new THREE.RingGeometry(HOLE_RADIUS * 0.9, HOLE_RADIUS * 1.2, 32);
  const ringMaterial = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 0.5,
    roughness: 0.5,
    metalness: 0.5
  });
  
  goalMesh = new THREE.Mesh(ringGeometry, ringMaterial);
  goalMesh.position.set(
    currentLevel.goal.x,
    0.21,
    currentLevel.goal.z
  );
  goalMesh.rotation.x = -Math.PI / 2;
  platform.add(goalMesh);
  
  const goalLight = new THREE.PointLight(0x4ade80, 1, 3);
  goalLight.position.set(currentLevel.goal.x, 0.5, currentLevel.goal.z);
  scene.add(goalLight);
}

function createWalls() {
  walls.forEach(w => platform.remove(w));
  wallBodies.forEach(wb => world.removeBody(wb));
  walls = [];
  wallBodies = [];
  
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x8B0000,
    roughness: 0.7,
    metalness: 0.1
  });
  
  currentLevel.walls.forEach((wallData, index) => {
    const wallGeometry = new THREE.BoxGeometry(
      wallData.width,
      wallData.height,
      wallData.depth
    );
    
    const wall = new THREE.Mesh(wallGeometry, wallMaterial);
    wall.position.set(
      wallData.x,
      wallData.height / 2 + 0.15,
      wallData.z
    );
    wall.castShadow = true;
    wall.receiveShadow = true;
    wall.userData = { type: 'wall', index };
    platform.add(wall);
    walls.push(wall);
    
    const wallBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(
        new CANNON.Vec3(wallData.width / 2, wallData.height / 2, wallData.depth / 2)
      )
    });
    wallBody.position.set(
      wallData.x,
      wallData.height / 2 + 0.15,
      wallData.z
    );
    world.addBody(wallBody);
    wallBodies.push(wallBody);
  });
}

function createTraps() {
  traps.forEach(t => {
    if (t.mesh) platform.remove(t.mesh);
    if (t.warning) platform.remove(t.warning);
  });
  traps = [];
  
  const trapMaterial = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 1,
    metalness: 0
  });
  
  const warningMaterial = new THREE.MeshStandardMaterial({
    color: 0xff4444,
    emissive: 0xff0000,
    emissiveIntensity: 0.3,
    roughness: 0.5,
    metalness: 0.3
  });
  
  currentLevel.traps.forEach((trapData, index) => {
    const trapGeometry = new THREE.CylinderGeometry(
      trapData.radius,
      trapData.radius,
      0.1,
      32
    );
    
    const mesh = new THREE.Mesh(trapGeometry, trapMaterial);
    mesh.position.set(
      trapData.x,
      0.16,
      trapData.z
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.userData = { type: 'trap', index };
    platform.add(mesh);
    
    const warningRing = new THREE.Mesh(
      new THREE.RingGeometry(trapData.radius * 0.9, trapData.radius * 1.3, 32),
      warningMaterial
    );
    warningRing.position.set(
      trapData.x,
      0.21,
      trapData.z
    );
    warningRing.rotation.x = -Math.PI / 2;
    platform.add(warningRing);
    
    traps.push({ mesh, warning: warningRing, data: trapData });
  });
}

function rebuildLevel() {
  createPlatform();
  createWalls();
  createTraps();
  createGoal();
  createBall();
  updateEditorUI();
}

function updateEditorUI() {
  document.getElementById('level-name').value = currentLevel.name;
  document.getElementById('platform-size').value = currentLevel.platformSize;
  document.getElementById('goal-x').value = currentLevel.goal.x;
  document.getElementById('goal-z').value = currentLevel.goal.z;
  document.getElementById('start-x').value = currentLevel.ballStart.x;
  document.getElementById('start-z').value = currentLevel.ballStart.z;
  
  const wallsList = document.getElementById('walls-list');
  wallsList.innerHTML = currentLevel.walls.map((w, i) => `
    <div class="item-row ${editorState.selectedType === 'wall' && editorState.selectedIndex === i ? 'selected' : ''}" 
         data-type="wall" data-index="${i}">
      <span>障碍物 ${i + 1} (${w.x.toFixed(1)}, ${w.z.toFixed(1)})</span>
      <div class="item-actions">
        <button class="icon-btn delete" data-type="wall" data-index="${i}">×</button>
      </div>
    </div>
  `).join('');
  
  const trapsList = document.getElementById('traps-list');
  trapsList.innerHTML = currentLevel.traps.map((t, i) => `
    <div class="item-row ${editorState.selectedType === 'trap' && editorState.selectedIndex === i ? 'selected' : ''}"
         data-type="trap" data-index="${i}">
      <span>陷阱 ${i + 1} (${t.x.toFixed(1)}, ${t.z.toFixed(1)})</span>
      <div class="item-actions">
        <button class="icon-btn delete" data-type="trap" data-index="${i}">×</button>
      </div>
    </div>
  `).join('');
  
  wallsList.querySelectorAll('.item-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete')) return;
      selectEditorObject('wall', parseInt(row.dataset.index));
    });
  });
  
  wallsList.querySelectorAll('.icon-btn.delete').forEach(btn => {
    btn.addEventListener('click', () => {
      deleteEditorObject('wall', parseInt(btn.dataset.index));
    });
  });
  
  trapsList.querySelectorAll('.item-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete')) return;
      selectEditorObject('trap', parseInt(row.dataset.index));
    });
  });
  
  trapsList.querySelectorAll('.icon-btn.delete').forEach(btn => {
    btn.addEventListener('click', () => {
      deleteEditorObject('trap', parseInt(btn.dataset.index));
    });
  });
}

function selectEditorObject(type, index) {
  editorState.selectedType = type;
  editorState.selectedIndex = index;
  
  if (type === 'wall') {
    editorState.selectedObject = walls[index];
  } else if (type === 'trap') {
    editorState.selectedObject = traps[index]?.mesh;
  }
  
  updateEditorUI();
}

function addEditorWall() {
  const halfSize = (currentLevel.platformSize || PLATFORM_SIZE) / 2 - 1;
  currentLevel.walls.push({
    x: (Math.random() - 0.5) * halfSize,
    z: (Math.random() - 0.5) * halfSize,
    width: 0.2 + Math.random() * 0.5,
    depth: 2 + Math.random() * 2,
    height: 0.5
  });
  rebuildLevel();
}

function addEditorTrap() {
  const halfSize = (currentLevel.platformSize || PLATFORM_SIZE) / 2 - 1;
  currentLevel.traps.push({
    x: (Math.random() - 0.5) * halfSize,
    z: (Math.random() - 0.5) * halfSize,
    radius: 0.4 + Math.random() * 0.3
  });
  rebuildLevel();
}

function deleteEditorObject(type, index) {
  if (type === 'wall') {
    currentLevel.walls.splice(index, 1);
  } else if (type === 'trap') {
    currentLevel.traps.splice(index, 1);
  }
  
  if (editorState.selectedType === type && editorState.selectedIndex === index) {
    editorState.selectedType = null;
    editorState.selectedIndex = -1;
    editorState.selectedObject = null;
  }
  
  rebuildLevel();
}

function setupLights() {
  const ambientLight = new THREE.AmbientLight(0x404080, 0.4);
  scene.add(ambientLight);
  
  const mainLight = new THREE.DirectionalLight(0xffffff, 0.8);
  mainLight.position.set(5, 10, 5);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.width = 2048;
  mainLight.shadow.mapSize.height = 2048;
  mainLight.shadow.camera.near = 0.5;
  mainLight.shadow.camera.far = 50;
  mainLight.shadow.camera.left = -15;
  mainLight.shadow.camera.right = 15;
  mainLight.shadow.camera.top = 15;
  mainLight.shadow.camera.bottom = -15;
  scene.add(mainLight);
  
  const fillLight = new THREE.DirectionalLight(0x88aaff, 0.3);
  fillLight.position.set(-5, 5, -5);
  scene.add(fillLight);
}

function setupControls() {
  document.addEventListener('keydown', (e) => {
    if (keys.hasOwnProperty(e.key)) {
      keys[e.key] = true;
      e.preventDefault();
    }
    
    const key = e.key.toLowerCase();
    if (editorKeys.hasOwnProperty(key)) {
      editorKeys[key] = true;
      e.preventDefault();
    }
  });
  
  document.addEventListener('keyup', (e) => {
    if (keys.hasOwnProperty(e.key)) {
      keys[e.key] = false;
    }
    
    const key = e.key.toLowerCase();
    if (editorKeys.hasOwnProperty(key)) {
      editorKeys[key] = false;
    }
  });
}

function openEditor() {
  gameState = GameState.EDITOR;
  
  startOverlay.classList.add('hidden');
  winOverlay.classList.add('hidden');
  loseOverlay.classList.add('hidden');
  leaderboardOverlay.classList.add('hidden');
  shareSuccessOverlay.classList.add('hidden');
  
  document.getElementById('editor-panel').classList.remove('hidden');
  document.getElementById('editor-hint').classList.remove('hidden');
  document.getElementById('controls-hint').classList.add('hidden');
  
  currentLevel = {
    ...currentLevel,
    id: null,
    shareCode: null
  };
  
  rebuildLevel();
  levelInfoElement.textContent = `关卡: ${currentLevel.name}`;
}

function exitEditor() {
  gameState = GameState.MENU;
  
  document.getElementById('editor-panel').classList.add('hidden');
  document.getElementById('editor-hint').classList.add('hidden');
  document.getElementById('controls-hint').classList.remove('hidden');
  
  startOverlay.classList.remove('hidden');
  
  loadDefaultLevel();
}

function playEditorLevel() {
  gameState = GameState.PLAYING;
  
  document.getElementById('editor-panel').classList.add('hidden');
  document.getElementById('editor-hint').classList.add('hidden');
  document.getElementById('controls-hint').classList.remove('hidden');
  
  startTime = performance.now();
  currentTiltX = 0;
  currentTiltZ = 0;
  
  resetBallPosition();
}

async function saveLevel() {
  try {
    const response = await fetch(`${API_URL}/levels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: currentLevel.name || '我的关卡',
        platformSize: currentLevel.platformSize || 10,
        walls: currentLevel.walls,
        traps: currentLevel.traps,
        goal: currentLevel.goal,
        ballStart: currentLevel.ballStart
      })
    });
    
    if (response.ok) {
      const result = await response.json();
      currentLevel.id = result.levelId;
      currentLevel.shareCode = result.shareCode;
      
      document.getElementById('new-share-code').textContent = result.shareCode;
      document.getElementById('editor-panel').classList.add('hidden');
      document.getElementById('editor-hint').classList.add('hidden');
      shareSuccessOverlay.classList.remove('hidden');
    } else {
      showToast('保存失败，请检查后端服务');
    }
  } catch (error) {
    console.error('保存关卡失败:', error);
    showToast('保存失败，请确保后端服务已启动');
  }
}

function copyShareCode() {
  const code = document.getElementById('new-share-code').textContent;
  navigator.clipboard.writeText(code).then(() => {
    showToast('分享码已复制到剪贴板！');
  }).catch(() => {
    showToast(`请手动复制: ${code}`);
  });
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.remove();
  }, 2000);
}

async function loadLevelByShareCode() {
  const shareCode = document.getElementById('share-code-input').value.trim().toUpperCase();
  
  if (!shareCode) {
    showToast('请输入分享码');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/levels/${shareCode}`);
    
    if (response.ok) {
      const level = await response.json();
      currentLevel = level;
      levelInfoElement.textContent = `关卡: ${level.name}`;
      rebuildLevel();
      startGameWithLevel(level);
    } else {
      showToast('关卡不存在，请检查分享码');
    }
  } catch (error) {
    console.error('加载关卡失败:', error);
    showToast('加载失败，请确保后端服务已启动');
  }
}

function loadDefaultLevel() {
  currentLevel = {
    id: DEFAULT_LEVEL_ID,
    name: '默认关卡',
    platformSize: 10,
    shareCode: null,
    walls: [
      { x: 0, z: 0, width: 0.2, depth: 4, height: 0.5 },
      { x: 2, z: -2, width: 0.2, depth: 3, height: 0.5 },
      { x: -2, z: 1, width: 0.2, depth: 3, height: 0.5 },
      { x: -3, z: 2, width: 2, depth: 0.2, height: 0.5 },
      { x: 1, z: 3, width: 2, depth: 0.2, height: 0.5 },
      { x: 3, z: -1, width: 0.2, depth: 2, height: 0.5 },
    ],
    traps: [
      { x: 3, z: 0, radius: 0.6 },
      { x: -2, z: -3, radius: 0.5 },
      { x: 1, z: 2, radius: 0.5 },
    ],
    goal: { x: 4, z: -4 },
    ballStart: { x: -4, z: 4 }
  };
  
  levelInfoElement.textContent = `关卡: ${currentLevel.name}`;
  rebuildLevel();
}

function startGameWithLevel(level) {
  gameState = GameState.PLAYING;
  
  startOverlay.classList.add('hidden');
  winOverlay.classList.add('hidden');
  loseOverlay.classList.add('hidden');
  leaderboardOverlay.classList.add('hidden');
  document.getElementById('editor-panel').classList.add('hidden');
  document.getElementById('editor-hint').classList.add('hidden');
  document.getElementById('controls-hint').classList.remove('hidden');
  
  startTime = performance.now();
  currentTiltX = 0;
  currentTiltZ = 0;
  
  document.getElementById('submit-score-btn').disabled = false;
  document.getElementById('submit-score-btn').textContent = '提交成绩';
  document.getElementById('win-leaderboard').classList.add('hidden');
  
  resetBallPosition();
}

function resetGame() {
  ballBody.velocity.setZero();
  ballBody.angularVelocity.setZero();
  startGameWithLevel(currentLevel);
}

function resetBallPosition() {
  ballBody.position.set(
    currentLevel.ballStart.x,
    BALL_RADIUS + 1,
    currentLevel.ballStart.z
  );
  ballBody.velocity.setZero();
  ballBody.angularVelocity.setZero();
}

function backToMenu() {
  gameState = GameState.MENU;
  winOverlay.classList.add('hidden');
  loseOverlay.classList.add('hidden');
  startOverlay.classList.remove('hidden');
  loadDefaultLevel();
}

function updatePlatform() {
  if (gameState !== GameState.PLAYING) return;
  
  if (keys.ArrowUp) currentTiltX = Math.max(-MAX_TILT, currentTiltX - TILT_SPEED);
  if (keys.ArrowDown) currentTiltX = Math.min(MAX_TILT, currentTiltX + TILT_SPEED);
  if (keys.ArrowLeft) currentTiltZ = Math.max(-MAX_TILT, currentTiltZ - TILT_SPEED);
  if (keys.ArrowRight) currentTiltZ = Math.min(MAX_TILT, currentTiltZ + TILT_SPEED);
  
  platformBody.quaternion.setFromEulerAngles(currentTiltX, 0, currentTiltZ);
  platform.quaternion.copy(platformBody.quaternion);
  
  world.gravity.set(
    Math.sin(currentTiltZ) * -GRAVITY,
    GRAVITY,
    Math.sin(currentTiltX) * GRAVITY
  );
}

function updateEditorObjects() {
  if (gameState !== GameState.EDITOR) return;
  
  const moveSpeed = 0.05;
  const scaleSpeed = 0.02;
  
  if (editorState.selectedObject && editorState.selectedType) {
    const obj = editorState.selectedObject;
    const index = editorState.selectedIndex;
    
    let moved = false;
    
    if (editorKeys.w) {
      obj.position.z -= moveSpeed;
      moved = true;
    }
    if (editorKeys.s) {
      obj.position.z += moveSpeed;
      moved = true;
    }
    if (editorKeys.a) {
      obj.position.x -= moveSpeed;
      moved = true;
    }
    if (editorKeys.d) {
      obj.position.x += moveSpeed;
      moved = true;
    }
    
    if (moved) {
      if (editorState.selectedType === 'wall' && currentLevel.walls[index]) {
        currentLevel.walls[index].x = obj.position.x;
        currentLevel.walls[index].z = obj.position.z;
        wallBodies[index].position.copy(obj.position);
      } else if (editorState.selectedType === 'trap' && currentLevel.traps[index]) {
        currentLevel.traps[index].x = obj.position.x;
        currentLevel.traps[index].z = obj.position.z;
        if (traps[index]?.warning) {
          traps[index].warning.position.x = obj.position.x;
          traps[index].warning.position.z = obj.position.z;
        }
      }
    }
  }
}

function updateBall() {
  ball.position.copy(ballBody.position);
  ball.quaternion.copy(ballBody.quaternion);
  
  wallBodies.forEach((wallBody, i) => {
    if (walls[i]) {
      wallBody.position.copy(walls[i].position);
      wallBody.quaternion.copy(platform.quaternion);
    }
  });
}

function checkCollisions() {
  if (gameState !== GameState.PLAYING) return;
  
  const ballPos = ballBody.position;
  
  const goalPos = currentLevel.goal;
  const distToGoal = Math.sqrt(
    Math.pow(ballPos.x - goalPos.x, 2) +
    Math.pow(ballPos.z - goalPos.z, 2)
  );
  
  if (distToGoal < HOLE_RADIUS + BALL_RADIUS * 0.5 && ballPos.y < 0.5) {
    winGame();
    return;
  }
  
  for (const trap of currentLevel.traps) {
    const distToTrap = Math.sqrt(
      Math.pow(ballPos.x - trap.x, 2) +
      Math.pow(ballPos.z - trap.z, 2)
    );
    
    if (distToTrap < trap.radius + BALL_RADIUS * 0.3 && ballPos.y < 0.5) {
      loseGame();
      return;
    }
  }
  
  if (ballPos.y < -2) {
    loseGame();
  }
}

function winGame() {
  gameState = GameState.WIN;
  elapsedTime = performance.now() - startTime;
  finalTimeElement.textContent = `用时: ${formatTime(elapsedTime)}`;
  winOverlay.classList.remove('hidden');
  document.getElementById('win-leaderboard').style.display = 'none';
  
  triggerCelebration();
}

function loseGame() {
  gameState = GameState.LOSE;
  loseOverlay.classList.remove('hidden');
}

function updateTimer() {
  if (gameState === GameState.PLAYING) {
    elapsedTime = performance.now() - startTime;
    timerElement.textContent = formatTime(elapsedTime);
  }
}

function formatTime(ms) {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const milliseconds = Math.floor(ms % 1000);
  
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${milliseconds.toString().padStart(3, '0')}`;
}

async function submitScore() {
  const name = playerNameInput.value.trim();
  if (!name) {
    showToast('请输入你的名字！');
    return;
  }
  
  try {
    const response = await fetch(`${API_URL}/scores`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: name,
        time: elapsedTime,
        levelId: currentLevel.id || DEFAULT_LEVEL_ID
      })
    });
    
    if (response.ok) {
      const scores = await response.json();
      displayLeaderboard(scores, 'win-leaderboard-list');
      document.getElementById('win-leaderboard').style.display = 'block';
      document.getElementById('submit-score-btn').disabled = true;
      document.getElementById('submit-score-btn').textContent = '已提交';
    }
  } catch (error) {
    console.error('提交成绩失败:', error);
    showToast('提交失败，请确保后端服务器已启动');
  }
}

async function showLeaderboard(levelId) {
  startOverlay.classList.add('hidden');
  winOverlay.classList.add('hidden');
  loseOverlay.classList.add('hidden');
  leaderboardOverlay.classList.remove('hidden');
  
  document.getElementById('leaderboard-level-info').textContent = 
    `当前关卡: ${currentLevel.name}${currentLevel.shareCode ? ` (分享码: ${currentLevel.shareCode})` : ''}`;
  
  try {
    const response = await fetch(`${API_URL}/scores?levelId=${encodeURIComponent(levelId || DEFAULT_LEVEL_ID)}`);
    if (response.ok) {
      const scores = await response.json();
      displayLeaderboard(scores, 'leaderboard-list');
    }
  } catch (error) {
    console.error('获取排行榜失败:', error);
    document.getElementById('leaderboard-list').innerHTML =
      '<li style="color: rgba(255,255,255,0.5); text-align: center; padding: 20px;">无法连接到服务器<br>请先运行: npm run server</li>';
  }
}

function hideLeaderboard() {
  leaderboardOverlay.classList.add('hidden');
  
  if (gameState === GameState.WIN) {
    winOverlay.classList.remove('hidden');
  } else if (gameState === GameState.LOSE) {
    loseOverlay.classList.remove('hidden');
  } else {
    startOverlay.classList.remove('hidden');
  }
}

function displayLeaderboard(scores, elementId) {
  const listElement = document.getElementById(elementId);
  
  if (scores.length === 0) {
    listElement.innerHTML = '<li style="color: rgba(255,255,255,0.5); text-align: center; padding: 20px;">暂无记录</li>';
    return;
  }
  
  listElement.innerHTML = scores
    .sort((a, b) => a.time - b.time)
    .slice(0, 10)
    .map((score, index) => `
      <li class="leaderboard-item">
        <span class="rank">#${index + 1}</span>
        <span class="player-name">${escapeHtml(score.name || score.player || '匿名玩家')}</span>
        <span class="player-time">${formatTime(score.time)}</span>
      </li>
    `)
    .join('');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function animate() {
  animationId = requestAnimationFrame(animate);
  
  world.step(1 / 60);
  
  updatePlatform();
  updateEditorObjects();
  updateBall();
  checkCollisions();
  updateTimer();
  updateParticles();
  
  if (goalMesh) {
    goalMesh.rotation.z += 0.01;
  }
  
  renderer.render(scene, camera);
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

init();
