const SUPABASE_URL = "https://umzfjxrrotvwcmurzduz.supabase.co";
const SUPABASE_KEY = "sb_publishable_mhR9S6TkYfkI6k8ywXS4Ig_PsfWqX6H";

// 인원·색상·입사일은 Supabase(vacation_members)에서 불러옵니다.
// 연차 일수는 근로기준법 제60조 기준으로 입사일부터 계산합니다.
// 입사일이 없는 사람은 vacation_settings.max_days(연 단위)로 계산합니다.
let PEOPLE = [];
let COLORS = {};
let HIRE = {};
let MAX_DAYS = 12;
let MAX_BUTTONS = 15;

const personButtonsEl = document.getElementById("personButtons");
const durationButtonsEl = document.getElementById("durationButtons");
const resetButton = document.getElementById("resetButton");
const saveButton = document.getElementById("saveButton");
const statusEl = document.getElementById("status");
const calendarEl = document.getElementById("calendar");
const monthTitleEl = document.getElementById("monthTitle");
const legendEl = document.getElementById("legend");
const selectionSummaryEl = document.getElementById("selectionSummary");
const draftListEl = document.getElementById("draftList");
const prevMonthButton = document.getElementById("prevMonth");
const nextMonthButton = document.getElementById("nextMonth");
const balanceBodyEl = document.getElementById("balanceBody");

let vacations = [];
let holidays = {};
let statuses = {};
let current = new Date();
current.setDate(1);
let selectedPerson = "";
let selectedDuration = 1;
let selectedStartDate = "";
let draftPeriods = [];
let saving = false;

init();

function init() {
  renderPersonButtons();
  renderDurationButtons();
  renderLegend();
  renderCalendar();
  renderBalanceTable();
  updateSelectionState();

  prevMonthButton.addEventListener("click", () => {
    current = new Date(current.getFullYear(), current.getMonth() - 1, 1);
    renderCalendar();
  });

  nextMonthButton.addEventListener("click", () => {
    current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    renderCalendar();
  });

  resetButton.addEventListener("click", handleReset);
  saveButton.addEventListener("click", handleSave);
  setupGuide();
  setupTour();

  loadData();
}

/* 따라하기 투어 */

const TOUR_STEPS = [
  {
    targets: ["#personButtons"],
    title: "이름을 누르세요",
    text: "본인 이름을 누르면 이번 연차 기간의 남은 일수가 이름 아래에 보입니다.",
    en: "Select your name. Your remaining days appear under it.",
    wait: "person",
  },
  {
    targets: ["#durationButtons"],
    title: "휴가 일수를 고르세요",
    text: "한 번에 쓸 일수를 고르세요. 남은 일수보다 긴 일수는 회색으로 막혀 있습니다.",
    en: "Choose how many days to take at once. Longer options are disabled.",
    wait: "duration",
  },
  {
    targets: [".calendar-panel"],
    title: "달력에서 시작일을 누르세요",
    text: "시작일을 누르면 주말과 공휴일을 빼고 근무일로 구간이 추가됩니다. ‹ › 버튼으로 달을 넘길 수 있습니다.",
    en: "Click a start date. Weekends and holidays are skipped. Use ‹ › to change months.",
    wait: "period",
  },
  {
    targets: [".selection-bar", "#draftList"],
    title: "선택한 구간을 확인하세요",
    text: "추가한 구간은 아래 목록에 쌓입니다. 잘못 넣은 구간은 삭제를 누르고, 더 쓰려면 일수와 시작일을 다시 고르세요.",
    en: "Added periods are listed here. Remove any you don't want, or add more.",
  },
  {
    targets: ["#saveButton"],
    title: "저장을 누르세요",
    text: "저장을 눌러야 실제로 반영됩니다. 저장하지 않고 나가면 고른 내용이 사라집니다.",
    en: "Click Save to apply. Unsaved selections are lost when you leave.",
    wait: "save",
  },
  {
    targets: ["#balancePanel"],
    title: "연차 현황을 확인하세요",
    text: "직원별 입사일, 이번 연차 기간, 잔여 일수를 볼 수 있습니다. 입사일이 다르면 여기서 고쳐 주세요.",
    en: "Check hire dates and remaining leave here. Fix your hire date if it is wrong.",
    open: "#balancePanel",
  },
];

const tour = { index: -1, spot: null, card: null, frame: 0, periodCount: 0 };

