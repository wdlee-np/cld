/**
 * 주사위 게임 어드민 - 클라이언트 로직
 * 로그인, 경품 관리, 당첨자 조회, CSV 다운로드
 */

// ─────────────────────────────────────────────
// DOM 요소
// ─────────────────────────────────────────────
const loginSection = document.getElementById('login-section');
const dashboardSection = document.getElementById('dashboard-section');
const loginBtn = document.getElementById('login-btn');
const logoutBtn = document.getElementById('logout-btn');
const adminId = document.getElementById('admin-id');
const adminPw = document.getElementById('admin-pw');
const loginError = document.getElementById('login-error');
const savePrizesBtn = document.getElementById('save-prizes-btn');
const prizeSuccess = document.getElementById('prize-success');
const prizeError = document.getElementById('prize-error');
const prizeTbody = document.getElementById('prize-tbody');
const winnersTbody = document.getElementById('winners-tbody');
const winnersEmpty = document.getElementById('winners-empty');

// 현재 경품 데이터 캐시
let currentPrizes = [];

// ─────────────────────────────────────────────
// 페이지 로드 시 세션 확인
// ─────────────────────────────────────────────
(async function init() {
  try {
    // 세션이 있으면 prizes 조회가 성공함
    const res = await fetch('/api/admin/prizes');
    if (res.ok) {
      const data = await res.json();
      showDashboard(data.prizes);
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
})();

// ─────────────────────────────────────────────
// 로그인 / 로그아웃
// ─────────────────────────────────────────────

/** 로그인 버튼 클릭 */
loginBtn.addEventListener('click', doLogin);

/** Enter 키 로그인 */
adminPw.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});
adminId.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});

async function doLogin() {
  const id = adminId.value.trim();
  const pw = adminPw.value.trim();

  if (!id || !pw) {
    loginError.classList.add('visible');
    loginError.textContent = '아이디와 비밀번호를 입력해주세요.';
    return;
  }

  loginBtn.disabled = true;
  loginBtn.textContent = '로그인 중...';

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, password: pw }),
    });
    const data = await res.json();

    if (data.success) {
      loginError.classList.remove('visible');
      await loadDashboard();
    } else {
      loginError.textContent = data.error || '로그인 실패';
      loginError.classList.add('visible');
    }
  } catch {
    loginError.textContent = '서버 오류가 발생했습니다.';
    loginError.classList.add('visible');
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = '로그인';
  }
}

/** 로그아웃 */
logoutBtn.addEventListener('click', async () => {
  await fetch('/api/admin/logout', { method: 'POST' });
  showLogin();
});

// ─────────────────────────────────────────────
// 화면 전환
// ─────────────────────────────────────────────
function showLogin() {
  loginSection.style.display = 'block';
  dashboardSection.style.display = 'none';
  adminId.value = '';
  adminPw.value = '';
  loginError.classList.remove('visible');
}

function showDashboard(prizes) {
  loginSection.style.display = 'none';
  dashboardSection.style.display = 'block';
  renderPrizes(prizes);
  loadWinners();
}

// ─────────────────────────────────────────────
// 대시보드 로드
// ─────────────────────────────────────────────
async function loadDashboard() {
  try {
    const [prizesRes, winnersRes] = await Promise.all([
      fetch('/api/admin/prizes'),
      fetch('/api/admin/winners'),
    ]);
    const prizesData = await prizesRes.json();
    const winnersData = await winnersRes.json();

    showDashboard(prizesData.prizes);
    renderWinners(winnersData.winners || []);
  } catch (err) {
    console.error('대시보드 로드 오류:', err);
  }
}

// ─────────────────────────────────────────────
// 경품 관리
// ─────────────────────────────────────────────

