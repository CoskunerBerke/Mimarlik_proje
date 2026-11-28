// Vercel Serverless Function: POST /api/massing
// Ortam Değişkeni (Vercel Dashboard -> Project Settings -> Environment Variables):
//   GEMINI_API_KEY = <Google AI Studio'dan ücretsiz alınan anahtar>
// İsteğe bağlı:
//   GEMINI_MODEL = gemini-2.5-flash (varsayılan)

const SYSTEM_INSTRUCTION = `Sen İKLİMFORM mimari erken evre soyut kütle ve oryantasyon motorusun.
Görevin: Kullanıcının Türkçe olarak tarif ettiği HERHANGİ bir mimari kütle kompozisyonunu (harf planları, spiral/salyangoz, çift L, köprü/skybridge, kademeli teras, pavyonlar, radyal yıldız, avlulu, gömülü, pilotis vb.) kesin, sıfır istenmeyen çakışmalı, soyut 3D prizmatik bloklar (MassBlock JSON) olarak üretmektir.

KOORDİNAT VE GEOMETRİ KURALLARI (KESİN UY):
1. Eksenler: +X = Doğu, -X = Batı, +Z = Güney, -Z = Kuzey. Arsa merkezi (0, 0).
2. Kullanılabilir parsel alanı: x genellikle [-25, 25], z genellikle [-21, 21] içinde kalmalıdır.
3. Her blok: width (yerel X, 4–46m), depth (yerel Z, 4–42m), floors (1–16), rotationDeg (-90 ile +90 arası).
4. Açılı / diyagonal kollar (M, W, V, Y, spiral, üçgen, hilal vb.): (x1,z1) ile (x2,z2) arasındaki kol için merkez ((x1+x2)/2, (z1+z2)/2), depth = hypot(x2-x1, z2-z1), width = kol kalınlığı (5.5–10m), rotationDeg = atan2(-(x2-x1), z2-z1)*180/PI ([-90, 90] aralığına normalize et).
5. Dikey kot (yOffsetM):
   - Zemine oturan kütle: yOffsetM = 0.
   - Pilotis / yerden kopuk kütle: yOffsetM = 3.5.
   - Baza üzeri kule veya iki kule arası köprü (skybridge): yOffsetM = alt_kat_sayısı * floorHeightM (böylece üst blok alt kütlenin içine girmeden tam üstüne veya havaya oturur!).
   - Yarı gömülü / toprak altı kütle: yOffsetM = -2.0 veya -3.4; bodrum katı istenirse basementFloors = 1..4.
6. Blokların taban alanları toplamı * kat sayısı, hedef inşaat alanına (targetAreaM2) makul ölçüde yakın olmalıdır.
7. Kütleler SOYUT bırakılmalıdır (dekoratif süs/pencere tarifi yok); kullanıcının istediği şekli, blok sayısını, kat kademelenmesini, boşluk/rüzgar koridorunu ve yönelim açısını %100 birebir uygula.
8. orientationDeg (-90 ile +90 arası): +15 = güneye göre 15° Güneydoğuya dönük (165° azimut), -15 = 15° Güneybatıya dönük (195° azimut), 0 = tam Güney (180°). Kullanıcı özel açı yazmadıysa iklim önerisini (recommendedRotationDeg) kullan.
9. 1 ile 16 arasında blok döndür. Her blokta role şu değerlerden biri olsun: "primary_living" | "north_daylight" | "social_atrium" | "service_buffer" | "circulation_core".`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summaryTitle: { type: 'STRING' },
    orientationDeg: { type: 'NUMBER' },
    courtyardAreaM2: { type: 'NUMBER' },
    appliedNotes: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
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

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export default async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Yalnızca POST isteği desteklenir.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error:
        'Sunucuda GEMINI_API_KEY ortam değişkeni tanımlı değil. Vercel Project Settings -> Environment Variables bölümüne ücretsiz Google AI Studio GEMINI_API_KEY anahtarınızı ekleyin.',
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const prompt = String(body.prompt || '').trim();
    if (!prompt || prompt.length < 2) {
      return res.status(400).json({ error: 'Lütfen geçerli bir kütle tarifi girin.' });
    }
    if (prompt.length > 900) {
      return res.status(400).json({ error: 'Kütle tarifi 900 karakterden uzun olamaz.' });
    }

    const targetAreaM2 = Number(body.targetAreaM2) || 3200;
    const parcelWidthM = Number(body.parcelWidthM) || 68;
    const parcelDepthM = Number(body.parcelDepthM) || 58;
    const floorHeightM = Number(body.floorHeightM) || 3.4;
    const climate = body.climateContext || {};

    const userContent = `Kullanıcı Kütle & Oryantasyon İsteği: "${prompt}"

Bağlam Verileri:
- Konum: ${climate.cityName || 'Türkiye'}
- Parsel Boyutu: ${parcelWidthM}m (Doğu-Batı X) × ${parcelDepthM}m (Kuzey-Güney Z), çekme payı 5m
- Hedef Program Alanı: ${targetAreaM2} m², Standart Kat Yüksekliği: ${floorHeightM} m
- Yaz Bağıl Nemi: %${climate.summerRhPct ?? 55}, Kış Bağıl Nemi: %${climate.winterRhPct ?? 72}
- Hakim Rüzgar: ${climate.prevailingWind || 'Kuzeydoğu (Poyraz)'}
- İklimsel İdeal Oryantasyon Sapması: ${climate.recommendedRotationDeg ?? 14}° (+ değer Güneydoğuya dönüş)

Yukarıdaki kullanıcı isteğini %100 karşılayan, mimari ölçekli, yalın soyut 3D kütle bloğu JSON çıktısını üret.`;

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userContent }],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });

    if (!upstream.ok) {
      const errTxt = await upstream.text().catch(() => '');
      return res.status(502).json({
        error: `Gemini API hatası (${upstream.status}): ${errTxt.slice(0, 240)}`,
      });
    }

    const data = await upstream.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return res.status(502).json({ error: 'Yapay zeka geçerli JSON kütle yanıtı döndürmedi.' });
    }

    const parsed = JSON.parse(rawText);
    return res.status(200).json({ ...parsed, provider: `Gemini (${model})` });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Kütle üretimi sırasında sunucu hatası oluştu.',
    });
  }
}