function setupTour() {
  const button = document.getElementById("tourButton");
  if (!button) return;
  button.addEventListener("click", () => startTour());

  // 캡처 단계에서 클릭 대상을 먼저 확인합니다(달력은 클릭 직후 다시 그려지기 때문).
  document.addEventListener("click", (event) => {
    if (tour.index < 0) return;
    const step = TOUR_STEPS[tour.index];
    if (!step.wait || event.target.closest(".tour-card")) return;
    const hit = {
      person: Boolean(event.target.closest(".person-chip")),
      duration: Boolean(event.target.closest(".duration-chip:not(:disabled)")),
      period: Boolean(event.target.closest("#calendar .day:not(:disabled)")),
      save: Boolean(event.target.closest("#saveButton:not(:disabled)")),
    };
    const index = tour.index;
    window.setTimeout(() => {
      if (tour.index !== index || !hit[step.wait]) return;
      if (step.wait === "period" && draftPeriods.length <= tour.periodCount) return;
      nextTourStep();
    }, 0);
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && tour.index >= 0) endTour();
  });

  const reposition = () => {
    if (tour.index < 0) return;
    window.cancelAnimationFrame(tour.frame);
    tour.frame = window.requestAnimationFrame(positionTour);
  };
  window.addEventListener("scroll", reposition, { passive: true });
  window.addEventListener("resize", reposition);
}

function startTour() {
  if (!tour.spot) {
    tour.spot = document.createElement("div");
    tour.spot.className = "tour-spot";
    tour.card = document.createElement("div");
    tour.card.className = "tour-card";
    tour.card.setAttribute("role", "dialog");
    tour.card.setAttribute("aria-live", "polite");
    tour.card.setAttribute("aria-label", "따라하기 / Guided tour");
    document.body.appendChild(tour.spot);
    document.body.appendChild(tour.card);
  }
  showTourStep(0);
}

function showTourStep(index) {
  tour.index = index;
  tour.periodCount = draftPeriods.length;
  const step = TOUR_STEPS[index];
  if (step.open) {
    const panel = document.querySelector(step.open);
    if (panel) panel.open = true;
  }

  const last = index === TOUR_STEPS.length - 1;
  tour.card.innerHTML = `
    <div class="tour-top">
      <span class="tour-count">${index + 1} / ${TOUR_STEPS.length}</span>
      <button class="tour-close" type="button" aria-label="따라하기 닫기 / Close">×</button>
    </div>
    <p class="tour-title">${escapeHtml(step.title)}</p>
    <p class="tour-text">${escapeHtml(step.text)}<span class="en-line">${escapeHtml(step.en)}</span></p>
    ${step.wait ? `<span class="tour-hint">직접 눌러 보세요 · Try it</span>` : ""}
    <div class="tour-actions">
      <button class="tour-prev" type="button" ${index === 0 ? "disabled" : ""}>이전</button>
      <button class="tour-next" type="button">${last ? "완료" : "다음"}</button>
    </div>
  `;
  tour.card.querySelector(".tour-close").addEventListener("click", endTour);
  tour.card.querySelector(".tour-prev").addEventListener("click", () => showTourStep(Math.max(0, tour.index - 1)));
  tour.card.querySelector(".tour-next").addEventListener("click", () => (last ? endTour() : nextTourStep()));

  const first = document.querySelector(step.targets[0]);
  if (first) {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rect = first.getBoundingClientRect();
    const narrow = window.innerWidth < 640;
    const top = narrow
      ? window.scrollY + rect.top - 80
      : window.scrollY + rect.top - Math.max(80, (window.innerHeight - Math.min(rect.height, window.innerHeight - 160)) / 2);
    window.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
  }
  positionTour();
  window.setTimeout(positionTour, 350);
  window.setTimeout(positionTour, 700);
  tour.card.querySelector(".tour-next").focus({ preventScroll: true });
}

function nextTourStep() {
  if (tour.index < 0) return;
  if (tour.index >= TOUR_STEPS.length - 1) {
    endTour();
    return;
  }
  showTourStep(tour.index + 1);
}

function endTour() {
  tour.index = -1;
  if (tour.spot) tour.spot.remove();
  if (tour.card) tour.card.remove();
  tour.spot = null;
  tour.card = null;
  const button = document.getElementById("tourButton");
  if (button) button.focus({ preventScroll: true });
}

