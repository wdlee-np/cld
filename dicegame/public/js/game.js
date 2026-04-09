/**
 * 주사위 게임 - 클라이언트 로직
 * 숫자 선택, 주사위 던지기 API 호출, 애니메이션, 결과 렌더링, 개인정보 제출
 */

// ─────────────────────────────────────────────
// 상태 변수
// ─────────────────────────────────────────────
let selectedNumber = null;   // 선택한 숫자 (1~6)
let currentStreak = 0;       // 현재 연속 적중 횟수
let isRolling = false;       // 애니메이션 진행 중 여부

// ─────────────────────────────────────────────
// DOM 요소
// ─────────────────────────────────────────────
const numberBtns = document.querySelectorAll('.number-btn');
const rollBtn = document.getElementById('roll-btn');
const diceContainer = document.getElementById('dice-container');
const dicePips = document.getElementById('dice-pips');
const diceLabel = document.getElementById('dice-label');
const resultArea = document.getElementById('result-area');
const winResult = document.getElementById('win-result');
const loseResult = document.getElementById('lose-result');
const outResult = document.getElementById('out-result');
const claimForm = document.getElementById('claim-form');
const claimComplete = document.getElementById('claim-complete');
const retryBtn = document.getElementById('retry-btn');
const streakCount = document.getElementById('streak-count');
const submitBtn = document.getElementById('submit-btn');

// ─────────────────────────────────────────────
// 주사위 pip(점) 렌더링
// ─────────────────────────────────────────────

/** 주사위 숫자에 맞게 pip DOM을 생성하여 반환 */
function createDicePips(num) {
  const pipCounts = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };
  const count = pipCounts[num] || 1;
  const div = document.createElement('div');
  div.className = `dice-pips dice-${num}`;
  div.id = 'dice-pips';
  for (let i = 0; i < count; i++) {
    const pip = document.createElement('div');
    pip.className = 'pip';
    div.appendChild(pip);
  }
  return div;
}

/** 주사위 면 업데이트 */
function updateDiceFace(num) {
  const diceFace = document.getElementById('dice-face');
  const oldPips = document.getElementById('dice-pips');
  if (oldPips) oldPips.remove();
  diceFace.appendChild(createDicePips(num));
}

// ─────────────────────────────────────────────
// 연속 적중 뱃지 업데이트
// ─────────────────────────────────────────────
function updateStreakDisplay(streak) {
  currentStreak = streak;
  streakCount.textContent = streak;
  for (let i = 1; i <= 3; i++) {
    const badge = document.getElementById(`badge-${i}`);
    if (badge) {
      badge.classList.toggle('active', i <= streak);
    }
  }
}

// ─────────────────────────────────────────────
// 숫자 선택 처리
// ─────────────────────────────────────────────
numberBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    if (isRolling) return; // 굴리는 중에는 변경 불가

    // 기존 선택 해제
    numberBtns.forEach(b => b.classList.remove('active'));

    // 새 숫자 선택
    selectedNumber = parseInt(btn.dataset.number, 10);
    btn.classList.add('active');

    // 던지기 버튼 활성화
    rollBtn.disabled = false;
  });
});

// ─────────────────────────────────────────────
// 주사위 던지기
// ─────────────────────────────────────────────
rollBtn.addEventListener('click', async () => {
  if (!selectedNumber || isRolling) return;

  isRolling = true;
  rollBtn.disabled = true;

  // 결과 영역 초기화
  hideAllResults();

  // 애니메이션 시작
  diceContainer.classList.add('rolling');
  diceLabel.textContent = '주사위 굴리는 중...';

  try {
    // 서버에 주사위 던지기 요청
    const response = await fetch('/api/roll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected: selectedNumber }),
    });
    const data = await response.json();

    // 최소 1.8초 애니메이션 보장
    await sleep(1800);

    // 애니메이션 종료
    diceContainer.classList.remove('rolling');

    // 결과 주사위 면 표시
    updateDiceFace(data.result);
    diceLabel.textContent = `결과: ${data.result}`;

    // 연속 횟수 업데이트
    updateStreakDisplay(data.streak);

    // 결과 표시
    resultArea.classList.add('visible');

    if (data.win) {
      // 적중 성공
      showWinResult(data);
    } else if (data.outOfStock) {
      // 경품 소진
      showOutOfStockResult(data);
    } else {
      // 실패
      showLoseResult(data);
    }

  } catch (err) {
    console.error('API 오류:', err);
    diceContainer.classList.remove('rolling');
    diceLabel.textContent = '오류가 발생했습니다. 다시 시도해주세요.';
    rollBtn.disabled = false;
    isRolling = false;
  }
});

// ─────────────────────────────────────────────
// 결과 표시 함수
// ─────────────────────────────────────────────

