export const digitsOnly = (s) => String(s ?? '').replace(/[^0-9]/g, '');

export function pinInput(root, { length = 4, onComplete } = {}) {
  if (!root) return;
  let cells = [...root.querySelectorAll('input')];
  if (!cells.length) {
    const row = root.querySelector('.c-pin-input__row') || document.createElement('div');
    row.className = 'c-pin-input__row';
    if (!row.parentNode) root.prepend(row);
    for (let i = 0; i < length; i++) {
      const inp = Object.assign(document.createElement('input'), {
        className: 'c-pin-input__cell', type: 'text', inputMode: 'numeric', maxLength: 1, autocomplete: 'one-time-code'
      });
      inp.setAttribute('aria-label', `PIN digit ${i + 1} of ${length}`);
      row.appendChild(inp);
    }
    cells = [...row.querySelectorAll('input')];
  }
  const check = () => {
    const code = cells.map((c) => c.value).join('');
    if (code.length === cells.length && typeof onComplete === 'function') onComplete(code);
  };
  const fillFrom = (start, raw) => {
    const digits = digitsOnly(raw);
    if (!digits) return;
    const base = digits.length >= cells.length ? 0 : start;
    let last = base;
    for (let k = 0; k < digits.length && base + k < cells.length; k++) {
      cells[base + k].value = digits[k];
      last = base + k;
    }
    cells[Math.min(last + (base + digits.length < cells.length ? 1 : 0), cells.length - 1)].focus();
    check();
  };
  cells.forEach((cell, i) => {
    Object.assign(cell, { inputMode: 'numeric', maxLength: 1, autocomplete: 'one-time-code' });
    cell.addEventListener('input', () => {
      const d = digitsOnly(cell.value);
      if (d.length > 1) return fillFrom(i, d);
      cell.value = d;
      if (d && i + 1 < cells.length) cells[i + 1].focus();
      check();
    });
    cell.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !cell.value && i > 0) {
        e.preventDefault();
        cells[i - 1].value = '';
        cells[i - 1].focus();
      } else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); cells[i - 1].focus(); }
      else if (e.key === 'ArrowRight' && i + 1 < cells.length) { e.preventDefault(); cells[i + 1].focus(); }
    });
    cell.addEventListener('paste', (e) => {
      e.preventDefault();
      fillFrom(i, e.clipboardData?.getData('text') || '');
    });
  });
}

// The eye beside a password. The field may not exist yet, so it is asked for.
export function showHide(eye, field) {
  eye.addEventListener("click", () => {
    const input = field();
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    eye.setAttribute("aria-pressed", show);
    eye.querySelector("use").setAttribute("href", `/icons-v3.svg#${show ? "eye-off" : "eye"}`);
  });
}

export function copyLink(button, text) {
  if (!button) return;
  const wrap = button.closest('.c-copy-link');
  const label = button.querySelector('.c-copy-link__label') || button.querySelector('span') || button;
  let timer = 0;
  button.addEventListener('click', () => {
    const value = text ?? wrap?.querySelector('.c-copy-link__url')?.textContent?.trim() ?? '';
    navigator.clipboard?.writeText(value)?.catch?.(() => {});
    if (wrap) wrap.setAttribute('data-copied', '');
    label.textContent = 'Copied';
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (wrap) wrap.removeAttribute('data-copied');
      label.textContent = 'Copy';
    }, 1600);
  });
}