function positionTour() {
  if (tour.index < 0 || !tour.spot) return;
  const step = TOUR_STEPS[tour.index];
  const rects = step.targets
    .map((selector) => document.querySelector(selector))
    .filter((el) => el && el.getBoundingClientRect().height > 0)
    .map((el) => el.getBoundingClientRect());
  if (!rects.length) return;

  const pad = 8;
  const box = {
    left: Math.min(...rects.map((r) => r.left)) - pad,
    top: Math.min(...rects.map((r) => r.top)) - pad,
    right: Math.max(...rects.map((r) => r.right)) + pad,
    bottom: Math.max(...rects.map((r) => r.bottom)) + pad,
  };
  Object.assign(tour.spot.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.right - box.left}px`,
    height: `${box.bottom - box.top}px`,
  });

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const card = tour.card.getBoundingClientRect();
  const gap = 14;
  const margin = 12;
  let left;
  let top;

  if (vw < 640) {
    left = margin;
    top = vh - card.height - margin;
  } else if (box.bottom + gap + card.height <= vh - margin) {
    left = box.left;
    top = box.bottom + gap;
  } else if (box.top - gap - card.height >= margin) {
    left = box.left;
    top = box.top - gap - card.height;
  } else if (box.left - gap - card.width >= margin) {
    left = box.left - gap - card.width;
    top = box.top;
  } else if (box.right + gap + card.width <= vw - margin) {
    left = box.right + gap;
    top = box.top;
  } else {
    left = vw - card.width - margin;
    top = vh - card.height - margin;
  }

  left = Math.min(Math.max(margin, left), vw - card.width - margin);
  top = Math.min(Math.max(margin, top), vh - card.height - margin);
  tour.card.style.left = `${left}px`;
  tour.card.style.top = `${top}px`;
}

function setupGuide() {
  const modal = document.getElementById("guideModal");
  const openButton = document.getElementById("helpButton");
  if (!modal || !openButton) return;

  const open = () => {
    if (typeof modal.showModal === "function") modal.showModal();
    else modal.setAttribute("open", "");
  };
  const close = () => {
    if (typeof modal.close === "function") modal.close();
    else modal.removeAttribute("open");
    openButton.focus();
  };

  openButton.addEventListener("click", open);
  document.getElementById("guideClose").addEventListener("click", close);
  document.getElementById("guideOk").addEventListener("click", close);
  modal.addEventListener("click", (event) => {
    if (event.target !== modal) return;
    const rect = modal.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) close();
  });
}

/* 연차 계산 */

function monthsBetween(fromKey, toKey) {
  const [y1, m1, d1] = fromKey.split("-").map(Number);
  const [y2, m2, d2] = toKey.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

function addYearsKey(dateKey, years) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year + years, month - 1, day);
  if (date.getMonth() !== month - 1) date.setDate(0);
  return toDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function entitlementFor(index) {
  if (index <= 0) return 11;
  return Math.min(25, 15 + Math.floor((index - 1) / 2));
}

function bucketFor(name, dateKey) {
  const hire = HIRE[name];
  if (!hire) {
    const year = Number(dateKey.slice(0, 4));
    return { id: `Y${year}`, start: `${year}-01-01`, end: `${year}-12-31`, total: MAX_DAYS, firstYear: false, index: null };
  }
  if (dateKey < hire) return null;
  const index = Math.floor(monthsBetween(hire, dateKey) / 12);
  return {
    id: `K${index}`,
    start: addYearsKey(hire, index),
    end: addDays(addYearsKey(hire, index + 1), -1),
    total: entitlementFor(index),
    firstYear: index === 0,
    index,
  };
}

function currentBucket(name) {
  const today = todayKey();
  return bucketFor(name, today) || bucketFor(name, HIRE[name]);
}

function nextBucket(name) {
  const bucket = currentBucket(name);
  return bucket ? bucketFor(name, addDays(bucket.end, 1)) : null;
}

function periodsFor(name) {
  return name === selectedPerson ? draftPeriods : vacations.filter((vacation) => vacation.name === name);
}

function usedInBucket(name, bucket, periods = periodsFor(name)) {
  if (!bucket) return 0;
  return periods
    .filter((period) => {
      const periodBucket = bucketFor(name, period.startDate);
      return periodBucket && periodBucket.id === bucket.id;
    })
    .reduce((total, period) => total + Number(period.duration || 0), 0);
}

function remainingIn(name, bucket, periods) {
  if (!bucket) return 0;
  return Math.max(0, bucket.total - usedInBucket(name, bucket, periods));
}

function remainingFor(name) {
  return remainingIn(name, currentBucket(name));
}

function accruedFirstYear(name, dateKey) {
  const hire = HIRE[name];
  if (!hire) return 0;
  return Math.max(0, Math.min(11, monthsBetween(hire, dateKey)));
}

function serviceLabel(name) {
  const hire = HIRE[name];
  if (!hire) return "-";
  const today = todayKey();
  if (today < hire) return "입사 전";
  const months = monthsBetween(hire, today);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return `${rest}개월`;
  return rest ? `${years}년 ${rest}개월` : `${years}년`;
}

function checkPlan(name, periods) {
  const today = todayKey();
  const sums = {};

  for (const period of periods) {
    const bucket = bucketFor(name, period.startDate);
    if (!bucket) return "입사일 이전 날짜는 고를 수 없습니다. / Dates before the hire date are not allowed.";
    sums[bucket.id] = sums[bucket.id] || { bucket, used: 0 };
    sums[bucket.id].used += Number(period.duration || 0);
  }

  for (const { bucket, used } of Object.values(sums)) {
    if (used > bucket.total) {
      return `${fullDate(bucket.start)}~${fullDate(bucket.end)} 연차는 ${bucket.total}일입니다. 선택한 일수는 ${used}일입니다. / Leave for this period is ${bucket.total} days (selected ${used}).`;
    }
  }

  if (HIRE[name]) {
    let running = 0;
    const firstYear = periods
      .filter((period) => {
        const bucket = bucketFor(name, period.startDate);
        return bucket && bucket.firstYear;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (const period of firstYear) {
      running += Number(period.duration || 0);
      const accrued = accruedFirstYear(name, period.startDate);
      if (period.startDate >= today && running > accrued) {
        return `입사 1년 미만은 매월 1일씩 연차가 생깁니다. ${shortDate(period.startDate)} 기준 생긴 연차는 ${accrued}일입니다. / In the first year, 1 day is earned per month. ${accrued} days earned by ${shortDate(period.startDate)}.`;
      }
    }
  }

  return "";
}

/* 화면 */

function durationOptions() {
  const options = [{ label: "안씀", value: 0 }];
  for (let day = 1; day <= MAX_BUTTONS; day += 1) {
    options.push({ label: `${day}일`, value: day });
  }
  return options;
}

function renderPersonButtons() {
  personButtonsEl.innerHTML = PEOPLE.map((person) => {
    const color = COLORS[person] || "#3f4a63";
    return `<button class="chip person-chip" type="button" data-person="${escapeHtml(person)}" style="--chip-color:${escapeHtml(color)}"><span class="chip-name">${escapeHtml(person)}</span><span class="chip-sub">${escapeHtml(personSubLabel(person))}</span></button>`;
  }).join("");

  personButtonsEl.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      selectedPerson = button.dataset.person;
      draftPeriods = vacations
        .filter((vacation) => vacation.name === selectedPerson)
        .map((vacation) => ({ ...vacation }));
      selectedStartDate = "";
      selectedDuration = statuses[selectedPerson] === "none" ? 0 : defaultDuration();
      syncControlState();
      renderCalendar();
      updateSelectionState();
    });
  });
}

function personSubLabel(name) {
  if (name === selectedPerson) {
    return selectedDuration === 0 ? "안씀" : `잔여 ${remainingFor(name)}일`;
  }
  return statuses[name] === "none" ? "안씀" : `잔여 ${remainingFor(name)}일`;
}

// 이름 아래 표시되는 잔여 일수(이번 연차 기간)보다 긴 일수는 고를 수 없습니다.
function remainingDays() {
  if (!selectedPerson) return MAX_BUTTONS;
  return remainingIn(selectedPerson, currentBucket(selectedPerson));
}

function defaultDuration() {
  return remainingDays() > 0 ? 1 : null;
}

function syncAvailability() {
  personButtonsEl.querySelectorAll("button").forEach((button) => {
    const sub = button.querySelector(".chip-sub");
    if (sub) sub.textContent = personSubLabel(button.dataset.person);
  });

  const remaining = remainingDays();
  durationButtonsEl.querySelectorAll("button").forEach((button) => {
    const value = Number(button.dataset.duration);
    button.disabled = Boolean(selectedPerson) && value > 0 && value > remaining;
  });
}

function renderDurationButtons() {
  durationButtonsEl.innerHTML = durationOptions().map((duration) => {
    return `<button class="chip duration-chip" type="button" data-duration="${duration.value}">${duration.label}</button>`;
  }).join("");

  durationButtonsEl.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      selectedDuration = Number(button.dataset.duration);
      if (selectedDuration === 0) selectedStartDate = "";
      syncControlState();
      renderCalendar();
      updateSelectionState();
    });
  });
}

function syncControlState() {
  personButtonsEl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("selected", button.dataset.person === selectedPerson);
  });

  durationButtonsEl.querySelectorAll("button").forEach((button) => {
    button.classList.toggle("selected", Number(button.dataset.duration) === selectedDuration);
  });
}

function renderBalanceTable() {
  if (!balanceBodyEl) return;
  if (!PEOPLE.length) {
    balanceBodyEl.innerHTML = "";
    return;
  }

  balanceBodyEl.innerHTML = PEOPLE.map((person) => {
    const color = COLORS[person] || "#3f4a63";
    const hire = HIRE[person] || "";
    const bucket = currentBucket(person);
    const saved = vacations.filter((vacation) => vacation.name === person);
    const used = usedInBucket(person, bucket, saved);
    const left = remainingIn(person, bucket, saved);
    const period = hire ? `${fullDate(bucket.start)}~${fullDate(bucket.end)}` : `${bucket.start.slice(0, 4)}년 (입사일 미입력)`;
    const totalNote = bucket.firstYear ? `<span class="cell-note">매월 1일, 현재 ${accruedFirstYear(person, todayKey())}일 발생</span>` : "";
    return `
      <tr data-person="${escapeHtml(person)}">
        <td><span class="name-cell"><span class="swatch" style="background:${escapeHtml(color)}"></span>${escapeHtml(person)}</span></td>
        <td>
          <span class="hire-cell">
            <input class="hire-input" type="date" value="${escapeHtml(hire)}" aria-label="${escapeHtml(person)} 입사일" />
            <button class="hire-save" type="button" disabled>저장</button>
          </span>
        </td>
        <td>${escapeHtml(serviceLabel(person))}</td>
        <td>${escapeHtml(period)}</td>
        <td><strong>${bucket.total}일</strong>${totalNote}</td>
        <td>${used}일</td>
        <td><strong class="left-days">${left}일</strong></td>
      </tr>
    `;
  }).join("");

  balanceBodyEl.querySelectorAll("tr").forEach((row) => {
    const input = row.querySelector(".hire-input");
    const button = row.querySelector(".hire-save");
    const original = input.value;
    input.addEventListener("input", () => {
      button.disabled = input.value === original;
    });
    button.addEventListener("click", () => saveHireDate(row.dataset.person, input.value, button));
  });
}

async function saveHireDate(name, value, button) {
  button.disabled = true;
  setStatus(`${name} 입사일을 저장하는 중입니다. / Saving hire date.`, "loading");
  try {
    applyData(await rpc("vacation_set_hire_date", { p_name: name, p_hire: value || null }));
    setStatus(`${name} 입사일을 저장하고 연차를 다시 계산했습니다. / Hire date saved and leave recalculated.`, "success");
  } catch (error) {
    button.disabled = false;
    setStatus(error.message || "입사일 저장 중 오류가 발생했습니다. / Could not save the hire date.", "error");
  }
}

async function handleSave() {
  if (saving) return;

  const validationError = validateSave();
  if (validationError) {
    setStatus(validationError, "error");
    return;
  }

  const clearing = selectedDuration === 0;
  saving = true;
  saveButton.disabled = true;
  setStatus("저장 중입니다. / Saving.", "loading");

  try {
    const data = clearing
      ? await rpc("vacation_clear", { p_name: selectedPerson })
      : await rpc("vacation_save", {
        p_name: selectedPerson,
        p_periods: draftPeriods.map(({ startDate, duration }) => ({ startDate, duration })),
      });
    applyData(data);
    setStatus(clearing ? "휴가를 안쓰는 것으로 저장했습니다. / Saved as not using vacation." : "저장했습니다. / Saved.", "success");
  } catch (error) {
    setStatus(error.message || "저장 중 오류가 발생했습니다. / An error occurred while saving.", "error");
  } finally {
    saving = false;
    updateSelectionState();
  }
}

async function handleReset() {
  if (saving) return;
  if (!PEOPLE.includes(selectedPerson)) {
    setStatus("이름을 먼저 선택해주세요. / Select your name first.", "error");
    return;
  }

  saving = true;
  resetButton.disabled = true;
  saveButton.disabled = true;
  setStatus("초기화 중입니다. / Resetting.", "loading");

  try {
    const data = await rpc("vacation_reset", { p_name: selectedPerson });
    draftPeriods = [];
    selectedStartDate = "";
    selectedDuration = 1;
    applyData(data);
    setStatus("초기화했습니다. / Reset complete.", "success");
  } catch (error) {
    setStatus(error.message || "초기화 중 오류가 발생했습니다. / An error occurred while resetting.", "error");
  } finally {
    saving = false;
    updateSelectionState();
  }
}

function removeDraftPeriod(index) {
  draftPeriods.splice(index, 1);
  selectedDuration = defaultDuration();
  syncControlState();
  renderCalendar();
  updateSelectionState();
}

function addSelectedPeriod() {
  const validationError = validatePeriodSelection();
  if (validationError) {
    setStatus(validationError, "error");
    return false;
  }

  const startDate = nextBusinessDate(selectedStartDate);
  const endDate = businessEndDate(startDate, selectedDuration);
  draftPeriods.push({ name: selectedPerson, startDate, duration: selectedDuration, endDate });
  selectedStartDate = "";
  selectedDuration = defaultDuration();
  syncControlState();
  renderCalendar();
  updateSelectionState();
  setStatus("구간을 추가했습니다. 저장을 눌러야 반영됩니다. / Period added. Click Save to apply.", "loading");
  return true;
}

function validatePeriodSelection() {
  if (!PEOPLE.includes(selectedPerson)) return "이름을 먼저 선택해주세요. / Select your name first.";
  if (selectedDuration === 0) return "안씀은 날짜 선택 없이 저장 버튼을 누르세요. / For Not using, click Save without selecting a date.";
  if (remainingDays() === 0) return "남은 연차가 없습니다. 구간을 삭제하면 다시 고를 수 있습니다. / No days left. Remove a period to choose again.";
  if (!Number.isInteger(selectedDuration) || selectedDuration < 1) return "휴가 일수를 선택해주세요. / Select vacation days.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedStartDate)) return "달력에서 시작일을 선택해주세요. / Select a start date on the calendar.";
  const startDate = nextBusinessDate(selectedStartDate);
  if (overlapsExistingDraft(startDate, selectedDuration)) return "이미 선택한 구간과 겹칩니다. / This overlaps with an already selected period.";
  return checkPlan(selectedPerson, draftPeriods.concat([{ startDate, duration: selectedDuration }]));
}

function validateSave() {
  if (!PEOPLE.includes(selectedPerson)) return "이름을 먼저 선택해주세요. / Select your name first.";
  if (selectedDuration === 0) return "";
  if (!draftPeriods.length) return "저장할 휴가 구간을 먼저 추가해주세요. / Add at least one vacation period before saving.";
  return checkPlan(selectedPerson, draftPeriods);
}

async function loadData() {
  setStatus("달력을 불러오는 중입니다. / Loading calendar.", "loading");

  try {
    applyData(await rpc("vacation_data"));
    setStatus(vacations.length ? "달력을 불러왔습니다. / Calendar loaded." : "등록된 휴가가 없습니다. / No vacation periods have been saved yet.", "success");
  } catch (error) {
    setStatus("달력을 불러오지 못했습니다. 잠시 후 다시 시도해주세요. / Failed to load. Please try again shortly.", "error");
  }
}

function applyData(data) {
  if (!data || typeof data !== "object") throw new Error("받은 데이터 형식이 올바르지 않습니다. / Unexpected data.");

  const members = Array.isArray(data.members) ? data.members : [];
  MAX_DAYS = Number(data.maxDays) || MAX_DAYS;
  PEOPLE = members.map((member) => member.name);
  COLORS = members.reduce((map, member) => {
    map[member.name] = member.color;
    return map;
  }, {});
  HIRE = members.reduce((map, member) => {
    map[member.name] = member.hireDate || "";
    return map;
  }, {});
  vacations = Array.isArray(data.vacations) ? data.vacations : [];
  holidays = normalizeHolidays(data.holidays || []);
  statuses = normalizeStatuses(data.statuses || []);

  MAX_BUTTONS = PEOPLE.reduce((max, person) => {
    const now = currentBucket(person);
    const next = nextBucket(person);
    return Math.max(max, now ? now.total : 0, next ? next.total : 0);
  }, MAX_DAYS);

  if (selectedPerson && !PEOPLE.includes(selectedPerson)) {
    selectedPerson = "";
    draftPeriods = [];
  }
  if (selectedPerson) {
    draftPeriods = vacations
      .filter((vacation) => vacation.name === selectedPerson)
      .map((vacation) => ({ ...vacation }));
  }
  if (selectedDuration !== 0 && (selectedDuration === null || selectedDuration > remainingDays())) {
    selectedDuration = defaultDuration();
  }

  document.querySelectorAll(".max-days").forEach((el) => {
    el.textContent = String(MAX_DAYS);
  });

  renderPersonButtons();
  renderDurationButtons();
  renderLegend();
  syncControlState();
  renderCalendar();
  renderBalanceTable();
  updateSelectionState();
}

async function rpc(name, body = {}) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new Error("서버에 연결하지 못했습니다. 네트워크 상태를 확인해주세요. / Could not reach the server. Check the network connection.");
  }

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const message = data && data.message ? data.message : "";
    throw new Error(message || `요청이 실패했습니다. (${response.status}) / Request failed.`);
  }
  return data;
}

function renderLegend() {
  legendEl.innerHTML = PEOPLE.map((person) => {
    return `<span class="legend-item"><span class="swatch" style="background:${escapeHtml(COLORS[person] || "#3f4a63")}"></span>${escapeHtml(person)}</span>`;
  }).join("");
}

