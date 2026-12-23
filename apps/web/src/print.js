import './print.css';

// prints one part of the page and nothing else
export function printOnly(element) {
  element.classList.add('printing');
  try { window.print(); } finally { element.classList.remove('printing'); }
}
