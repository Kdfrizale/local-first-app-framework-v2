// Hardware barcode scanners (Bluetooth or USB) pair as a keyboard: they "type" the
// code and usually press Enter. This picks that up anywhere in the app, with no
// field focused, and keeps it out of whatever field happens to be focused.

const TEXT_INPUTS = ['text', 'search', 'tel', 'url', 'email', 'password', 'number', ''];
const editable = (node) =>
  node?.isContentEditable || node?.tagName === 'TEXTAREA' || (node?.tagName === 'INPUT' && TEXT_INPUTS.includes(node.getAttribute('type') ?? ''));

/**
 * `onScan(code)` gets the raw characters. Returns a function that stops listening.
 *   maxGap    longest pause inside one code when no field is focused (ms)
 *   typingGap in a focused field, anything slower than this is a person typing
 *   idle      scanners set up without an Enter suffix finish after this pause
 */
export function listenForScanner(onScan, { minLength = 8, maxGap = 1000, typingGap = 80, idle = 250 } = {}) {
  let code = '';
  let last = 0;
  let slowest = 0;
  let field = null;
  let before;
  let timer;

  const reset = () => {
    clearTimeout(timer);
    code = '';
    field = null;
    slowest = 0;
  };
  const machine = () => slowest <= typingGap;

  function finish() {
    const found = code;
    if (field && before) {
      // The scanner typed into a field: put the field back as it was.
      field.value = before.value;
      if (before.start != null) field.setSelectionRange(before.start, before.end);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    reset();
    onScan(found);
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    const now = event.timeStamp;
    if (code && now - last > maxGap) reset();

    if (event.key === 'Enter' || event.key === 'Tab') {
      if (code.length >= minLength && (!field || machine())) {
        // Otherwise the Enter would press whichever button has focus.
        event.preventDefault();
        event.stopImmediatePropagation();
        finish();
      } else reset();
      return;
    }
    if (event.key === 'Shift') return;
    if (!/^[0-9Xx-]$/.test(event.key)) return reset();

    if (!code) {
      field = editable(event.target) ? event.target : null;
      // Read before the character lands.
      before = field && { value: field.value, start: field.selectionStart, end: field.selectionEnd };
    } else slowest = Math.max(slowest, now - last);
    code += event.key;
    last = now;
    clearTimeout(timer);
    timer = setTimeout(() => code.length >= 10 && machine() && finish(), idle);
  }

  document.addEventListener('keydown', onKey, true);
  return () => {
    reset();
    document.removeEventListener('keydown', onKey, true);
  };
}
