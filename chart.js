/* ==========================================================================
   chart.js — Gráfico de dona para macronutrientes
   Canvas API puro · Sin librerías externas · Animación 800ms
   ========================================================================== */

'use strict';

(function () {

  /** Colores de cada macro (sincronizados con las variables CSS) */
  const COLORS = {
    protein: '#16a34a', // verde
    carbs:   '#3b82f6', // azul
    fat:     '#f59e0b', // naranja
  };

  /** Configuración visual de la dona */
  const CONFIG = {
    thickness: 30,      // grosor del anillo en px (tamaño lógico)
    gap: 0.02,          // espacio angular entre sectores (en radianes)
    startAngle: -Math.PI / 2, // arrancar desde arriba (12 en punto)
    animationMs: 800,
    minVisibleRatio: 0.001,   // evita sectores invisibles si algún macro es 0
  };

  /**
   * Ajusta el canvas a la resolución real del dispositivo para que se vea
   * nítido en pantallas retina sin cambiar su tamaño visual.
   * @param {HTMLCanvasElement} canvas
   * @returns {{ ctx: CanvasRenderingContext2D, size: number }}
   */
  function setupHiDPI(canvas) {
    const dpr = window.devicePixelRatio || 1;
    // Tamaño lógico: se fija la 1ª vez leyendo el atributo original del HTML
    // y se guarda en dataset. Así evitamos que `canvas.width = size*dpr`
    // contamine la lectura en la siguiente ejecución (el bug del tamaño que crece).
    let size = parseInt(canvas.dataset.logicalSize, 10);
    if (!size) {
      size = parseInt(canvas.getAttribute('width'), 10) || canvas.clientWidth || 200;
      canvas.dataset.logicalSize = size;
    }

    // Asignar dimensiones reales en píxeles físicos
    canvas.width  = size * dpr;
    canvas.height = size * dpr;
    // Mantener el tamaño visual mediante CSS
    canvas.style.width  = size + 'px';
    canvas.style.height = size + 'px';

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    return { ctx, size };
  }

  /**
   * Dibuja un sector de dona (anillo).
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} cx centro X
   * @param {number} cy centro Y
   * @param {number} outerR radio exterior
   * @param {number} innerR radio interior
   * @param {number} startA ángulo inicial (rad)
   * @param {number} endA   ángulo final (rad)
   * @param {string} color
   */
  function drawArc(ctx, cx, cy, outerR, innerR, startA, endA, color) {
    if (endA - startA <= 0) return;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startA, endA, false);
    ctx.arc(cx, cy, innerR, endA, startA, true);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** easing suave para la animación */
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  /**
   * API pública: dibuja la dona de macros con animación progresiva.
   * @param {HTMLCanvasElement} canvas
   * @param {{protein:number, carbs:number, fat:number}} data gramos de cada macro
   */
  function drawMacroDonut(canvas, data) {
    if (!canvas || !canvas.getContext) return;

    const { ctx, size } = setupHiDPI(canvas);
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size / 2 - 4;
    const innerR = outerR - CONFIG.thickness;

    // Convertir gramos a calorías para representar su peso visual real
    // (1g prot = 4 kcal · 1g carbs = 4 kcal · 1g grasa = 9 kcal)
    const values = {
      protein: Math.max(data.protein * 4, CONFIG.minVisibleRatio),
      carbs:   Math.max(data.carbs   * 4, CONFIG.minVisibleRatio),
      fat:     Math.max(data.fat     * 9, CONFIG.minVisibleRatio),
    };
    const total = values.protein + values.carbs + values.fat;

    // Fracciones angulares (en radianes)
    const slices = [
      { key: 'protein', angle: (values.protein / total) * (Math.PI * 2), color: COLORS.protein },
      { key: 'carbs',   angle: (values.carbs   / total) * (Math.PI * 2), color: COLORS.carbs   },
      { key: 'fat',     angle: (values.fat     / total) * (Math.PI * 2), color: COLORS.fat     },
    ];

    // Respetar preferencia del usuario
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      renderFrame(1);
      return;
    }

    const start = performance.now();

    function animate(now) {
      const t = Math.min((now - start) / CONFIG.animationMs, 1);
      renderFrame(easeOutCubic(t));
      if (t < 1) requestAnimationFrame(animate);
    }

    /**
     * Dibuja un fotograma: 0 = nada dibujado, 1 = dona completa.
     * Se avanza barriendo los sectores en orden.
     * @param {number} progress 0..1
     */
    function renderFrame(progress) {
      ctx.clearRect(0, 0, size, size);

      // Fondo gris muy suave para que se distinga el anillo incluso vacío
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
      ctx.closePath();
      ctx.fillStyle = '#f3f4f6';
      ctx.fill();

      const totalSweep = Math.PI * 2 * progress;
      let cursor = CONFIG.startAngle;
      let remaining = totalSweep;

      for (const slice of slices) {
        if (remaining <= 0) break;
        const draw = Math.min(slice.angle, remaining);
        drawArc(
          ctx, cx, cy, outerR, innerR,
          cursor + CONFIG.gap / 2,
          cursor + draw - CONFIG.gap / 2,
          slice.color
        );
        cursor   += slice.angle;
        remaining -= slice.angle;
      }
    }

    requestAnimationFrame(animate);
  }

  // Exponer al scope global para que calculator.js pueda invocarla
  window.drawMacroDonut = drawMacroDonut;

})();
