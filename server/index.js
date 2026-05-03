import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;
const LEVELS_FILE = path.join(__dirname, 'levels.json');
const SCORES_FILE = path.join(__dirname, 'scores.json');

app.use(cors());
app.use(express.json());

let levels = {};
let scores = [];

const DEFAULT_LEVEL_ID = 'default';

function generateShareCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function loadData() {
  try {
    if (fs.existsSync(LEVELS_FILE)) {
      const data = fs.readFileSync(LEVELS_FILE, 'utf8');
      levels = JSON.parse(data);
      console.log('已加载关卡数据，共', Object.keys(levels).length, '个关卡');
    } else {
      levels = {};
    }
  } catch (error) {
    console.error('加载关卡数据失败:', error);
    levels = {};
  }
  
  try {
    if (fs.existsSync(SCORES_FILE)) {
      const data = fs.readFileSync(SCORES_FILE, 'utf8');
      scores = JSON.parse(data);
      console.log('已加载排行榜数据，共', scores.length, '条记录');
    } else {
      scores = [];
    }
  } catch (error) {
    console.error('加载排行榜数据失败:', error);
    scores = [];
  }
}

function saveData() {
  try {
    fs.writeFileSync(LEVELS_FILE, JSON.stringify(levels, null, 2), 'utf8');
  } catch (error) {
    console.error('保存关卡数据失败:', error);
  }
  
  try {
    fs.writeFileSync(SCORES_FILE, JSON.stringify(scores, null, 2), 'utf8');
  } catch (error) {
    console.error('保存排行榜数据失败:', error);
  }
}

function getDefaultLevel() {
  return {
    id: DEFAULT_LEVEL_ID,
    name: '默认关卡',
    platformSize: 10,
    shareCode: null,
    isDefault: true,
    createdAt: new Date().toISOString(),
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
}

loadData();

if (!levels[DEFAULT_LEVEL_ID]) {
  levels[DEFAULT_LEVEL_ID] = getDefaultLevel();
  saveData();
}

app.get('/', (req, res) => {
  res.send('重力迷宫服务运行中...');
});

app.get('/api/levels/default', (req, res) => {
  res.json(levels[DEFAULT_LEVEL_ID] || getDefaultLevel());
});

app.get('/api/levels/:shareCode', (req, res) => {
  const { shareCode } = req.params;
  const code = shareCode.toUpperCase();
  
  const level = Object.values(levels).find(l => l.shareCode === code);
  
  if (!level) {
    return res.status(404).json({ error: '关卡不存在' });
  }
  
  res.json(level);
});

app.post('/api/levels', (req, res) => {
  const { name, platformSize, walls, traps, goal, ballStart } = req.body;
  
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: '关卡名称不能为空' });
  }
  
  if (!platformSize || platformSize < 5 || platformSize > 20) {
    return res.status(400).json({ error: '平台大小必须在 5-20 之间' });
  }
  
  if (!goal || goal.x === undefined || goal.z === undefined) {
    return res.status(400).json({ error: '目标位置无效' });
  }
  
  if (!ballStart || ballStart.x === undefined || ballStart.z === undefined) {
    return res.status(400).json({ error: '起始位置无效' });
  }
  
  const levelId = 'level_' + Date.now();
  const shareCode = generateShareCode();
  
  const newLevel = {
    id: levelId,
    name: name.trim().substring(0, 30),
    platformSize: platformSize,
    shareCode: shareCode,
    isDefault: false,
    createdAt: new Date().toISOString(),
    walls: walls || [],
    traps: traps || [],
    goal: goal,
    ballStart: ballStart
  };
  
  levels[levelId] = newLevel;
  saveData();
  
  res.json({
    success: true,
    levelId: levelId,
    shareCode: shareCode
  });
});

app.get('/api/scores', (req, res) => {
  const { levelId } = req.query;
  const targetLevelId = levelId || DEFAULT_LEVEL_ID;
  
  const levelScores = scores.filter(s => s.levelId === targetLevelId);
  
  const sortedScores = [...levelScores]
    .sort((a, b) => a.time - b.time)
    .slice(0, 10);
  
  res.json(sortedScores);
});

app.post('/api/scores', (req, res) => {
  const { name, time, levelId } = req.body;
  
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ error: '名字不能为空' });
  }
  
  if (typeof time !== 'number' || time < 0) {
    return res.status(400).json({ error: '时间无效' });
  }
  
  const targetLevelId = levelId || DEFAULT_LEVEL_ID;
  
  const newScore = {
    id: Date.now(),
    levelId: targetLevelId,
    name: name.trim().substring(0, 10),
    time: time,
    createdAt: new Date().toISOString()
  };
  
  scores.push(newScore);
  saveData();
  
  const levelScores = scores.filter(s => s.levelId === targetLevelId);
  
  const sortedScores = [...levelScores]
    .sort((a, b) => a.time - b.time)
    .slice(0, 10);
  
  res.json(sortedScores);
});

app.listen(PORT, () => {
  console.log('========================================');
  console.log('  重力迷宫 - 后端服务');
  console.log('========================================');
  console.log('服务运行在: http://localhost:' + PORT);
  console.log('API 端点:');
  console.log('  GET  /api/levels/default      - 获取默认关卡');
  console.log('  GET  /api/levels/:shareCode  - 通过分享码获取关卡');
  console.log('  POST /api/levels               - 创建新关卡');
  console.log('  GET  /api/scores?levelId=xxx  - 获取指定关卡排行榜');
  console.log('  POST /api/scores              - 提交成绩');
  console.log('========================================');
});