/** 경품 테이블 렌더링 */
function renderPrizes(prizes) {
  currentPrizes = prizes;
  prizeTbody.innerHTML = '';

  prizes.forEach(prize => {
    const gradeLabel = { '1': '1등', '2': '2등', '3': '3등' }[prize.grade] || prize.grade;
    const gradeClass = `grade-${prize.grade}`;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="grade-badge ${gradeClass}">${gradeLabel}</span></td>
      <td>
        <input type="text"
               data-grade="${prize.grade}"
               data-field="name"
               value="${escapeHtml(prize.name)}"
               placeholder="경품명">
      </td>
      <td>
        <input type="number"
               data-grade="${prize.grade}"
               data-field="quantity"
               value="${prize.quantity}"
               min="0"
               style="width:80px">
      </td>
    `;
    prizeTbody.appendChild(tr);
  });
}

/** 경품 저장 */
savePrizesBtn.addEventListener('click', async () => {
  prizeSuccess.classList.remove('visible');
  prizeError.classList.remove('visible');

  // 현재 입력값 수집
  const prizes = currentPrizes.map(p => {
    const nameInput = prizeTbody.querySelector(`input[data-grade="${p.grade}"][data-field="name"]`);
    const qtyInput = prizeTbody.querySelector(`input[data-grade="${p.grade}"][data-field="quantity"]`);
    return {
      grade: p.grade,
      name: nameInput ? nameInput.value.trim() : p.name,
      quantity: qtyInput ? parseInt(qtyInput.value, 10) : p.quantity,
    };
  });

  // 검증
  for (const p of prizes) {
    if (!p.name) {
      prizeError.textContent = '경품 이름을 입력해주세요.';
      prizeError.classList.add('visible');
      return;
    }
    if (isNaN(p.quantity) || p.quantity < 0) {
      prizeError.textContent = '수량은 0 이상의 숫자여야 합니다.';
      prizeError.classList.add('visible');
      return;
    }
  }

  savePrizesBtn.disabled = true;
  savePrizesBtn.textContent = '저장 중...';

  try {
    const res = await fetch('/api/admin/prizes', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prizes }),
    });
    const data = await res.json();

    if (data.success) {
      currentPrizes = data.prizes;
      prizeSuccess.classList.add('visible');
      setTimeout(() => prizeSuccess.classList.remove('visible'), 3000);
    } else {
      prizeError.textContent = data.error || '저장 실패';
      prizeError.classList.add('visible');
    }
  } catch {
    prizeError.textContent = '서버 오류가 발생했습니다.';
    prizeError.classList.add('visible');
  } finally {
    savePrizesBtn.disabled = false;
    savePrizesBtn.textContent = '💾 저장';
  }
});

// ─────────────────────────────────────────────
// 당첨자 목록
// ─────────────────────────────────────────────

/** 당첨자 데이터 로드 */
async function loadWinners() {
  try {
    const res = await fetch('/api/admin/winners');
    if (!res.ok) return;
    const data = await res.json();
    renderWinners(data.winners || []);
  } catch (err) {
    console.error('당첨자 로드 오류:', err);
  }
}

/** 당첨자 테이블 렌더링 */
function renderWinners(winners) {
  winnersTbody.innerHTML = '';

  if (!winners || winners.length === 0) {
    winnersEmpty.style.display = 'block';
    return;
  }

  winnersEmpty.style.display = 'none';

  winners.forEach(w => {
    const tr = document.createElement('tr');
    // ISO 날짜 → 한국 형식으로 변환
    const ts = w.timestamp ? formatDate(w.timestamp) : '-';
    tr.innerHTML = `
      <td>${escapeHtml(ts)}</td>
      <td>${escapeHtml(w.name || '-')}</td>
      <td>${escapeHtml(w.phone || '-')}</td>
      <td>${escapeHtml(w.grade || '-')}</td>
      <td>${escapeHtml(w.prizeName || '-')}</td>
    `;
    winnersTbody.appendChild(tr);
  });
}

// ─────────────────────────────────────────────
// 유틸
// ─────────────────────────────────────────────

/** ISO 날짜 → 'YYYY-MM-DD HH:MM:SS' 형식 */
function formatDate(isoStr) {
  try {
    const d = new Date(isoStr);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return isoStr;
  }
}

/** XSS 방지 HTML 이스케이프 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
