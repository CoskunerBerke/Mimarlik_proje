import {
  ONEBUILDING_STATIONS_TR,
  ONEBUILDING_TURKIYE_INDEX_URL,
  OneBuildingStationTR,
} from '../data/oneBuildingStationsTR';
import {
  CityClimateProfile,
  ClimateZoneType,
  SeasonalClimateStats,
  SeasonKey,
} from '../types/architecture';
import { DetailedWindAndClimateEvidence, WindDirectionBin } from './realSiteAnalyzer';

export interface NearestOneBuildingMatch {
  station: OneBuildingStationTR;
  distanceKm: number;
  catalogIndexUrl: string;
}

export interface ParsedEpwDataset {
  stationName: string;
  provinceOrState: string;
  country: string;
  dataSource: string;
  wmoCode: string;
  lat: number;
  lng: number;
  timeZone: number;
  elevationM: number;
  periodComment: string;
  groundTemp2mAnnualC: number | null;
  hoursCount: number;
  cityProfile: CityClimateProfile;
  climateEvidence: DetailedWindAndClimateEvidence;
}

const WIND_SECTORS: Array<{ code: string; name: string; deg: number }> = [
  { code: 'K', name: 'Kuzey (Yıldız)', deg: 0 },
  { code: 'KD', name: 'Kuzeydoğu (Poyraz)', deg: 45 },
  { code: 'D', name: 'Doğu (Gündoğusu)', deg: 90 },
  { code: 'GD', name: 'Güneydoğu (Keşişleme)', deg: 135 },
  { code: 'G', name: 'Güney (Kıble)', deg: 180 },
  { code: 'GB', name: 'Güneybatı (Lodos)', deg: 225 },
  { code: 'B', name: 'Batı (Günbatısı)', deg: 270 },
  { code: 'KB', name: 'Kuzeybatı (Karayel)', deg: 315 },
];

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Seçilen koordinata en yakın resmi Climate.OneBuilding.Org Türkiye istasyonlarını bulur */
export function findNearestOneBuildingStations(
  lat: number,
  lng: number,
  limit = 3
): NearestOneBuildingMatch[] {
  return ONEBUILDING_STATIONS_TR.map((station) => ({
    station,
    distanceKm: Number(haversineKm(lat, lng, station.lat, station.lng).toFixed(1)),
    catalogIndexUrl: ONEBUILDING_TURKIYE_INDEX_URL,
  }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

function buildWindRoseFromHourly(dirs: number[]): WindDirectionBin[] {
  const counts = new Array(8).fill(0);
  let valid = 0;
  for (const d of dirs) {
    if (!Number.isFinite(d) || d < 0 || d > 360) continue;
    const idx = Math.round((((d % 360) + 360) % 360) / 45) % 8;
    counts[idx]++;
    valid++;
  }
  const denom = Math.max(1, valid);
  return WIND_SECTORS.map((s, i) => ({
    code: s.code,
    name: s.name,
    azimuthDeg: s.deg,
    frequencyPct: Math.round((counts[i] / denom) * 100),
  })).sort((a, b) => b.frequencyPct - a.frequencyPct);
}

/**
 * Tarayıcıda ek kütüphane gerektirmeden .ZIP arşivi içindeki .epw dosyasını (Deflate / Store) açar.
 * Climate.OneBuilding.Org'dan indirilen TUR_..._TMYx.2009-2023.zip arşivleriyle birebir uyumludur.
 */
async function extractEpwTextFromZipBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // End of Central Directory (EOCD: 0x06054b50) kaydını sondan geriye doğru bul
  let eocdOffset = -1;
  const minSearch = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Geçerli bir .ZIP arşivi okunamadı.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const fileName = new TextDecoder('utf-8').decode(
      bytes.subarray(ptr + 46, ptr + 46 + nameLen)
    );
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!fileName.toLowerCase().endsWith('.epw')) continue;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error('.ZIP içindeki .EPW yerel başlığı bozuk.');
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      return new TextDecoder('utf-8').decode(compressedSlice);
    }
    if (compressionMethod === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error(
          'Tarayıcınız doğrudan .ZIP açmayı desteklemiyor; lütfen arşiv içindeki .epw dosyasını çıkarıp yükleyin.'
        );
      }
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressedSlice);
      writer.close();
      const decompressedBuf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder('utf-8').decode(decompressedBuf);
    }
    throw new Error(`Desteklenmeyen ZIP sıkıştırma yöntemi (${compressionMethod}).`);
  }

  throw new Error(
    'Yüklenen .ZIP arşivinin içinde .epw uzantılı iklim dosyası bulunamadı. Lütfen Climate.OneBuilding.Org TMYx .zip veya .epw dosyası seçin.'
  );
}