function renderCalendar() {
  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startOffset = firstDay.getDay();
  const totalCells = Math.ceil((startOffset + lastDay.getDate()) / 7) * 7;

  monthTitleEl.textContent = `${year}년 ${month + 1}월`;
  calendarEl.innerHTML = "";

  for (let cell = 0; cell < totalCells; cell += 1) {
    const dayNumber = cell - startOffset + 1;
    const inMonth = dayNumber >= 1 && dayNumber <= lastDay.getDate();
    const dateKey = inMonth ? toDateKey(year, month + 1, dayNumber) : "";
    const dayVacations = inMonth ? vacationsForDate(dateKey) : [];
    const holidayName = inMonth ? holidays[dateKey] : "";
    const dayEl = document.createElement("button");

    dayEl.type = "button";
    dayEl.disabled = !inMonth;
    dayEl.className = dayClassName(inMonth, dateKey, dayVacations);
    const dayStyle = dayStyleForDate(dateKey);
    if (dayStyle) dayEl.setAttribute("style", dayStyle);
    dayEl.innerHTML = inMonth
      ? `<span class="day-number">${dayNumber}</span>${holidayName ? `<span class="holiday-name">${escapeHtml(holidayName)}</span>` : ""}<span class="vacation-list">${dayVacations.map(renderVacation).join("")}</span>`
      : "";

    if (inMonth) {
      dayEl.addEventListener("click", () => selectDate(dateKey));
    }

    calendarEl.appendChild(dayEl);
  }
}

