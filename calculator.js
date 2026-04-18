/* ==========================================================================
   calculator.js — Lógica de la Calculadora de Macros
   Vanilla JS (ES6+) · Funciones puras + controller del wizard + animaciones
   ========================================================================== */

'use strict';

/* ==========================================================================
   1 · Funciones de conversión de unidades
   ========================================================================== */

/** @param {number} lb @returns {number} kg */
const lbToKg = (lb) => lb * 0.45359237;

/** @param {number} kg @returns {number} lb */
const kgToLb = (kg) => kg / 0.45359237;

/** @param {number} inches @returns {number} cm */
const inToCm = (inches) => inches * 2.54;

/** @param {number} cm @returns {number} pulgadas totales */
const cmToIn = (cm) => cm / 2.54;

/** @param {number} ft @param {number} inches @returns {number} cm */
const ftInToCm = (ft, inches) => inToCm(ft * 12 + inches);

/** Utilidad numérica genérica */
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const round1 = (v) => Math.round(v * 10) / 10;

/* ==========================================================================
   2 · Cálculos nutricionales (funciones puras)
   ========================================================================== */

/**
 * Calcula el IMC y devuelve valor, categoría y rango ideal.
 * @param {number} weightKg
 * @param {number} heightCm
 */
function calcBMI(weightKg, heightCm) {
  const heightM = heightCm / 100;
  const value = weightKg / (heightM * heightM);
  return {
    value: round1(value),
    category: bmiCategory(value),
    idealMin: round1(18.5 * heightM * heightM),
    idealMax: round1(24.9 * heightM * heightM),
  };
}

/**
 * Clasificación OMS por rango de IMC.
 * @param {number} bmi
 */
function bmiCategory(bmi) {
  if (bmi < 18.5) return { label: 'Bajo peso',    key: 'under'  };
  if (bmi < 25)   return { label: 'Normal',       key: 'normal' };
  if (bmi < 30)   return { label: 'Sobrepeso',    key: 'over'   };
  if (bmi < 35)   return { label: 'Obesidad I',   key: 'obese1' };
  if (bmi < 40)   return { label: 'Obesidad II',  key: 'obese2' };
  return           { label: 'Obesidad III', key: 'obese3' };
}

/**
 * Posición del puntero sobre el gauge (0-100%).
 * Los tramos están alineados con los `flex` de `.bmi-gauge__segment` en CSS.
 * @param {number} bmi
 */
function bmiPointerPercent(bmi) {
  if (bmi < 18.5) return clamp((bmi - 10) / 8.5 * 37, 0, 37);
  if (bmi < 25)   return 37 + (bmi - 18.5) / 6.5 * 13;
  if (bmi < 30)   return 50 + (bmi - 25)   / 5   * 10;
  if (bmi < 35)   return 60 + (bmi - 30)   / 5   * 10;
  if (bmi < 40)   return 70 + (bmi - 35)   / 5   * 10;
  return clamp(80 + (bmi - 40) / 10 * 20, 80, 100);
}

/**
 * TMB — Fórmula Mifflin-St Jeor (la más precisa para adultos sanos).
 * @param {number} weightKg
 * @param {number} heightCm
 * @param {number} age
 * @param {'male'|'female'} sex
 */
