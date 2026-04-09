/**
 * 주사위 게임 이벤트 플랫폼 - Express 서버
 * DB 없이 CSV 파일로 데이터 관리
 */

const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const csv = require('csv-parser');

const app = express();
const PORT = 3000;

// ─────────────────────────────────────────────
// 경로 상수
// ─────────────────────────────────────────────
const DATA_DIR = path.join(__dirname, 'data');
const WINNERS_CSV = path.join(DATA_DIR, 'winners.csv');
const PRIZES_CSV = path.join(DATA_DIR, 'prizes.csv');

// ─────────────────────────────────────────────
// 초기화: data 디렉토리 및 prizes.csv 생성
// ─────────────────────────────────────────────
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** prizes.csv 기본값 (없을 경우 자동 생성) */
const DEFAULT_PRIZES = [
  { grade: '1', name: '아이패드', quantity: 5 },
  { grade: '2', name: '갤럭시 버즈', quantity: 10 },
  { grade: '3', name: '스타벅스 기프티콘', quantity: 50 },
];

if (!fs.existsSync(PRIZES_CSV)) {
  const header = 'grade,name,quantity\n';
  const rows = DEFAULT_PRIZES.map(p => `${p.grade},${p.name},${p.quantity}`).join('\n');
  fs.writeFileSync(PRIZES_CSV, header + rows, 'utf8');
  console.log('[초기화] prizes.csv 기본값으로 생성됨');
}

// ─────────────────────────────────────────────
// CSV 유틸 함수
// ─────────────────────────────────────────────

/** CSV 파일을 읽어 객체 배열로 반환 */
function readCSV(filePath) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(filePath)) {
      return resolve([]);
    }
    const results = [];
    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', (row) => results.push(row))
      .on('end', () => resolve(results))
      .on('error', reject);
  });
}

/** CSV 파일에 한 행 추가 (파일 없으면 헤더 포함 생성) */
function appendCSVRow(filePath, headers, row) {
  const fileExists = fs.existsSync(filePath);
  let line = headers.map(h => escapeCSV(row[h] ?? '')).join(',') + '\n';
  if (!fileExists) {
    line = headers.join(',') + '\n' + line;
  }
  fs.appendFileSync(filePath, line, 'utf8');
}

/** CSV 인젝션 방지 + 쉼표/줄바꿈 처리 */
function escapeCSV(value) {
  const str = String(value);
  // CSV 인젝션 방지: =, +, -, @ 으로 시작하는 값 앞에 '를 붙임
  const safe = str.replace(/^([=+\-@])/, "'$1");
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** prizes.csv 읽기 */
async function readPrizes() {
  const rows = await readCSV(PRIZES_CSV);
  return rows.map(r => ({
    grade: r.grade,
    name: r.name,
    quantity: parseInt(r.quantity, 10),
  }));
}

/** prizes.csv 전체 재작성 */
function writePrizes(prizes) {
  const header = 'grade,name,quantity\n';
  const rows = prizes.map(p => `${p.grade},${escapeCSV(p.name)},${p.quantity}`).join('\n');
  fs.writeFileSync(PRIZES_CSV, header + rows, 'utf8');
}

// ─────────────────────────────────────────────
// 미들웨어 설정
// ─────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 세션 설정 (어드민 인증 + 연속 당첨 횟수 관리)
app.use(session({
  secret: 'dicegame-secret-2026',
  resave: false,
  saveUninitialized: true,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }, // 24시간
}));

// ─────────────────────────────────────────────
// 어드민 인증 미들웨어
// ─────────────────────────────────────────────
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) {
    return next();
  }
  res.status(401).json({ error: '인증이 필요합니다.' });
}

// ─────────────────────────────────────────────
// 페이지 라우트
// ─────────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

// ─────────────────────────────────────────────
// 게임 API
// ─────────────────────────────────────────────

/**
 * POST /api/roll
 * 주사위 던지기: 선택한 숫자와 서버 랜덤 결과를 비교, 연속 당첨 처리
 */