function selectDate(dateKey) {
  if (!selectedPerson) {
    setStatus("이름을 먼저 선택해주세요. / Select your name first.", "error");
    return;
  }

  if (selectedDuration === 0) {
    setStatus("안씀은 날짜 선택이 필요 없습니다. 저장 버튼을 누르면 기존 일정이 삭제됩니다. / Not using does not need a date. Save will clear existing periods.", "loading");
    return;
  }

  const adjustedDate = nextBusinessDate(dateKey);
  selectedStartDate = adjustedDate;
  if (adjustedDate !== dateKey) {
    setStatus(`${shortDate(dateKey)}은 쉬는 날이라 ${shortDate(adjustedDate)}부터 계산합니다. / ${shortDate(dateKey)} is a day off, so counting starts from ${shortDate(adjustedDate)}.`, "loading");
  }
  if (!addSelectedPeriod()) {
    selectedStartDate = "";
    renderCalendar();
    updateSelectionState();
  }
}

function dayClassName(inMonth, dateKey, dayVacations = []) {
  const classes = ["day"];
  if (!inMonth) classes.push("muted");
  if (dateKey && isWeekend(dateKey)) classes.push("weekend");
  if (dateKey && holidays[dateKey]) classes.push("holiday");
  if (dateKey === todayKey()) classes.push("today");
  if (dayVacations.length) classes.push("saved-day");
  if (dateKey && isPreviewDate(dateKey)) classes.push("preview");
  if (dateKey && dateKey === selectedStartDate && selectedDuration > 0) classes.push("selected-start");
  return classes.join(" ");
}