function calcBMR(weightKg, heightCm, age, sex) {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

/** TDEE = TMB × factor de actividad */
const calcTDEE = (bmr, activityFactor) => bmr * activityFactor;

/** Factores de ajuste calórico según objetivo */
const GOAL_FACTORS = Object.freeze({
  'lose-fast':   0.70, // déficit 30%
  'lose':        0.80, // déficit 20%
  'maintain':    1.00,
  'gain-muscle': 1.10, // superávit 10%
  'gain-mass':   1.20, // superávit 20%
});

/** Distribución de macros por objetivo (porcentajes en fracción) */
const MACRO_DISTRIBUTIONS = Object.freeze({
  'lose-fast':   { protein: 0.35, carbs: 0.35, fat: 0.30 },
  'lose':        { protein: 0.35, carbs: 0.35, fat: 0.30 },
  'maintain':    { protein: 0.30, carbs: 0.40, fat: 0.30 },
  'gain-muscle': { protein: 0.30, carbs: 0.45, fat: 0.25 },
  'gain-mass':   { protein: 0.30, carbs: 0.45, fat: 0.25 },
});

/** Calorías objetivo = TDEE × factor del objetivo */
const calcTargetCalories = (tdee, goal) => tdee * GOAL_FACTORS[goal];

/**
 * Reparto de macros en gramos según objetivo.
 * Equivalencias energéticas: 1g prot = 4 kcal · 1g carb = 4 kcal · 1g grasa = 9 kcal
 * @param {number} targetCalories
 * @param {keyof MACRO_DISTRIBUTIONS} goal
 */
function calcMacros(targetCalories, goal) {
  const d = MACRO_DISTRIBUTIONS[goal];
  return {
    protein: { pct: Math.round(d.protein * 100), g: Math.round(targetCalories * d.protein / 4) },
    carbs:   { pct: Math.round(d.carbs   * 100), g: Math.round(targetCalories * d.carbs   / 4) },
    fat:     { pct: Math.round(d.fat     * 100), g: Math.round(targetCalories * d.fat     / 9) },
  };
}

/* ==========================================================================
   3 · DOM helpers + animación de contadores
   ========================================================================== */

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/**
 * Anima un número de 0 al valor objetivo usando requestAnimationFrame.
 * @param {HTMLElement} el
 * @param {number} targetValue
 * @param {number} [duration] ms
 * @param {number} [decimals]
 */
function animateCounter(el, targetValue, duration = 800, decimals = 0) {
  if (!el) return;
  // Respetar preferencia de reducir movimiento
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    el.textContent = formatNum(targetValue, decimals);
    return;
  }
  const start = performance.now();
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  function frame(now) {
    const t = Math.min((now - start) / duration, 1);
    const value = targetValue * easeOutCubic(t);
    el.textContent = formatNum(value, decimals);
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function formatNum(v, decimals) {
  if (decimals > 0) return v.toFixed(decimals);
  return Math.round(v).toLocaleString('es-ES');
}

/* ==========================================================================
   4 · Estado de la aplicación
   ========================================================================== */

const state = {
  currentStep: 1,
  weightUnit: 'kg',
  heightUnit: 'cm',
  step1: null,
  bmr: null,
  tdee: null,
  target: null,
  goal: null,
  macros: null,
};

/* ==========================================================================
   5 · Toggles de unidades (kg/lb · cm/ft)
   ========================================================================== */

function setupWeightToggle() {
  $$('.toggle__btn[data-target="weight-unit"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const newUnit = btn.dataset.unit;
      if (newUnit === state.weightUnit) return;

      const input = $('#weight');
      if (input.value !== '') {
        const v = parseFloat(input.value);
        const converted = newUnit === 'kg' ? lbToKg(v) : kgToLb(v);
        input.value = round1(converted);
      }
      state.weightUnit = newUnit;
      input.placeholder = newUnit === 'kg' ? '70' : '154';

      $$('.toggle__btn[data-target="weight-unit"]').forEach(b => {
        b.classList.toggle('toggle__btn--active', b.dataset.unit === newUnit);
      });
      tryLiveRenderBMI();
    });
  });
}

function setupHeightToggle() {
  $$('.toggle__btn[data-target="height-unit"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const newUnit = btn.dataset.unit;
      if (newUnit === state.heightUnit) return;

      const cmWrap = $('[data-height-wrap="cm"]');
      const ftWrap = $('[data-height-wrap="ft"]');
      const cmInput = $('#height-cm');
      const ftInput = $('#height-ft');
      const inInput = $('#height-in');

      if (newUnit === 'ft') {
        // cm → ft/in
        if (cmInput.value !== '') {
          const totalIn = cmToIn(parseFloat(cmInput.value));
          const ft = Math.floor(totalIn / 12);
          const inch = Math.round(totalIn - ft * 12);
          ftInput.value = ft;
          inInput.value = inch;
        }
        cmWrap.classList.add('field__row--hidden');
        cmWrap.setAttribute('aria-hidden', 'true');
        ftWrap.classList.remove('field__row--hidden');
        ftWrap.setAttribute('aria-hidden', 'false');
      } else {
        // ft/in → cm
        if (ftInput.value !== '' || inInput.value !== '') {
          const ft = parseFloat(ftInput.value) || 0;
          const inch = parseFloat(inInput.value) || 0;
          cmInput.value = round1(ftInToCm(ft, inch));
        }
        ftWrap.classList.add('field__row--hidden');
        ftWrap.setAttribute('aria-hidden', 'true');
        cmWrap.classList.remove('field__row--hidden');
        cmWrap.setAttribute('aria-hidden', 'false');
      }

      state.heightUnit = newUnit;
      $$('.toggle__btn[data-target="height-unit"]').forEach(b => {
        b.classList.toggle('toggle__btn--active', b.dataset.unit === newUnit);
      });
      tryLiveRenderBMI();
    });
  });
}

