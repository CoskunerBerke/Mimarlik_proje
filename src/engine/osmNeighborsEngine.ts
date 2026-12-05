/**
 * Açık ve Ücretsiz OpenStreetMap Overpass API üzerinden seçili parselin
 * çevresindeki (135 m yarıçap) gerçek komşu yapı izlerini ve kat/yükseklik
 * bilgilerini çekip Three.js yerel metre koordinatlarına (Doğu=+X, Güney=+Z)
 * dönüştüren kentsel bağlam motoru.
 */

export interface OsmBuildingFootprint {
  id: number;
  /** Yerel metre cinsinden kapalı poligon köşeleri: x (+Doğu), z (+Güney, -Kuzey) */
  points: Array<{ x: number; z: number }>;
  /** Poligon merkezi (yerel metre) */
  cx: number;
  cz: number;
  /** Yapı yüksekliği (metre) */
  heightM: number;
  /** Kat adedi (tahmini veya OSM etiketi) */
  levels: number;
  /** OSM bina etiketi (apartments, house, mosque, school, yes vb.) */
  buildingTag: string;
}

export interface OsmContextResult {
  buildings: OsmBuildingFootprint[];
  count: number;
  sourceName: string;
  status: 'ok' | 'empty' | 'error';
}

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

interface OsmRawCacheEntry {
  allBuildings: OsmBuildingFootprint[];
  sourceName: string;
}

const osmRawCache = new Map<string, OsmRawCacheEntry>();

function parseOsmHeightM(tags: Record<string, string> | undefined): {
  heightM: number;
  levels: number;
} {
  if (!tags) return { heightM: 9.5, levels: 3 };

  // 1. Doğrudan "height" etiketi (örn. "14.5", "18 m", "12m")
  const rawH = tags.height || tags['building:height'];
  if (rawH) {
    const m = rawH.match(/(\d+(?:[.,]\d+)?)/);
    if (m) {
      const val = Number(m[1].replace(',', '.'));
      if (Number.isFinite(val) && val >= 2.2 && val <= 220) {
        return {
          heightM: Number(val.toFixed(1)),
          levels: Math.max(1, Math.round(val / 3.15)),
        };
      }
    }
  }

  // 2. "building:levels" etiketi
  const rawLv = tags['building:levels'];
  if (rawLv) {
    const lv = Number(rawLv.replace(',', '.'));
    if (Number.isFinite(lv) && lv >= 1 && lv <= 70) {
      const roofLv = Number(tags['roof:levels'] || '0') || 0;
      const h = lv * 3.15 + Math.min(2, roofLv) * 2.1;
      return {
        heightM: Number(Math.max(3.2, h).toFixed(1)),
        levels: Math.round(lv),
      };
    }
  }

  // 3. Bina tipine göre gerçekçi Türkiye kentsel yükseklik tahmini
  const bt = (tags.building || '').toLowerCase();
  if (bt === 'shed' || bt === 'garage' || bt === 'garages' || bt === 'hut' || bt === 'kiosk') {
    return { heightM: 3.4, levels: 1 };
  }
  if (bt === 'house' || bt === 'detached' || bt === 'villa' || bt === 'bungalow') {
    return { heightM: 6.8, levels: 2 };
  }
  if (bt === 'mosque' || bt === 'church' || bt === 'religious') {
    return { heightM: 11.5, levels: 3 };
  }
  if (bt === 'apartments' || bt === 'residential') {
    return { heightM: 13.0, levels: 4 };
  }
  if (bt === 'commercial' || bt === 'office' || bt === 'hotel' || bt === 'hospital') {
    return { heightM: 15.5, levels: 5 };
  }
  if (bt === 'school' || bt === 'university' || bt === 'public') {
    return { heightM: 12.0, levels: 3 };
  }
  return { heightM: 9.5, levels: 3 };
}

/**
 * Seçili koordinatın çevresindeki gerçek OSM binalarını çeker ve
 * aktif parselin içindeki yapıları hariç tutarak yerel 3D koordinatlara çevirir.
 */