function dayStyleForDate(dateKey) {
  if (!dateKey) return "";

  if (isPreviewDate(dateKey) && selectedPerson) {
    const color = COLORS[selectedPerson] || "#2f5bea";
    const rgb = hexToRgb(color);
    if (!rgb) return `--preview-color:${color}`;
    return `--preview-color:${color};--preview-bg:rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`;
  }

  return "";
}

function renderVacation(vacation) {
  const color = COLORS[vacation.name] || "#3f4a63";
  const label = `${vacation.name} ${shortDate(vacation.startDate)}-${shortDate(vacation.endDate)}`;
  const selectedClass = vacation.name === selectedPerson ? " own" : "";
  return `<span class="vacation${selectedClass}" style="background:${escapeHtml(color)}" title="${escapeHtml(label)}">${escapeHtml(vacation.name)}</span>`;
}

function vacationsForDate(dateKey) {
  if (!isBusinessDate(dateKey)) return [];
  return visibleVacations()
    .filter((vacation) => vacation.startDate <= dateKey && vacation.endDate >= dateKey)
    .sort((a, b) => PEOPLE.indexOf(a.name) - PEOPLE.indexOf(b.name));
}

function visibleVacations() {
  if (!selectedPerson) return vacations;
  return vacations
    .filter((vacation) => vacation.name !== selectedPerson)
    .concat(draftPeriods);
}