/* ==========================================================================
   6 · Validación de pasos
   ========================================================================== */

function setError(inputEl, errorEl, msg) {
  if (inputEl) inputEl.classList.toggle('field__input--error', !!msg);
  if (errorEl) errorEl.textContent = msg || '';
}

function validateStep1() {
  const wEl = $('#weight');
  const hCmEl = $('#height-cm');
  const hFtEl = $('#height-ft');
  const ageEl = $('#age');

  // Limpiar errores previos
  setError(wEl, $('#weight-error'), '');
  setError(hCmEl, $('#height-error'), '');
  setError(ageEl, $('#age-error'), '');

  let ok = true;

  // Peso (convertido a kg)
  let weight = parseFloat(wEl.value);
  if (state.weightUnit === 'lb' && !isNaN(weight)) weight = lbToKg(weight);
  if (isNaN(weight) || weight < 20 || weight > 400) {
    setError(wEl, $('#weight-error'), 'Ingresa un peso válido');
    ok = false;
  }

  // Altura (convertida a cm)
  let heightCm;
  if (state.heightUnit === 'cm') {
    heightCm = parseFloat(hCmEl.value);
  } else {
    const ft = parseFloat(hFtEl.value) || 0;
    const inch = parseFloat($('#height-in').value) || 0;
    heightCm = ftInToCm(ft, inch);
  }
  if (isNaN(heightCm) || heightCm < 100 || heightCm > 250) {
    setError(state.heightUnit === 'cm' ? hCmEl : hFtEl, $('#height-error'), 'Ingresa una altura válida');
    ok = false;
  }

  // Edad
  const age = parseInt(ageEl.value, 10);
  if (isNaN(age) || age < 15 || age > 100) {
    setError(ageEl, $('#age-error'), 'Edad entre 15 y 100 años');
    ok = false;
  }

  // Sexo
  const sex = $('input[name="sex"]:checked')?.value;
  if (!sex) {
    // No hay campo de error dedicado; resaltar el grupo con un alert
    alertMissing('Selecciona tu sexo');
    ok = false;
  }

  return ok ? { weight, heightCm, age, sex } : null;
}

function validateStep2() {
  const activity = parseFloat($('#activity').value);
  const goal = $('input[name="goal"]:checked')?.value;

  if (isNaN(activity)) { alertMissing('Selecciona tu nivel de actividad'); return null; }
  if (!goal)           { alertMissing('Selecciona tu objetivo'); return null; }

  return { activity, goal };
}