/** 적중 결과 표시 */
function showWinResult(data) {
  const gradeNames = { '1': '1등', '2': '2등', '3': '3등' };
  winResult.style.display = 'block';

  document.getElementById('win-selected').textContent = `선택: ${data.selected}`;
  document.getElementById('win-result-num').textContent = `결과: ${data.result}`;
  document.getElementById('win-grade').textContent = `🏆 ${gradeNames[data.grade]} 당첨!`;
  document.getElementById('win-prize').textContent = `경품: ${data.prizeName}`;

  // 당첨자 폼 노출
  document.getElementById('claim-grade').value = data.grade;
  document.getElementById('claim-prize').value = data.prizeName;
  claimForm.classList.add('visible');

  retryBtn.classList.add('visible');
  isRolling = false;
}

/** 실패 결과 표시 */
function showLoseResult(data) {
  loseResult.style.display = 'block';

  document.getElementById('lose-selected').textContent = `선택: ${data.selected}`;
  document.getElementById('lose-result-num').textContent = `결과: ${data.result}`;

  retryBtn.classList.add('visible');
  isRolling = false;
}

/** 경품 소진 결과 표시 */
function showOutOfStockResult(data) {
  outResult.style.display = 'block';

  document.getElementById('out-selected').textContent = `선택: ${data.selected}`;
  document.getElementById('out-result-num').textContent = `결과: ${data.result}`;

  retryBtn.classList.add('visible');
  isRolling = false;
}

/** 모든 결과 박스 숨기기 */
function hideAllResults() {
  resultArea.classList.remove('visible');
  winResult.style.display = 'none';
  loseResult.style.display = 'none';
  outResult.style.display = 'none';
  claimForm.classList.remove('visible');
  claimComplete.classList.remove('visible');
  retryBtn.classList.remove('visible');

  // 폼 초기화
  document.getElementById('input-name').value = '';
  document.getElementById('input-phone').value = '';
  document.getElementById('input-name').classList.remove('error');
  document.getElementById('input-phone').classList.remove('error');
  document.getElementById('error-name').classList.remove('visible');
  document.getElementById('error-phone').classList.remove('visible');
}

// ─────────────────────────────────────────────
// 개인정보 제출
// ─────────────────────────────────────────────
claimForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const name = document.getElementById('input-name').value.trim();
  const phone = document.getElementById('input-phone').value.trim();
  const grade = document.getElementById('claim-grade').value;
  const prizeName = document.getElementById('claim-prize').value;

  // 입력 검증
  let hasError = false;

  if (name.length < 2) {
    document.getElementById('input-name').classList.add('error');
    document.getElementById('error-name').classList.add('visible');
    hasError = true;
  } else {
    document.getElementById('input-name').classList.remove('error');
    document.getElementById('error-name').classList.remove('visible');
  }

  const phoneRegex = /^01[0-9]-\d{3,4}-\d{4}$/;
  if (!phoneRegex.test(phone)) {
    document.getElementById('input-phone').classList.add('error');
    document.getElementById('error-phone').classList.add('visible');
    hasError = true;
  } else {
    document.getElementById('input-phone').classList.remove('error');
    document.getElementById('error-phone').classList.remove('visible');
  }

  if (hasError) return;

  // 제출 버튼 비활성화 (중복 제출 방지)
  submitBtn.disabled = true;
  submitBtn.textContent = '저장 중...';

  try {
    const response = await fetch('/api/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone, grade, prizeName }),
    });
    const data = await response.json();

    if (data.success) {
      // 폼 숨기고 완료 메시지 표시
      claimForm.classList.remove('visible');
      claimComplete.classList.add('visible');
    } else {
      alert(data.error || '저장 중 오류가 발생했습니다.');
      submitBtn.disabled = false;
      submitBtn.textContent = '경품 신청하기';
    }
  } catch (err) {
    console.error('제출 오류:', err);
    alert('서버 오류가 발생했습니다. 다시 시도해주세요.');
    submitBtn.disabled = false;
    submitBtn.textContent = '경품 신청하기';
  }
});

// ─────────────────────────────────────────────
// 다시 던지기
// ─────────────────────────────────────────────
retryBtn.addEventListener('click', () => {
  // UI 초기화
  selectedNumber = null;
  numberBtns.forEach(b => b.classList.remove('active'));
  rollBtn.disabled = true;
  diceLabel.textContent = '숫자를 선택하고 던지세요!';
  hideAllResults();

  // 주사위 초기 상태 (1면)
  updateDiceFace(1);

  // 폼 버튼 복원
  submitBtn.disabled = false;
  submitBtn.textContent = '경품 신청하기';
});

// ─────────────────────────────────────────────
// 유틸
// ─────────────────────────────────────────────
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─────────────────────────────────────────────
// 초기화
// ─────────────────────────────────────────────
updateDiceFace(1);
updateStreakDisplay(0);