function overlapsExistingDraft(startDate, duration) {
  const newDates = businessDatesFrom(startDate, duration);
  return draftPeriods.some((period) => {
    const existingDates = businessDatesFrom(period.startDate, period.duration);
    return newDates.some((dateKey) => existingDates.includes(dateKey));
  });
}

function isPreviewDate(dateKey) {
  if (!selectedStartDate || !(selectedDuration > 0)) return false;
  return businessDatesFrom(selectedStartDate, selectedDuration).includes(dateKey);
}

function hexToRgb(hex) {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!match) return null;
  return {
    r: parseInt(match[1], 16),
    g: parseInt(match[2], 16),
    b: parseInt(match[3], 16),
  };
}

function updateSelectionState() {
  renderDraftList();
  syncAvailability();
  const canSave = !saving && !validateSave();
  resetButton.disabled = saving || !PEOPLE.includes(selectedPerson);
  saveButton.disabled = !canSave;

  if (!selectedPerson) {
    selectionSummaryEl.textContent = "이름을 선택한 뒤 달력 날짜를 누르세요. / Select your name, then click a date on the calendar.";
    return;
  }

  if (selectedDuration === 0) {
    selectionSummaryEl.textContent = `${selectedPerson}: 휴가 안씀 / Not using vacation`;
    return;
  }

  const bucket = currentBucket(selectedPerson);
  const used = usedInBucket(selectedPerson, bucket);
  const left = remainingIn(selectedPerson, bucket);
  const range = HIRE[selectedPerson] ? `${fullDate(bucket.start)}~${fullDate(bucket.end)}` : `${bucket.start.slice(0, 4)}년`;
  const accruedNote = bucket.firstYear ? ` 오늘까지 생긴 연차 ${accruedFirstYear(selectedPerson, todayKey())}일.` : "";
  const head = `${selectedPerson}: 이번 연차 기간 ${range}, ${bucket.total}일 중 ${used}일 사용, 잔여 ${left}일.${accruedNote}`;
  const headEn = `Leave year ${range}: ${used} of ${bucket.total} used, ${left} left.`;

  if (remainingDays() === 0) {
    selectionSummaryEl.textContent = `${head} 구간을 삭제하면 다시 고를 수 있습니다. / ${headEn} Remove a period to choose again.`;
    return;
  }

  if (!selectedStartDate) {
    selectionSummaryEl.textContent = `${head} ${selectedDuration}일 구간의 시작일을 달력에서 선택하세요. / ${headEn} Choose the start date for a ${selectedDuration}-day period.`;
    return;
  }

  const endDate = businessEndDate(selectedStartDate, selectedDuration);
  selectionSummaryEl.textContent = `${head} ${shortDate(nextBusinessDate(selectedStartDate))}부터 ${selectedDuration}일 (${shortDate(endDate)}까지) / ${headEn} ${selectedDuration} days from ${shortDate(nextBusinessDate(selectedStartDate))} to ${shortDate(endDate)}`;
}