/** Toast sencillo para errores sin campo específico */
let alertTimeout;
function alertMissing(msg) {
  let toast = $('#wizard-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'wizard-toast';
    toast.setAttribute('role', 'alert');
    toast.style.cssText = `
      position: fixed; bottom: 1rem; left: 50%; transform: translateX(-50%);
      background: var(--color-error); color: #fff;
      padding: 0.75rem 1.25rem; border-radius: 4px;
      font-size: 0.875rem; z-index: 100;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      opacity: 0; transition: opacity 0.3s ease;
    `;
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.style.opacity = '1';
  clearTimeout(alertTimeout);
  alertTimeout = setTimeout(() => { toast.style.opacity = '0'; }, 2500);
}

/* ==========================================================================
   7 · Render de resultados
   ========================================================================== */

function renderBMI(data) {
  const bmi = calcBMI(data.weight, data.heightCm);
  const card = $('#bmi-result');
  const firstShow = card.hidden;
  card.hidden = false;

  if (firstShow) {
    animateCounter($('#bmi-value'), bmi.value, 800, 1);
  } else {
    $('#bmi-value').textContent = bmi.value.toFixed(1);
  }
  $('#bmi-category').textContent = bmi.category.label;
  $('#bmi-pointer').style.left = bmiPointerPercent(bmi.value) + '%';
  $('#ideal-weight').textContent = `${bmi.idealMin}–${bmi.idealMax} kg`;
}

function renderTDEE(step1, step2) {
  state.bmr    = calcBMR(step1.weight, step1.heightCm, step1.age, step1.sex);
  state.tdee   = calcTDEE(state.bmr, step2.activity);
  state.target = calcTargetCalories(state.tdee, step2.goal);
  state.goal   = step2.goal;

  const card = $('#tdee-result');
  const firstShow = card.hidden;
  card.hidden = false;

  if (firstShow) {
    animateCounter($('#bmr-value'),    Math.round(state.bmr));
    animateCounter($('#tdee-value'),   Math.round(state.tdee));
    animateCounter($('#target-value'), Math.round(state.target));
  } else {
    $('#bmr-value').textContent    = Math.round(state.bmr).toLocaleString('es-ES');
    $('#tdee-value').textContent   = Math.round(state.tdee).toLocaleString('es-ES');
    $('#target-value').textContent = Math.round(state.target).toLocaleString('es-ES');
  }
}

/* ---------- Live render: muestra la tarjeta de resultados en cuanto los
   datos son válidos, sin esperar a que el usuario pulse "Siguiente". ---------- */

function getValidStep1Data() {
  let weight = parseFloat($('#weight').value);
  if (state.weightUnit === 'lb' && !isNaN(weight)) weight = lbToKg(weight);

  let heightCm;
  if (state.heightUnit === 'cm') {
    heightCm = parseFloat($('#height-cm').value);
  } else {
    const ft = parseFloat($('#height-ft').value) || 0;
    const inch = parseFloat($('#height-in').value) || 0;
    heightCm = (ft > 0 || inch > 0) ? ftInToCm(ft, inch) : NaN;
  }

  const age = parseInt($('#age').value, 10);
  const sex = $('input[name="sex"]:checked')?.value;

  const valid =
    !isNaN(weight)   && weight   >= 20  && weight   <= 400 &&
    !isNaN(heightCm) && heightCm >= 100 && heightCm <= 250 &&
    !isNaN(age)      && age      >= 15  && age      <= 100 &&
    !!sex;

  return valid ? { weight, heightCm, age, sex } : null;
}

function tryLiveRenderBMI() {
  const data = getValidStep1Data();
  if (data) {
    state.step1 = data;
    renderBMI(data);
    // Si ya hay datos en el paso 2, refresca el TDEE también
    tryLiveRenderTDEE();
  } else {
    $('#bmi-result').hidden = true;
  }
}

function tryLiveRenderTDEE() {
  if (!state.step1) { $('#tdee-result').hidden = true; return; }
  const activity = parseFloat($('#activity').value);
  const goal = $('input[name="goal"]:checked')?.value;
  if (isNaN(activity) || !goal) {
    $('#tdee-result').hidden = true;
    return;
  }
  renderTDEE(state.step1, { activity, goal });
}

function renderMacros() {
  const macros = calcMacros(state.target, state.goal);
  state.macros = macros;

  animateCounter($('#donut-kcal'), Math.round(state.target));
  animateCounter($('#protein-g'),  macros.protein.g);
  animateCounter($('#carbs-g'),    macros.carbs.g);
  animateCounter($('#fat-g'),      macros.fat.g);

  $('#protein-pct').textContent = macros.protein.pct + '%';
  $('#carbs-pct').textContent   = macros.carbs.pct   + '%';
  $('#fat-pct').textContent     = macros.fat.pct     + '%';

  // Equivalencias
  $('#equiv-chicken').textContent = (macros.protein.g / 30).toFixed(1);
  $('#equiv-rice').textContent    = (macros.carbs.g   / 45).toFixed(1);
  $('#equiv-oil').textContent     = (macros.fat.g     / 14).toFixed(1);

  // Delegar la dona a chart.js (si está cargado)
  if (typeof window.drawMacroDonut === 'function') {
    window.drawMacroDonut($('#macro-donut'), {
      protein: macros.protein.g,
      carbs:   macros.carbs.g,
      fat:     macros.fat.g,
    });
  }
}

/* ==========================================================================
   8 · Controller del wizard
   ========================================================================== */

function showStep(n) {
  $$('.step').forEach(s => {
    const step = parseInt(s.dataset.step, 10);
    s.hidden = step !== n;
    s.classList.toggle('step--active', step === n);
  });
  $$('.progress__step').forEach(el => {
    const step = parseInt(el.dataset.step, 10);
    el.classList.toggle('progress__step--active', step === n);
    el.classList.toggle('progress__step--done', step < n);
  });
  state.currentStep = n;

  // Botones
  $('#btn-prev').disabled = n === 1;
  $('#btn-next').hidden = n === 3; // en paso 3 se usa el botón "Empezar de nuevo"

  // Scroll suave al tope del wizard en móvil
  if (window.innerWidth < 768) {
    $('.wizard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function nextStep() {
  if (state.currentStep === 1) {
    const data = validateStep1();
    if (!data) return;
    state.step1 = data;
    renderBMI(data);
    showStep(2);
  } else if (state.currentStep === 2) {
    const data = validateStep2();
    if (!data) return;
    renderTDEE(state.step1, data);
    showStep(3);
    // Esperar al siguiente frame para que el canvas esté visible
    requestAnimationFrame(renderMacros);
  }
}

function prevStep() {
  if (state.currentStep > 1) showStep(state.currentStep - 1);
}

function restart() {
  $('#macro-form').reset();
  $('#bmi-result').hidden = true;
  $('#tdee-result').hidden = true;

  // Reset estado
  Object.assign(state, {
    currentStep: 1,
    weightUnit: 'kg',
    heightUnit: 'cm',
    step1: null, bmr: null, tdee: null, target: null, goal: null, macros: null,
  });

  // Reset toggles visuales
  $$('.toggle__btn').forEach(b => {
    const active = b.dataset.unit === 'kg' || b.dataset.unit === 'cm';
    b.classList.toggle('toggle__btn--active', active);
  });
  $('[data-height-wrap="cm"]').classList.remove('field__row--hidden');
  $('[data-height-wrap="cm"]').setAttribute('aria-hidden', 'false');
  $('[data-height-wrap="ft"]').classList.add('field__row--hidden');
  $('[data-height-wrap="ft"]').setAttribute('aria-hidden', 'true');

  // Limpiar errores
  $$('.field__input--error').forEach(el => el.classList.remove('field__input--error'));
  $$('.field__error').forEach(el => (el.textContent = ''));

  showStep(1);
}

/* ==========================================================================
   9 · Inicialización
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  setupWeightToggle();
  setupHeightToggle();

  $('#btn-next').addEventListener('click', nextStep);
  $('#btn-prev').addEventListener('click', prevStep);
  $('#btn-restart').addEventListener('click', restart);

  // Live render paso 1 — IMC en tiempo real
  ['#weight', '#height-cm', '#height-ft', '#height-in', '#age'].forEach(sel => {
    const el = $(sel);
    if (el) el.addEventListener('input', tryLiveRenderBMI);
  });
  $$('input[name="sex"]').forEach(r => r.addEventListener('change', tryLiveRenderBMI));

  // Live render paso 2 — TDEE en tiempo real
  $('#activity').addEventListener('change', tryLiveRenderTDEE);
  $$('input[name="goal"]').forEach(r => r.addEventListener('change', tryLiveRenderTDEE));

  // Permitir avanzar con Enter desde los inputs del paso actual
  $('#macro-form').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      nextStep();
    }
  });
});

// Exponer estado para depuración y para chart.js
window.MacroCalc = { state, calcBMI, calcBMR, calcTDEE, calcMacros };
