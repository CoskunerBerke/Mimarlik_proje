import {
  BuildingFunctionKey,
  CityClimateProfile,
  MassBlock,
  RoofTypeKey,
  SiteParameters,
  SpaceZoneRole,
} from '../types/architecture';
import { BUILDING_PROGRAMS } from '../data/programs';
import { buildRealisticArchitecturalMassing, GeneratedBuildingResult } from './buildingGenerator';
import { computeHygroThermalAndOrientation } from './hygroThermalEngine';

const LS_PROXY_URL_KEY = 'iklimform_ai_proxy_url_v1';
const LS_GEMINI_KEY_KEY = 'iklimform_gemini_api_key_v1';

export interface AiConnectionConfig {
  proxyUrl: string;
  browserGeminiApiKey: string;
}

export interface AiMassingGenerationResult extends GeneratedBuildingResult {
  engineSource: 'gemini_proxy' | 'gemini_direct' | 'local_fallback';
  providerLabel: string;
  warningMessage?: string;
}

const VALID_ROLES: SpaceZoneRole[] = [
  'primary_living',
  'north_daylight',
  'social_atrium',
  'service_buffer',
  'circulation_core',
];

const VALID_ROOFS: RoofTypeKey[] = [
  'flat_abstract',
  'flat_terrace',
  'sawtooth',
  'mono_pitch',
  'gable',
  'butterfly',
  'dome',
  'barrel_vault',
];

export function loadAiConnectionConfig(): AiConnectionConfig {
  try {
    const envUrl =
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_MASSING_API_URL ?? '';
    const savedProxy = window.localStorage.getItem(LS_PROXY_URL_KEY) ?? '';
    const savedKey = window.localStorage.getItem(LS_GEMINI_KEY_KEY) ?? '';
    return {
      proxyUrl: (savedProxy || envUrl).trim(),
      browserGeminiApiKey: savedKey.trim(),
    };
  } catch {
    return { proxyUrl: '', browserGeminiApiKey: '' };
  }
}

export function saveAiConnectionConfig(cfg: AiConnectionConfig): void {
  try {
    if (cfg.proxyUrl.trim()) {
      window.localStorage.setItem(LS_PROXY_URL_KEY, cfg.proxyUrl.trim());
    } else {
      window.localStorage.removeItem(LS_PROXY_URL_KEY);
    }
    if (cfg.browserGeminiApiKey.trim()) {
      window.localStorage.setItem(LS_GEMINI_KEY_KEY, cfg.browserGeminiApiKey.trim());
    } else {
      window.localStorage.removeItem(LS_GEMINI_KEY_KEY);
    }
  } catch {
    // Tarayıcı gizli modda localStorage kapalı olabilir
  }
}

/** GitHub Pages değilse (örn. Vercel / özel domain) varsayılan /api/massing ucu denenebilir */
export function isLikelyVercelOrCustomBackendHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith('github.io') || host === 'localhost' || host === '127.0.0.1') {
    return false;
  }
  return true;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeRot90(deg: number): number {
  let r = Number.isFinite(deg) ? deg : 0;
  while (r > 90) r -= 180;
  while (r < -90) r += 180;
  if (Math.abs(r) < 0.05) return 0;
  return Number(r.toFixed(1));
}

interface RawAiBlock {
  id?: string;
  label?: string;
  role?: string;
  x?: number;
  z?: number;
  yOffsetM?: number;
  basementFloors?: number;
  width?: number;
  depth?: number;
  floors?: number;
  rotationDeg?: number;
  roofType?: string;
}

interface RawAiPayload {
  summaryTitle?: string;
  orientationDeg?: number;
  courtyardAreaM2?: number;
  appliedNotes?: string[];
  blocks?: RawAiBlock[];
  provider?: string;
}

