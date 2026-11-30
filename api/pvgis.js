// Vercel Serverless Proxy — Avrupa Komisyonu JRC PVGIS v5.3 (SARAH-3) TMY Servisi
// PVGIS tarayıcıdan doğrudan CORS isteklerini engellediği için sunucu tarafında vekil görevi görür.
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Yalnızca GET desteklenir.' });
  }

  const lat = Number(req.query?.lat);
  const lon = Number(req.query?.lon ?? req.query?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: 'Geçersiz enlem/boylam parametresi.' });
  }

  const upstream =
    `https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}` +
    `&outputformat=json&browser=0`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const upRes = await fetch(upstream, {
      headers: { Accept: 'application/json', 'User-Agent': 'IKLIMFORM-Architectural-Studio/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upRes.ok) {
      return res.status(upRes.status).json({
        error: `PVGIS v5.3 servisi HTTP ${upRes.status} döndürdü.`,
      });
    }

    const data = await upRes.json();
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'PVGIS v5.3 bağlantısı kurulamadı.',
    });
  }
}
