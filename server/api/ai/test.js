import { handler, requireUser, admin, only } from '../_lib/auth.js';

const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

export default handler(async (req, res) => {
  if (!only(req, res, 'POST')) return;

  const user = await requireUser(req);
  await admin(user);

  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return res.status(503).json({
      ok: false,
      code: 'NVIDIA_API_KEY_MISSING',
      error: 'No está configurada NVIDIA_API_KEY en el entorno de esta implementación de Vercel.'
    });
  }

  const configuredModel = process.env.NVIDIA_MODEL || DEFAULT_MODEL;
  const model = configuredModel.trim().slice(0, 160);
  const startedAt = Date.now();

  let response;
  try {
    response = await fetch(NVIDIA_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: 'Eres el asistente de diagnóstico de Refrigeración 360. Responde en español, de forma breve y clara. Esta es únicamente una prueba de conectividad; no afirmes haber realizado acciones externas.'
          },
          {
            role: 'user',
            content: 'Responde exactamente: CONEXION NVIDIA OK - Refrigeración 360.'
          }
        ],
        temperature: 0.2,
        max_tokens: 100,
        stream: false
      }),
      signal: AbortSignal.timeout(25000)
    });
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return res.status(502).json({
      ok: false,
      code: timeout ? 'NVIDIA_TIMEOUT' : 'NVIDIA_NETWORK_ERROR',
      error: timeout
        ? 'NVIDIA tardó demasiado en responder. Intenta nuevamente.'
        : 'No fue posible establecer conexión con NVIDIA desde Vercel.'
    });
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const status = response.status;
    const code = status === 401 || status === 403
      ? 'NVIDIA_AUTH_ERROR'
      : status === 404
        ? 'NVIDIA_MODEL_NOT_FOUND'
        : status === 429
          ? 'NVIDIA_RATE_LIMIT'
          : 'NVIDIA_PROVIDER_ERROR';

    return res.status(502).json({
      ok: false,
      code,
      provider_status: status,
      error: status === 401 || status === 403
        ? 'NVIDIA rechazó la autenticación. Revisa que la clave sea válida y esté habilitada para este modelo.'
        : status === 404
          ? 'NVIDIA no encontró el modelo configurado. Revisa NVIDIA_MODEL.'
          : status === 429
            ? 'NVIDIA aplicó un límite de uso o cuota. Revisa la disponibilidad de tu cuenta.'
            : 'NVIDIA respondió con un error. Revisa el estado del proveedor y la configuración del modelo.'
    });
  }

  const message = result?.choices?.[0]?.message?.content;
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(502).json({
      ok: false,
      code: 'NVIDIA_EMPTY_RESPONSE',
      error: 'NVIDIA respondió, pero no devolvió texto utilizable.'
    });
  }

  return res.status(200).json({
    ok: true,
    provider: 'NVIDIA NIM',
    model: result.model || model,
    message: message.trim(),
    latency_ms: Date.now() - startedAt,
    usage: result.usage || null
  });
});
