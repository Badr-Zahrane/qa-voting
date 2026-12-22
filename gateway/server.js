// API gateway: the only entry point for the browser (port 3000).
// - serves the user interface (public/)
// - forwards every /api/... request to the right backend service
// Services talk to each other directly (e.g. insights -> qa), never through the gateway.
const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const SERVICES = {
  qa: process.env.QA_SERVICE_URL || 'http://localhost:3001',
  insights: process.env.INSIGHTS_SERVICE_URL || 'http://localhost:3002',
};

// Which service handles which path (first match wins)
const ROUTES = [
  { prefix: '/api/insights', service: 'insights' }, // #17 Top questions chart
  { prefix: '/api/sessions', service: 'qa' },       // sessions, questions, presenter, AI analysis
  { prefix: '/api/questions', service: 'qa' },      // votes
  { prefix: '/api/presenters', service: 'qa' },     // #15 presenter login
];

// Headers the browser may send to the services
const FORWARDED_HEADERS = ['content-type', 'x-presenter-key', 'x-voter-id', 'authorization'];

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Keep the body as raw bytes: the gateway does not need to understand it
app.use('/api', express.raw({ type: '*/*', limit: '1mb' }));

app.use('/api', async (req, res) => {
  const route = ROUTES.find((r) => req.originalUrl.startsWith(r.prefix));
  if (!route) {
    return res.status(404).json({ error: 'Unknown API path' });
  }

  const headers = {};
  for (const h of FORWARDED_HEADERS) {
    if (req.headers[h]) headers[h] = req.headers[h];
  }
  const hasBody = !['GET', 'HEAD'].includes(req.method) && Buffer.isBuffer(req.body) && req.body.length > 0;

  try {
    const upstream = await fetch(SERVICES[route.service] + req.originalUrl, {
      method: req.method,
      headers,
      body: hasBody ? req.body : undefined,
      signal: AbortSignal.timeout(35000),
    });
    res.status(upstream.status);
    const type = upstream.headers.get('content-type');
    if (type) res.set('Content-Type', type);
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    console.error(`${route.service} service error:`, err.message);
    res.status(502).json({ error: `The ${route.service} service is not available` });
  }
});

app.listen(PORT, () => {
  console.log(`Gateway running on http://localhost:${PORT}`);
});
