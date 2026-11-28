// Cloudflare Workers alternatifi (GitHub Pages frontend + Cloudflare Worker AI Proxy)
// Cloudflare Dashboard -> Workers & Pages -> Create Worker -> Bu kodu yapıştırın
// Settings -> Variables & Secrets -> GEMINI_API_KEY (Secret) ekleyin.
// Oluşan worker adresini (örn. https://iklimform-ai.kullanici.workers.dev) İKLİMFORM AI Ayarlarına girin.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const SYSTEM_INSTRUCTION = `Sen İKLİMFORM mimari erken evre soyut kütle ve oryantasyon motorusun.
Kullanıcının Türkçe tarif ettiği her türlü mimari kütle formunu (harf planları, spiral, çift L, köprü/skybridge, kademeli teras, pavyonlar, radyal yıldız, avlulu, gömülü, pilotis vb.) sıfır istenmeyen çakışmalı soyut 3D blok JSON dizisi olarak üret.
Eksenler: +X Doğu, -X Batı, +Z Güney, -Z Kuzey. Kullanılabilir parsel: x [-25,25], z [-21,21].
Diyagonal kollar: rotationDeg = atan2(-(x2-x1), z2-z1)*180/PI ([-90, 90] aralığında).
Üst üste binen baza+kule veya köprülerde yOffsetM = alt_kat * floorHeightM kullan. Kütleleri soyut bırak (roofType: "flat_abstract").`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summaryTitle: { type: 'STRING' },
    orientationDeg: { type: 'NUMBER' },
    courtyardAreaM2: { type: 'NUMBER' },
    appliedNotes: { type: 'ARRAY', items: { type: 'STRING' } },
    blocks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          label: { type: 'STRING' },
          role: {
            type: 'STRING',
            enum: [
              'primary_living',
              'north_daylight',
              'social_atrium',
              'service_buffer',
              'circulation_core',
            ],
          },
          x: { type: 'NUMBER' },
          z: { type: 'NUMBER' },
          yOffsetM: { type: 'NUMBER' },
          basementFloors: { type: 'INTEGER' },
          width: { type: 'NUMBER' },
          depth: { type: 'NUMBER' },
          floors: { type: 'INTEGER' },
          rotationDeg: { type: 'NUMBER' },
          roofType: {
            type: 'STRING',
            enum: [
              'flat_abstract',
              'flat_terrace',
              'sawtooth',
              'mono_pitch',
              'gable',
              'butterfly',
              'dome',
              'barrel_vault',
            ],
          },
        },
        required: ['id', 'label', 'role', 'x', 'z', 'width', 'depth', 'floors', 'rotationDeg'],
      },
    },
  },
  required: ['summaryTitle', 'orientationDeg', 'courtyardAreaM2', 'appliedNotes', 'blocks'],
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Yalnızca POST desteklenir.' }), {
        status: 405,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
    if (!env.GEMINI_API_KEY) {
      return new Response(
        JSON.stringify({ error: 'Worker içinde GEMINI_API_KEY sırrı tanımlı değil.' }),
        { status: 503, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    try {
      const body = await request.json();
      const prompt = String(body.prompt || '').trim();
      const targetAreaM2 = Number(body.targetAreaM2) || 3200;
      const floorHeightM = Number(body.floorHeightM) || 3.4;
      const climate = body.climateContext || {};
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';

      const userContent = `Kullanıcı Kütle İsteği: "${prompt}"
Konum: ${climate.cityName || 'Türkiye'}, Parsel: ${body.parcelWidthM || 68}x${
        body.parcelDepthM || 58
      }m, Hedef Alan: ${targetAreaM2}m², Kat Yüksekliği: ${floorHeightM}m, Yaz Nem: %${
        climate.summerRhPct ?? 55
      }, Hakim Rüzgar: ${climate.prevailingWind || 'KD'}, İdeal Açı: ${
        climate.recommendedRotationDeg ?? 14
      }°.`;

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              temperature: 0.25,
              responseMimeType: 'application/json',
              responseSchema: RESPONSE_SCHEMA,
            },
          }),
        }
      );

      if (!upstream.ok) {
        const t = await upstream.text();
        return new Response(JSON.stringify({ error: `Gemini hatası (${upstream.status}): ${t.slice(0, 200)}` }), {
          status: 502,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }

      const data = await upstream.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = JSON.parse(rawText);
      return new Response(JSON.stringify({ ...parsed, provider: `Gemini (${model})` }), {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
  },
};