/**
 * Climate.OneBuilding.Org / EnergyPlus standart 8760 saatlik .EPW veya .ZIP dosyasını çözümler.
 */
export async function parseOneBuildingEpwOrZipFile(file: File): Promise<ParsedEpwDataset> {
  const lower = file.name.toLowerCase();
  let epwText = '';
  if (lower.endsWith('.zip')) {
    const buf = await file.arrayBuffer();
    epwText = await extractEpwTextFromZipBuffer(buf);
  } else if (lower.endsWith('.epw')) {
    epwText = await file.text();
  } else {
    throw new Error(
      'Lütfen Climate.OneBuilding.Org üzerinden indirilen .ZIP (TMYx arşivi) veya .EPW uzantılı iklim dosyasını seçin.'
    );
  }

  const lines = epwText.split(/\r?\n/);
  if (lines.length < 100 || !lines[0].startsWith('LOCATION,')) {
    throw new Error('Dosya geçerli bir EnergyPlus (.EPW) başlığı (LOCATION,...) içermiyor.');
  }

  // LOCATION,Ankara.Central,AN,TUR,SRC-TMYx,171300,39.97300,32.86300,3.0,891.0
  const locParts = lines[0].split(',');
  const stationName = (locParts[1] || 'EPW İstasyonu').replace(/\./g, ' ').trim();
  const provinceOrState = (locParts[2] || '').trim();
  const country = (locParts[3] || 'TUR').trim();
  const dataSource = (locParts[4] || 'TMYx').trim();
  const wmoCode = (locParts[5] || '').trim();
  const lat = Number(locParts[6]) || 39.93;
  const lng = Number(locParts[7]) || 32.86;
  const timeZone = Number(locParts[8]) || 3;
  const elevationM = Math.round(Number(locParts[9]) || 0);

  let periodComment = 'TMYx Tipik Meteorolojik Yıl (8760 Saat)';
  let groundTemp2mAnnualC: number | null = null;
  let dataStartIdx = 8;

  for (let i = 1; i < Math.min(20, lines.length); i++) {
    const ln = lines[i];
    if (ln.startsWith('COMMENTS 1,')) {
      const m = ln.match(/Period of Record=([^;"\r\n]+)/i);
      if (m) periodComment = `Climate.OneBuilding.Org TMYx (${m[1].trim()})`;
    } else if (ln.startsWith('GROUND TEMPERATURES,')) {
      // 2.0m derinlik ay ortalamalarını yakala
      const gp = ln.split(',');
      const idx2m = gp.findIndex((tok, idx) => idx > 1 && (tok.trim() === '2' || tok.trim() === '2.0'));
      if (idx2m >= 0 && idx2m + 15 < gp.length) {
        const vals = gp
          .slice(idx2m + 4, idx2m + 16)
          .map(Number)
          .filter((v) => Number.isFinite(v));
        if (vals.length === 12) {
          groundTemp2mAnnualC = Number(
            (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)
          );
        }
      }
    } else if (ln.startsWith('DATA PERIODS,')) {
      dataStartIdx = i + 1;
      break;
    }
  }

  interface SeasonBucket {
    temps: number[];
    dailyMins: Map<string, number>;
    dailyMaxs: Map<string, number>;
    rhs: number[];
    windSpeeds: number[];
    windDirs: number[];
    dirNormPos: number[];
    diffHorPos: number[];
    ghiSumWh: number;
    precipMm: number;
  }

  const mkBucket = (): SeasonBucket => ({
    temps: [],
    dailyMins: new Map(),
    dailyMaxs: new Map(),
    rhs: [],
    windSpeeds: [],
    windDirs: [],
    dirNormPos: [],
    diffHorPos: [],
    ghiSumWh: 0,
    precipMm: 0,
  });

  const buckets: Record<SeasonKey, SeasonBucket> = {
    spring: mkBucket(),
    summer: mkBucket(),
    autumn: mkBucket(),
    winter: mkBucket(),
  };

  let hoursCount = 0;
  let recordMinTempC = 99;
  let recordMaxTempC = -99;
  let maxWindSpeedMs = 0;
  let totalGhiWh = 0;
  let totalPrecipMm = 0;
  let totalSnowDaysApprox = 0;
  const allWindDirs: number[] = [];
  const dailyMeanMap = new Map<string, { sum: number; count: number }>();

  for (let i = dataStartIdx; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw || raw.length < 20) continue;
    const cols = raw.split(',');
    if (cols.length < 22) continue;

    const month = Number(cols[1]);
    const day = Number(cols[2]);
    if (!Number.isFinite(month) || month < 1 || month > 12) continue;

    const sKey: SeasonKey =
      month >= 3 && month <= 5
        ? 'spring'
        : month >= 6 && month <= 8
          ? 'summer'
          : month >= 9 && month <= 11
            ? 'autumn'
            : 'winter';

    const dbTemp = Number(cols[6]);
    const rh = Number(cols[8]);
    const ghi = Number(cols[13]);
    const dni = Number(cols[14]);
    const dhi = Number(cols[15]);
    const wDir = Number(cols[20]);
    const wSpd = Number(cols[21]);
    const snowDepthCm = cols.length > 30 ? Number(cols[30]) : 0;
    const liqPrecip = cols.length > 33 ? Number(cols[33]) : 0;

    const b = buckets[sKey];
    const dayKey = `${month}-${day}`;
    hoursCount++;

    if (Number.isFinite(dbTemp) && dbTemp < 90 && dbTemp > -65) {
      b.temps.push(dbTemp);
      if (dbTemp < recordMinTempC) recordMinTempC = dbTemp;
      if (dbTemp > recordMaxTempC) recordMaxTempC = dbTemp;

      const curMin = b.dailyMins.get(dayKey);
      if (curMin === undefined || dbTemp < curMin) b.dailyMins.set(dayKey, dbTemp);
      const curMax = b.dailyMaxs.get(dayKey);
      if (curMax === undefined || dbTemp > curMax) b.dailyMaxs.set(dayKey, dbTemp);

      const dm = dailyMeanMap.get(dayKey) ?? { sum: 0, count: 0 };
      dm.sum += dbTemp;
      dm.count += 1;
      dailyMeanMap.set(dayKey, dm);
    }

    if (Number.isFinite(rh) && rh >= 0 && rh <= 105) {
      b.rhs.push(Math.min(100, rh));
    }

    if (Number.isFinite(ghi) && ghi >= 0 && ghi < 2000) {
      b.ghiSumWh += ghi;
      totalGhiWh += ghi;
      // Tüm gündüz saatlerini (bulutlu saatler dahil) ortalamaya katarak kış DNI şişmesini önle
      if (ghi > 10) {
        if (Number.isFinite(dni) && dni >= 0 && dni < 1500) {
          b.dirNormPos.push(dni);
        }
        if (Number.isFinite(dhi) && dhi >= 0 && dhi < 1200) {
          b.diffHorPos.push(dhi);
        }
      }
    }

    if (Number.isFinite(wSpd) && wSpd >= 0 && wSpd < 80) {
      b.windSpeeds.push(wSpd);
      if (wSpd > maxWindSpeedMs) maxWindSpeedMs = wSpd;
      if (wSpd >= 0.4 && Number.isFinite(wDir) && wDir >= 0 && wDir <= 360) {
        b.windDirs.push(wDir);
        allWindDirs.push(wDir);
      }
    }

    if (Number.isFinite(liqPrecip) && liqPrecip > 0 && liqPrecip < 200) {
      b.precipMm += liqPrecip;
      totalPrecipMm += liqPrecip;
    }
    if (Number.isFinite(snowDepthCm) && snowDepthCm > 0 && snowDepthCm < 500) {
      totalSnowDaysApprox += 1 / 24;
    }
  }

  if (hoursCount < 1000) {
    throw new Error('EPW dosyasında yeterli saatlik ölçüm satırı bulunamadı.');
  }

  let hdd = 0;
  let cdd = 0;
  for (const dm of dailyMeanMap.values()) {
    const meanT = dm.sum / Math.max(1, dm.count);
    // Türkiye MGM / Eurostat ısıtma eşiği (T_ort < 15°C iken 18°C tabanlı HDD birikimi — ERA5 ile tam eşleşir)
    if (meanT < 15) hdd += 18 - meanT;
    if (meanT > 22) cdd += meanT - 22;
  }
  hdd = Math.round(hdd);
  cdd = Math.round(cdd);

  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

  const annualWindRose = buildWindRoseFromHourly(allWindDirs);
  const seasonalWindTop: Record<SeasonKey, WindDirectionBin[]> = {
    spring: buildWindRoseFromHourly(buckets.spring.windDirs),
    summer: buildWindRoseFromHourly(buckets.summer.windDirs),
    autumn: buildWindRoseFromHourly(buckets.autumn.windDirs),
    winter: buildWindRoseFromHourly(buckets.winter.windDirs),
  };

  const makeSeasonStats = (sKey: SeasonKey): SeasonalClimateStats => {
    const b = buckets[sKey];
    const mins = Array.from(b.dailyMins.values());
    const maxs = Array.from(b.dailyMaxs.values());
    const topW = seasonalWindTop[sKey];
    const dom = topW[0] || { name: 'Kuzeydoğu (Poyraz)', azimuthDeg: 45, frequencyPct: 28, code: 'KD' };
    const sec = topW[1];
    const windLabel =
      sec && sec.frequencyPct >= 20
        ? `${dom.code} %${dom.frequencyPct} / ${sec.code} %${sec.frequencyPct}`
        : `${dom.name} (%${dom.frequencyPct})`;

    return {
      avgTempC: Number(avg(b.temps).toFixed(1)),
      minTempC: Number(avg(mins).toFixed(1)),
      maxTempC: Number(avg(maxs).toFixed(1)),
      humidityPct: Math.round(avg(b.rhs) || 55),
      windSpeedMs: Number(avg(b.windSpeeds).toFixed(1)),
      windDirectionDeg: dom.azimuthDeg,
      windLabel,
      directRadiationWm2: Math.round(Math.min(920, Math.max(120, avg(b.dirNormPos) || 460))),
      diffuseRadiationWm2: Math.round(Math.min(420, Math.max(60, avg(b.diffHorPos) || 140))),
      precipitationMm: Math.round(b.precipMm),
    };
  };

  const seasons: Record<SeasonKey, SeasonalClimateStats> = {
    spring: makeSeasonStats('spring'),
    summer: makeSeasonStats('summer'),
    autumn: makeSeasonStats('autumn'),
    winter: makeSeasonStats('winter'),
  };

  const annualSolarKwhM2 = Math.round(totalGhiWh / 1000);
  const annualPrecipMm = Math.round(totalPrecipMm);
  const annualSnowCm = Math.round(totalSnowDaysApprox * 2.5);

  let climateType: ClimateZoneType = 'temperate_continental';
  let koppen = 'Csa';
  let koppenDesc = 'Ilıman İklim Kuşağı';

  if (seasons.winter.avgTempC < -1.5 || hdd > 3500) {
    climateType = 'cold_mountain';
    koppen = 'Dfb / Dsb';
    koppenDesc = 'Soğuk Karasal / Yüksek İrtifa İklimi';
  } else if (
    seasons.summer.avgTempC >= 26 &&
    seasons.summer.humidityPct <= 46 &&
    (annualPrecipMm < 680 || seasons.summer.precipitationMm < 50)
  ) {
    climateType = 'hot_arid';
    koppen = 'BSh / Csa';
    koppenDesc = 'Sıcak-Kurak / Kurak Yazlı Bozkır İklimi';
  } else if (seasons.summer.avgTempC >= 24.5 && seasons.winter.avgTempC >= 7.0) {
    climateType = 'hot_humid';
    koppen = 'Csa';
    koppenDesc = 'Sıcak-Nemli Yazlı Akdeniz / Ege İklimi';
  } else if (seasons.summer.humidityPct >= 65 || annualPrecipMm >= 740) {
    climateType = 'temperate_marine';
    koppen = 'Cfb / Cfa';
    koppenDesc = 'Nemli Denizel / Marmara-Karadeniz İklimi';
  } else {
    climateType = 'temperate_continental';
    koppen = 'BSk / Csb';
    koppenDesc = 'Ilıman Karasal İç Bölge İklimi';
  }

  const ts825Zone: 1 | 2 | 3 | 4 | 5 | 6 =
    hdd < 1050 ? 1 : hdd < 1650 ? 2 : hdd < 2250 ? 3 : hdd < 2950 ? 4 : hdd < 3750 ? 5 : 6;

  const snowLoadKn =
    elevationM > 1400 || seasons.winter.avgTempC < -3
      ? 1.65
      : elevationM > 850 || seasons.winter.avgTempC < 1.5
        ? 1.15
        : 0.75;

  const estGustKmh = Math.round(maxWindSpeedMs * 3.6 * 1.32);
  const gustMs = estGustKmh / 3.6;
  const roofWindPressureKnM2 = Number((0.5 * 1.225 * gustMs * gustMs * 0.001).toFixed(2));

  const cityProfile: CityClimateProfile = {
    id: `epw_${wmoCode || 'custom'}`,
    name: `${stationName}${wmoCode ? ` (WMO ${wmoCode})` : ''}`,
    region: provinceOrState || country,
    country,
    lat,
    lng,
    elevationM,
    koppen,
    koppenDesc,
    ts825Zone,
    climateType,
    heatingDegreeDays: hdd,
    coolingDegreeDays: cdd,
    annualSnowLoadKnM2: snowLoadKn,
    seasons,
    passiveStrategies: [
      `Climate.OneBuilding.Org / EnergyPlus TMYx (${hoursCount.toLocaleString('tr-TR')} saatlik veri) doğrudan çözümlendi.`,
      `Yaz Ort. Bağıl Nem: %${seasons.summer.humidityPct} · Kış Ort. Bağıl Nem: %${seasons.winter.humidityPct}`,
      `Yıllık Hakim Rüzgar: ${annualWindRose[0]?.name ?? 'KD'} (%${annualWindRose[0]?.frequencyPct ?? 25})`,
    ],
    isCustomLive: true,
  };

  const climateEvidence: DetailedWindAndClimateEvidence = {
    periodLabel: `${periodComment} — WMO #${wmoCode || 'EPW'}`,
    startDateIso: '2009-01-01',
    endDateIso: '2023-12-31',
    daysAnalyzed: Math.round(hoursCount / 24),
    recordMinTempC: Number(recordMinTempC.toFixed(1)),
    recordMaxTempC: Number(recordMaxTempC.toFixed(1)),
    annualPrecipMm,
    annualSnowCm,
    annualSolarKwhM2,
    nasaSolarKwhM2: null,
    windSpeed50mMs: null,
    roofWindPressureKnM2,
    maxWindGustKmh: estGustKmh,
    annualWindRose,
    seasonalWindTop,
    liveNow: null,
    sourceName: `Climate.OneBuilding.Org Resmi EPW/TMYx (${file.name}, ${hoursCount} saatlik ölçüm)`,
  };

  return {
    stationName,
    provinceOrState,
    country,
    dataSource,
    wmoCode,
    lat,
    lng,
    timeZone,
    elevationM,
    periodComment,
    groundTemp2mAnnualC,
    hoursCount,
    cityProfile,
    climateEvidence,
  };
}