export async function fetchOsmSurroundingBuildings(
  lat: number,
  lng: number,
  parcelWidthM = 68,
  parcelDepthM = 58,
  radiusM = 115
): Promise<OsmContextResult> {
  const cacheKey = `${lat.toFixed(4)}_${lng.toFixed(4)}_${radiusM}`;
  const exclHalfW = parcelWidthM * 0.42;
  const exclHalfD = parcelDepthM * 0.42;

  const filterAndSortForParcel = (entry: OsmRawCacheEntry): OsmContextResult => {
    const filtered = entry.allBuildings
      .filter((b) => !(Math.abs(b.cx) < exclHalfW && Math.abs(b.cz) < exclHalfD))
      .sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz))
      .slice(0, 110);
    return {
      buildings: filtered,
      count: filtered.length,
      sourceName: entry.sourceName,
      status: filtered.length > 0 ? 'ok' : 'empty',
    };
  };

  const cached = osmRawCache.get(cacheKey);
  if (cached) return filterAndSortForParcel(cached);

  let rawJson: {
    elements?: Array<{
      type: string;
      id: number;
      lat?: number;
      lon?: number;
      nodes?: number[];
      tags?: Record<string, string>;
    }>;
  } | null = null;
  let usedSource = 'OpenStreetMap API v0.6 Gerçek Çevre Yapı İzleri';

  // 1. BİRİNCİL KAYNAK: Resmi OpenStreetMap API v0.6 /map.json (Hızlı, kararlı, tam CORS destekli)
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const bbox = `${(lng - dLon).toFixed(6)},${(lat - dLat).toFixed(6)},${(lng + dLon).toFixed(6)},${(lat + dLat).toFixed(6)}`;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    const res = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${bbox}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      rawJson = await res.json();
    }
  } catch {
    // Yedek Overpass sunucularına düş
  }

  // 2. YEDEK KAYNAK: Overpass API aynaları
  if (!rawJson || !Array.isArray(rawJson.elements)) {
    const query = `[out:json][timeout:8];(way["building"](around:${radiusM},${lat.toFixed(6)},${lng.toFixed(6)}););out body;>;out skel qt;`;
    for (const endpoint of OVERPASS_MIRRORS) {
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 7500);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        if (res.ok) {
          rawJson = await res.json();
          usedSource = 'OpenStreetMap Overpass API Gerçek Çevre Yapı İzleri';
          break;
        }
      } catch {
        // Sonraki aynayı dene
      }
    }
  }

  if (!rawJson || !Array.isArray(rawJson.elements)) {
    return {
      buildings: [],
      count: 0,
      sourceName: 'OpenStreetMap (Bağlantı zaman aşımı)',
      status: 'error',
    };
  }

  const nodeMap = new Map<number, { lat: number; lon: number }>();
  for (const el of rawJson.elements) {
    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodeMap.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const metersPerDegLat = 111320;
  const metersPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const maxTerrainHalf = 86; // 180x180m 3D arazi bloğu içinde kalsın

  const allBuildings: OsmBuildingFootprint[] = [];

  for (const el of rawJson.elements) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 4 || !el.tags?.building) continue;

    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < el.nodes.length; i++) {
      const nd = nodeMap.get(el.nodes[i]);
      if (!nd) continue;
      const x = Number(((nd.lon - lng) * metersPerDegLon).toFixed(2));
      const z = Number((-(nd.lat - lat) * metersPerDegLat).toFixed(2));
      pts.push({ x, z });
    }
    if (pts.length < 3) continue;

    // Son nokta ilk noktanın aynısıysa sadeleştir
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.05) {
      pts.pop();
    }
    if (pts.length < 3) continue;

    let sx = 0;
    let sz = 0;
    let maxAbs = 0;
    for (const p of pts) {
      sx += p.x;
      sz += p.z;
      maxAbs = Math.max(maxAbs, Math.abs(p.x), Math.abs(p.z));
    }
    const cx = sx / pts.length;
    const cz = sz / pts.length;

    // Arazi sınırlarının çok dışına taşanları atla
    if (Math.abs(cx) > maxTerrainHalf || Math.abs(cz) > maxTerrainHalf || maxAbs > 115) {
      continue;
    }

    const { heightM, levels } = parseOsmHeightM(el.tags);
    allBuildings.push({
      id: el.id,
      points: pts,
      cx: Number(cx.toFixed(2)),
      cz: Number(cz.toFixed(2)),
      heightM,
      levels,
      buildingTag: el.tags.building || 'yes',
    });
  }

  const rawEntry: OsmRawCacheEntry = {
    allBuildings,
    sourceName: usedSource,
  };
  osmRawCache.set(cacheKey, rawEntry);
  return filterAndSortForParcel(rawEntry);
}