app.post('/api/roll', async (req, res) => {
  const selected = parseInt(req.body.selected, 10);

  // 입력 검증: 1~6 사이 정수
  if (!selected || selected < 1 || selected > 6) {
    return res.status(400).json({ error: '1~6 사이의 숫자를 선택해주세요.' });
  }

  // 서버에서 랜덤 주사위 결과 생성
  const result = Math.floor(Math.random() * 6) + 1;

  // 연속 당첨 횟수 세션 관리
  if (req.session.streak === undefined) req.session.streak = 0;

  const isWin = selected === result;

  if (!isWin) {
    // 실패 시 연속 횟수 초기화
    req.session.streak = 0;
    return res.json({
      win: false,
      selected,
      result,
      streak: 0,
    });
  }

  // 적중: 연속 횟수 증가
  req.session.streak += 1;
  const streak = req.session.streak;

  // 등급 결정: 1회→3등, 2회→2등, 3회 이상→1등
  let grade;
  if (streak >= 3) {
    grade = '1';
  } else if (streak === 2) {
    grade = '2';
  } else {
    grade = '3';
  }

  // 경품 재고 확인
  const prizes = await readPrizes();
  const prize = prizes.find(p => p.grade === grade);

  if (!prize || prize.quantity <= 0) {
    // 경품 소진 시 연속 횟수 유지 (재도전 가능)
    return res.json({
      win: false,
      outOfStock: true,
      selected,
      result,
      streak,
      grade,
      prizeName: prize ? prize.name : '경품',
    });
  }

  // 3회 연속 적중 후 streak 초기화 (1등 당첨 후 리셋)
  if (streak >= 3) {
    req.session.streak = 0;
  }

  return res.json({
    win: true,
    selected,
    result,
    streak: req.session.streak,
    grade,
    prizeName: prize.name,
    remaining: prize.quantity,
  });
});

/**
 * POST /api/claim
 * 당첨자 개인정보 저장: winners.csv에 기록, 경품 재고 차감
 */
app.post('/api/claim', async (req, res) => {
  const { name, phone, grade, prizeName } = req.body;

  // 입력 검증
  if (!name || name.trim().length < 2) {
    return res.status(400).json({ error: '이름을 2자 이상 입력해주세요.' });
  }
  const phoneRegex = /^01[0-9]-\d{3,4}-\d{4}$/;
  if (!phone || !phoneRegex.test(phone.trim())) {
    return res.status(400).json({ error: '올바른 연락처 형식을 입력해주세요. (예: 010-1234-5678)' });
  }
  if (!grade || !['1', '2', '3'].includes(grade)) {
    return res.status(400).json({ error: '잘못된 등급 정보입니다.' });
  }

  // prizes.csv 재고 차감
  const prizes = await readPrizes();
  const prizeIdx = prizes.findIndex(p => p.grade === grade);
  if (prizeIdx === -1 || prizes[prizeIdx].quantity <= 0) {
    return res.status(400).json({ error: '경품이 소진되었습니다.' });
  }
  prizes[prizeIdx].quantity -= 1;
  writePrizes(prizes);

  // winners.csv에 당첨 기록 저장
  const headers = ['timestamp', 'name', 'phone', 'grade', 'prizeName'];
  const row = {
    timestamp: new Date().toISOString(),
    name: name.trim(),
    phone: phone.trim(),
    grade: `${grade}등`,
    prizeName: prizeName || prizes[prizeIdx].name,
  };

  try {
    appendCSVRow(WINNERS_CSV, headers, row);
  } catch (err) {
    console.error('[오류] winners.csv 쓰기 실패:', err);
    return res.status(500).json({ error: '데이터 저장 중 오류가 발생했습니다.' });
  }

  // 세션 연속 횟수 초기화
  req.session.streak = 0;

  res.json({ success: true, message: '당첨 정보가 저장되었습니다!' });
});