function sanitizeAiPayload(
  raw: RawAiPayload,
  defaultFloorHeightM: number,
  defaultOrientationDeg: number
): GeneratedBuildingResult {
  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks : [];
  if (rawBlocks.length === 0) {
    throw new Error('Yapay zeka boş kütle listesi döndürdü.');
  }

  const blocks: MassBlock[] = rawBlocks.slice(0, 18).map((rb, idx) => {
    const w = Number(clamp(Number(rb.width) || 12, 3.5, 48).toFixed(1));
    const d = Number(clamp(Number(rb.depth) || 10, 3.5, 44).toFixed(1));
    const role: SpaceZoneRole = VALID_ROLES.includes(rb.role as SpaceZoneRole)
      ? (rb.role as SpaceZoneRole)
      : idx === 0
        ? 'primary_living'
        : 'north_daylight';
    const roofType: RoofTypeKey = VALID_ROOFS.includes(rb.roofType as RoofTypeKey)
      ? (rb.roofType as RoofTypeKey)
      : 'flat_abstract';

    return {
      id: rb.id ? String(rb.id).slice(0, 24) : `ai_blk_${idx + 1}`,
      label: rb.label ? String(rb.label).slice(0, 48) : `Soyut Kütle #${idx + 1}`,
      role,
      x: Number(clamp(Number(rb.x) || 0, -28, 28).toFixed(1)),
      z: Number(clamp(Number(rb.z) || 0, -24, 24).toFixed(1)),
      yOffsetM: Number(clamp(Number(rb.yOffsetM) || 0, -12, 24).toFixed(1)),
      basementFloors: Math.round(clamp(Number(rb.basementFloors) || 0, 0, 4)),
      width: w,
      depth: d,
      floors: Math.round(clamp(Number(rb.floors) || 3, 1, 16)),
      floorHeight: Number(defaultFloorHeightM.toFixed(2)),
      rotationDeg: normalizeRot90(Number(rb.rotationDeg) || 0),
      roofType,
      roofPitchDeg: roofType === 'flat_abstract' ? 0 : 22,
      secondaryPitchDeg: 85,
      overhangSouthM: 0,
      sawtoothCount: 3,
      skylightRatio: 0,
      ridgeDirection: w >= d ? 'EW' : 'NS',
      hasPvPanels: false,
      glazingStyle: 'abstract_solid',
      customWallHex: '#F2EFE9',
      customRoofHex: '#E4E0D6',
    };
  });

  const orientationDeg = Math.round(
    clamp(
      Number.isFinite(Number(raw.orientationDeg))
        ? Number(raw.orientationDeg)
        : defaultOrientationDeg,
      -90,
      90
    )
  );
  const courtyardAreaM2 = Math.round(clamp(Number(raw.courtyardAreaM2) || 0, 0, 2400));
  const appliedNotes = Array.isArray(raw.appliedNotes)
    ? raw.appliedNotes.map((s) => String(s)).filter(Boolean).slice(0, 6)
    : ['Yapay zeka tarafından serbest tarife göre soyut kütle kuruldu.'];

  return {
    blocks,
    orientationDeg,
    courtyardAreaM2,
    appliedNotes,
    summaryTitle: raw.summaryTitle ? String(raw.summaryTitle) : 'Yapay Zeka Soyut Kütle Kurgusu',
  };
}

const DIRECT_GEMINI_SYSTEM_PROMPT = `Sen İKLİMFORM mimari erken evre soyut kütle ve oryantasyon motorusun.
Kullanıcının Türkçe olarak tarif ettiği HERHANGİ bir mimari kütle kompozisyonunu (harf planları, spiral/salyangoz, çift L, köprü/skybridge, kademeli teras, pavyonlar, radyal yıldız, avlulu, gömülü, pilotis vb.) kesin, sıfır istenmeyen çakışmalı, soyut 3D prizmatik bloklar (JSON) olarak üret.
Eksenler: +X Doğu, -X Batı, +Z Güney, -Z Kuzey. Kullanılabilir parsel: x [-25,25], z [-21,21].
Açılı kollar için rotationDeg = atan2(-(x2-x1), z2-z1)*180/PI ([-90,90]).
Üst üste binen baza+kule veya köprülerde yOffsetM = alt_kat * floorHeightM kullan.
Kütleleri yalın soyut bırak (roofType: "flat_abstract", kullanıcı özellikle eğimli çatı istemedikçe).`;

