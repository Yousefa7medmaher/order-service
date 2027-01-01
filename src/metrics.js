import client from 'prom-client';

// One registry per process. Prometheus reads it from GET /metrics.
export const register = new client.Registry();
register.setDefaultLabels({ service: 'order-service' });
client.collectDefaultMetrics({ register });

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const SKIP = new Set(['/health', '/ready', '/metrics']);

// Uses the route pattern (/api/cart/update/:productId), never the real URL:
// a label with an ID in it would create a new time series per product.
export function metricsMiddleware(req, res, next) {
  if (SKIP.has(req.path)) return next();
  const stop = httpDuration.startTimer();
  res.on('finish', () => {
    const route = req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched';
    stop({ method: req.method, route, status: res.statusCode });
  });
  next();
}

export async function metricsHandler(_req, res) {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}