// ─────────────────────────────────────────────
// 어드민 API
// ─────────────────────────────────────────────

/**
 * POST /api/admin/login
 * 어드민 로그인 (admin / pass123)
 */
app.post('/api/admin/login', (req, res) => {
  const { id, password } = req.body;
  if (id === 'admin' && password === 'pass123') {
    req.session.isAdmin = true;
    return res.json({ success: true });
  }
  res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' });
});

/**
 * POST /api/admin/logout
 * 어드민 로그아웃
 */
app.post('/api/admin/logout', (req, res) => {
  req.session.isAdmin = false;
  res.json({ success: true });
});

/**
 * GET /api/admin/prizes
 * 경품 목록 조회
 */
app.get('/api/admin/prizes', requireAdmin, async (req, res) => {
  try {
    const prizes = await readPrizes();
    res.json({ prizes });
  } catch (err) {
    res.status(500).json({ error: '경품 데이터를 불러오지 못했습니다.' });
  }
});

/**
 * PUT /api/admin/prizes
 * 경품 수정 (이름, 수량)
 */
app.put('/api/admin/prizes', requireAdmin, async (req, res) => {
  const { prizes } = req.body;
  if (!Array.isArray(prizes) || prizes.length !== 3) {
    return res.status(400).json({ error: '잘못된 경품 데이터입니다.' });
  }
  for (const p of prizes) {
    if (!p.name || p.name.trim().length === 0) {
      return res.status(400).json({ error: '경품 이름을 입력해주세요.' });
    }
    const qty = parseInt(p.quantity, 10);
    if (isNaN(qty) || qty < 0) {
      return res.status(400).json({ error: '수량은 0 이상의 정수여야 합니다.' });
    }
  }
  const sanitized = prizes.map(p => ({
    grade: String(p.grade),
    name: p.name.trim(),
    quantity: parseInt(p.quantity, 10),
  }));
  writePrizes(sanitized);
  res.json({ success: true, prizes: sanitized });
});

/**
 * GET /api/admin/winners
 * 당첨자 목록 조회 (최신순)
 */
app.get('/api/admin/winners', requireAdmin, async (req, res) => {
  try {
    const winners = await readCSV(WINNERS_CSV);
    // 최신 기록이 상단에 오도록 역순 정렬
    winners.reverse();
    res.json({ winners });
  } catch (err) {
    res.status(500).json({ error: '당첨자 데이터를 불러오지 못했습니다.' });
  }
});

/**
 * GET /api/admin/winners/download
 * 당첨자 CSV 다운로드 (UTF-8 BOM, 한글 깨짐 방지)
 */
app.get('/api/admin/winners/download', requireAdmin, (req, res) => {
  if (!fs.existsSync(WINNERS_CSV)) {
    return res.status(404).json({ error: '당첨자 데이터가 없습니다.' });
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="winners.csv"');
  // UTF-8 BOM 추가 (Excel 한글 깨짐 방지)
  const BOM = '\uFEFF';
  const fileContent = fs.readFileSync(WINNERS_CSV, 'utf8');
  res.send(BOM + fileContent);
});

// ─────────────────────────────────────────────
// 서버 시작
// ─────────────────────────────────────────────
const server = app.listen(PORT, () => {
  const actualPort = server.address().port;
  console.log(`🎲 주사위 게임 서버 실행 중: http://localhost:${actualPort}`);
  console.log(`🔧 어드민 페이지: http://localhost:${actualPort}/admin`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const nextPort = PORT + 1;
    console.log(`⚠️  포트 ${PORT} 사용 중. 포트 ${nextPort}로 재시도...`);
    server.close();
    app.listen(nextPort, () => {
      console.log(`🎲 주사위 게임 서버 실행 중: http://localhost:${nextPort}`);
      console.log(`🔧 어드민 페이지: http://localhost:${nextPort}/admin`);
    });
  } else {
    throw err;
  }
});

module.exports = app;
