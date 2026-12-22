// #13 Join via QR code (Zaighum)
// Draws a QR code that opens this session. Participants scan it with their phone and
// land on session.html?code=XXXX. Used in the presenter page (presenter.html?code=...).
// Needs the qrcode library (js/vendor/qrcode.js, MIT, "qrcode-generator" 1.4.4).
//
// A phone cannot open "localhost", so the address is editable: the presenter can type
// the address of the computer in the network (e.g. http://192.168.1.20:3000).
//
// Everything is inside a function, so no name can clash with presenter.js.
(function () {
  const code = (new URLSearchParams(window.location.search).get('code') || '').toUpperCase();
  const box = document.getElementById('qr-code');
  const baseInput = document.getElementById('qr-base');
  const hint = document.getElementById('qr-hint');
  const link = document.getElementById('qr-link');
  if (!box || !baseInput || !hint || !link || !code) return;

  // Builds http://host:port/session.html?code=XXXX from the address typed by the presenter
  function buildJoinUrl(address) {
    const url = new URL(address.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('Only http and https addresses are allowed');
    }
    const join = new URL('session.html', url.origin + '/');
    join.searchParams.set('code', code);
    return join.toString();
  }

  // Every dark module becomes a 1x1 square of one SVG path, with a 4-module white border
  function toSvg(text) {
    const qr = qrcode(0, 'M'); // size chosen automatically, medium error correction
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const quiet = 4;
    const size = count + quiet * 2;
    let path = '';
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code to join session ${code}">` +
      `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  }

  function update() {
    try {
      const joinUrl = buildJoinUrl(baseInput.value);
      box.innerHTML = toSvg(joinUrl);
      link.textContent = joinUrl;

      const host = new URL(joinUrl).hostname;
      const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      hint.className = isLocal ? 'qr-hint warning' : 'qr-hint';
      hint.textContent = isLocal
        ? 'Phones cannot open "localhost". Replace it with your computer\'s address in the network, e.g. http://192.168.1.20:3000'
        : '';
    } catch (err) {
      box.innerHTML = '';
      link.textContent = '';
      hint.className = 'qr-hint warning';
      hint.textContent = 'Enter a valid address, e.g. http://192.168.1.20:3000';
    }
  }

  baseInput.value = window.location.origin;
  baseInput.addEventListener('input', update);
  update();
})();