function renderDraftList() {
  if (!selectedPerson) {
    draftListEl.innerHTML = "";
    return;
  }

  if (selectedDuration === 0) {
    draftListEl.innerHTML = `<p class="draft-empty">저장하면 ${escapeHtml(selectedPerson)}의 기존 휴가가 모두 삭제됩니다. / Saving will clear all existing vacation periods for ${escapeHtml(selectedPerson)}.</p>`;
    return;
  }

  if (!draftPeriods.length) {
    draftListEl.innerHTML = `<p class="draft-empty">아직 추가한 구간이 없습니다. / No periods added yet.</p>`;
    return;
  }

  draftListEl.innerHTML = draftPeriods.map((period, index) => {
    return `
      <div class="draft-item">
        <span>${escapeHtml(period.name)} ${shortDate(period.startDate)}-${shortDate(period.endDate)} (${period.duration}일)</span>
        <button type="button" data-remove-index="${index}">삭제 / Remove</button>
      </div>
    `;
  }).join("");

  draftListEl.querySelectorAll("button[data-remove-index]").forEach((button) => {
    button.addEventListener("click", () => removeDraftPeriod(Number(button.dataset.removeIndex)));
  });
}

/* 날짜 */

function toDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function todayKey() {
  const now = new Date();
  return toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function addDays(dateKey, amount) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return toDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function businessDatesFrom(startDate, duration) {
  const dates = [];
  let cursor = nextBusinessDate(startDate);
  while (dates.length < duration) {
    if (isBusinessDate(cursor)) dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function businessEndDate(startDate, duration) {
  const dates = businessDatesFrom(startDate, duration);
  return dates[dates.length - 1] || startDate;
}

function nextBusinessDate(dateKey) {
  let cursor = dateKey;
  while (!isBusinessDate(cursor)) {
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

function isBusinessDate(dateKey) {
  return !isWeekend(dateKey) && !holidays[dateKey];
}

function isWeekend(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(year, month - 1, day).getDay();
  return weekday === 0 || weekday === 6;
}

function normalizeHolidays(items) {
  return items.reduce((map, item) => {
    if (item && item.date) map[item.date] = item.name || "공휴일";
    return map;
  }, {});
}

function normalizeStatuses(items) {
  return items.reduce((map, item) => {
    if (item && item.name) map[item.name] = item.status;
    return map;
  }, {});
}

function shortDate(dateKey) {
  return dateKey ? dateKey.slice(5).replace("-", ".") : "";
}

function fullDate(dateKey) {
  return dateKey ? dateKey.replace(/-/g, ".") : "";
}

function setStatus(message, type = "") {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`.trim();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}