const DIRECT_GEMINI_SCHEMA = {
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

/**
 * Hibrit Gerçek Yapay Zeka (Gemini 2.5 Flash) Kütle Üreticisi:
 * 1) Varsa Vercel (/api/massing) veya özel Cloudflare Worker proxy ucunu kullanır.
 * 2) Yoksa kullanıcının tarayıcıya girdiği kendi ücretsiz Google AI Studio Gemini API anahtarını kullanır.
 * 3) Her ikisi de yoksa anında yerel şema motoruna düşer ve kullanıcıya net durum bilgisi verir.
 */
export async function generateAiArchitecturalMassing(params: {
  prompt: string;
  funcKey: BuildingFunctionKey;
  city: CityClimateProfile;
  targetAreaM2: number;
  site: SiteParameters;
  prevailingWindLabel: string;
}): Promise<AiMassingGenerationResult> {
  const { prompt, funcKey, city, targetAreaM2, site, prevailingWindLabel } = params;
  const trimmed = prompt.trim();
  const prog = BUILDING_PROGRAMS[funcKey];
  const fh = prog.defaultFloorHeightM || 3.4;
  const hygro = computeHygroThermalAndOrientation(city);
  const cfg = loadAiConnectionConfig();

  const requestBody = {
    prompt: trimmed,
    targetAreaM2,
    parcelWidthM: site.parcelWidthM,
    parcelDepthM: site.parcelDepthM,
    floorHeightM: fh,
    climateContext: {
      cityName: city.name,
      summerRhPct: hygro.summerRhPct,
      winterRhPct: hygro.winterRhPct,
      prevailingWind: prevailingWindLabel,
      recommendedRotationDeg: hygro.orientation.recommendedRotationDeg,
    },
  };

  // 1. AŞAMA: Özel Proxy URL (Cloudflare Worker / Vercel URL) veya Vercel '/api/massing'
  const effectiveProxyUrl =
    cfg.proxyUrl || (isLikelyVercelOrCustomBackendHost() ? '/api/massing' : '');

  if (effectiveProxyUrl) {
    try {
      const resp = await fetch(effectiveProxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      if (resp.ok) {
        const json = (await resp.json()) as RawAiPayload;
        const clean = sanitizeAiPayload(json, fh, hygro.orientation.recommendedRotationDeg);
        return {
          ...clean,
          engineSource: 'gemini_proxy',
          providerLabel: json.provider || 'Gemini 2.5 Flash (Sunucu Proxy)',
        };
      }
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!cfg.browserGeminiApiKey) {
        const fallback = buildRealisticArchitecturalMassing(funcKey, city, targetAreaM2, trimmed);
        return {
          ...fallback,
          engineSource: 'local_fallback',
          providerLabel: 'Yerel Şema Motoru',
          warningMessage:
            errData.error ||
            `AI sunucu ucu yanıt vermedi (HTTP ${resp.status}). Yerel şema motoru uygulandı.`,
        };
      }
    } catch {
      if (!cfg.browserGeminiApiKey) {
        const fallback = buildRealisticArchitecturalMassing(funcKey, city, targetAreaM2, trimmed);
        return {
          ...fallback,
          engineSource: 'local_fallback',
          providerLabel: 'Yerel Şema Motoru',
          warningMessage:
            'AI sunucu proxy adresine ulaşılamadı; yerel şema motoru ile kütle oluşturuldu.',
        };
      }
    }
  }

  // 2. AŞAMA: Kullanıcının Tarayıcıda Kaydettiği Kendi Ücretsiz Google Gemini API Anahtarı (BYOK)
  if (cfg.browserGeminiApiKey) {
    try {
      const userContent = `Kullanıcı Kütle & Oryantasyon İsteği: "${trimmed}"
Bağlam: Konum=${city.name}, Parsel=${site.parcelWidthM}x${site.parcelDepthM}m, Hedef Alan=${targetAreaM2}m², Kat Yüksekliği=${fh}m, Yaz Nem=%${hygro.summerRhPct}, Hakim Rüzgar=${prevailingWindLabel}, İdeal Açı=${hygro.orientation.recommendedRotationDeg}°.`;

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          cfg.browserGeminiApiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: DIRECT_GEMINI_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              temperature: 0.25,
              responseMimeType: 'application/json',
              responseSchema: DIRECT_GEMINI_SCHEMA,
            },
          }),
        }
      );

      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`Gemini API reddetti (${resp.status}): ${errTxt.slice(0, 160)}`);
      }
      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Gemini boş JSON yanıtı döndürdü.');
      const parsed = JSON.parse(rawText) as RawAiPayload;
      const clean = sanitizeAiPayload(parsed, fh, hygro.orientation.recommendedRotationDeg);
      return {
        ...clean,
        engineSource: 'gemini_direct',
        providerLabel: 'Gemini 2.5 Flash (Canlı AI)',
      };
    } catch (err) {
      const fallback = buildRealisticArchitecturalMassing(funcKey, city, targetAreaM2, trimmed);
      return {
        ...fallback,
        engineSource: 'local_fallback',
        providerLabel: 'Yerel Şema Motoru',
        warningMessage:
          err instanceof Error
            ? `${err.message} — Yerel şema motoruna geçildi.`
            : 'Gemini API bağlantısı başarısız oldu; yerel şema motoruna geçildi.',
      };
    }
  }

  // 3. AŞAMA: Proxy / API Anahtarı Henüz Bağlanmadıysa Yerel Motor + Açık Bilgilendirme
  const fallback = buildRealisticArchitecturalMassing(funcKey, city, targetAreaM2, trimmed);
  return {
    ...fallback,
    engineSource: 'local_fallback',
    providerLabel: 'Yerel Şema Motoru',
    warningMessage:
      'Sınırsız serbest cümleler için "AI Bağlantısı (Vercel / Cloudflare / Gemini)" bölümünden ücretsiz Gemini API anahtarı veya proxy adresinizi bağlayabilirsiniz; şimdilik yerleşik şema motoru çalıştırıldı.',
  };
}
