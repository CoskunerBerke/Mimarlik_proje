import {
  BuildingFunctionKey,
  CityClimateProfile,
  EvaluatedMaterial,
  MaterialCategoryKey,
  MaterialItem,
} from '../types/architecture';
import { MATERIALS_DB } from '../data/materials';

export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategoryKey, string> = {
  structure: '01 Taşıyıcı Strüktür',
  envelope_wall: '02 Dış Duvar & Kabuk',
  insulation: '03 Isı & Ses Yalıtımı',
  facade_shading: '04 Cephe & Güneş Kırıcı',
  roof_finish: '05 Çatı Kaplama Katmanı',
  courtyard_ground: '06 Avlu & Peyzaj Zemini',
};

export type Ts825Zone2024 = 1 | 2 | 3 | 4 | 5 | 6;

export interface Ts825ZoneSpec {
  zone: Ts825Zone2024;
  label: string;
  hddRangeLabel: string;
  /** Dış duvar azami ısıl geçirgenlik katsayısı U_D (W/m²K) — TS 825:2024 */
  uWallMax: number;
  /** Çatı / tavan azami ısıl geçirgenlik katsayısı U_T (W/m²K) — TS 825:2024 */
  uRoofMax: number;
  /** Toprak / garaj temaslı taban azami ısıl geçirgenlik katsayısı U_t (W/m²K) — TS 825:2024 */
  uFloorMax: number;
  /** Pencere azami ısıl geçirgenlik katsayısı U_p (W/m²K) — TS 825:2024 */
  uWindowMax: number;
  /** %60 ve üzeri camlı cephelerde pencere sınırı U_p (W/m²K) */
  highGlazingUWindowMax: number;
  /** Cam güneş enerjisi kazanç faktörü (g / SHGC) kuralı */
  solarFactorGLabel: string;
  /** Soğutma enerjisi hesabı (TS EN ISO 52016-1) zorunluluğu */
  coolingCalcMandatory: boolean;
  /** Düşük yayınımlı (Low-E) kaplamalı cam zorunluluğu */
  lowEMandatory: boolean;
}

/**
 * TS 825:2024 (1 Nisan 2025 itibarıyla yürürlükte) 6 İklim Bölgeli Resmi Sınır Değerleri
 * - Bölge sayısı 4/5'ten 6'ya çıkarılmış, soğutma enerjisi hesabı tüm bölgelerde zorunlu kılınmıştır.
 * - Tüm bölgelerde Low-E kaplamalı cam ve U_p ≤ 1.80 W/m²K (yüksek camlı cephelerde ≤ 1.60 W/m²K) zorunludur.
 */
export const TS825_2024_LIMITS: Record<Ts825Zone2024, Ts825ZoneSpec> = {
  1: {
    zone: 1,
    label: '1. İklim Bölgesi (Çok Sıcak / Kıyı)',
    hddRangeLabel: 'HDD < 1.050',
    uWallMax: 0.45,
    uRoofMax: 0.35,
    uFloorMax: 0.40,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≤ 0.45 (Güneş Kontrollü Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
  2: {
    zone: 2,
    label: '2. İklim Bölgesi (Sıcak / Ilıman Kıyı)',
    hddRangeLabel: '1.050 – 1.649 HDD',
    uWallMax: 0.40,
    uRoofMax: 0.30,
    uFloorMax: 0.35,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≤ 0.45 (Güneş Kontrollü Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
  3: {
    zone: 3,
    label: '3. İklim Bölgesi (Ilıman / Marmara-Ege Geçiş)',
    hddRangeLabel: '1.650 – 2.249 HDD',
    uWallMax: 0.40,
    uRoofMax: 0.30,
    uFloorMax: 0.35,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≤ 0.45 (Güneş Kontrollü Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
  4: {
    zone: 4,
    label: '4. İklim Bölgesi (Serin Karasal / İç Anadolu)',
    hddRangeLabel: '2.250 – 2.949 HDD',
    uWallMax: 0.35,
    uRoofMax: 0.25,
    uFloorMax: 0.30,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≥ 0.55 (Pasif Güneş Kazançlı Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
  5: {
    zone: 5,
    label: '5. İklim Bölgesi (Soğuk Karasal / Yüksek Yayla)',
    hddRangeLabel: '2.950 – 3.749 HDD',
    uWallMax: 0.25,
    uRoofMax: 0.20,
    uFloorMax: 0.25,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≥ 0.55 (Pasif Güneş Kazançlı Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
  6: {
    zone: 6,
    label: '6. İklim Bölgesi (Çok Soğuk / Doğu Anadolu)',
    hddRangeLabel: 'HDD ≥ 3.750',
    uWallMax: 0.25,
    uRoofMax: 0.20,
    uFloorMax: 0.25,
    uWindowMax: 1.80,
    highGlazingUWindowMax: 1.60,
    solarFactorGLabel: 'g ≥ 0.55 (Pasif Güneş Kazançlı Low-E)',
    coolingCalcMandatory: true,
    lowEMandatory: true,
  },
};

export const TS825_LIMITS = TS825_2024_LIMITS;

/** Yıllık ısıtma gün-derece (HDD, 18°C tabanlı) değerine göre TS 825:2024 6 bölge sınıflandırması */
export function classifyTs825Zone2024(hdd: number): Ts825Zone2024 {
  if (hdd < 1050) return 1;
  if (hdd < 1650) return 2;
  if (hdd < 2250) return 3;
  if (hdd < 2950) return 4;
  if (hdd < 3750) return 5;
  return 6;
}

export function haversineRoadDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Karayolu kıvrım katsayısı (1.22)
  return Math.round(R * c * 1.22);
}

export function evaluateMaterialsForProject(
  city: CityClimateProfile,
  funcKey: BuildingFunctionKey,
  preferLightweight = false
): EvaluatedMaterial[] {
  return MATERIALS_DB.map((mat) => {
    const distanceKm = haversineRoadDistanceKm(city.lat, city.lng, mat.originLat, mat.originLng);
    const massPerM2 = mat.densityKgM3 * mat.defaultThicknessM; // kg/m²
    const materialCarbonKgM2 = Number((massPerM2 * mat.embodiedCarbonKgCo2PerKg).toFixed(1));
    // Kamyon lojistiği ~0.085 kgCO2e / ton-km
    const transportCarbonKgM2 = Number((((massPerM2 / 1000) * distanceKm) * 0.085).toFixed(2));
    const totalCarbonKgM2 = Number((materialCarbonKgM2 + transportCarbonKgM2).toFixed(1));

    const thermalResistanceR = Number((mat.defaultThicknessM / Math.max(0.02, mat.lambdaWmK)).toFixed(2));

    // 1. İklim ve Zemin Uyumu Skoru
    let climateFitScore = mat.suitableClimates.includes(city.climateType) ? 88 : 58;
    if (city.ts825Zone >= 4 && mat.frostResistance === 'yüksek') climateFitScore += 8;
    if (city.ts825Zone >= 4 && mat.frostResistance !== 'yüksek') climateFitScore -= 16;
    if (city.seasons.summer.humidityPct >= 65 && mat.vaporPermeability === 'yüksek') climateFitScore += 7;
    if (city.climateType === 'hot_arid' && mat.densityKgM3 >= 1800 && !preferLightweight) climateFitScore += 8;
    // Yumuşak zemin / deprem bölgesinde hafif malzeme avantajı
    if (preferLightweight) {
      if (massPerM2 <= 220) climateFitScore += 9;
      else if (massPerM2 >= 550) climateFitScore -= 14;
    }
    climateFitScore = Math.max(35, Math.min(99, climateFitScore));

    // 2. Erişilebilirlik & Yerel Tedarik Skoru
    const distScore = Math.max(25, Math.min(100, 104 - distanceKm * 0.068));
    const craftBonus =
      mat.localCraftAvailability === 'çok yaygın'
        ? 10
        : mat.localCraftAvailability === 'yaygın'
        ? 4
        : -6;
    const accessibilityScore = Math.max(30, Math.min(99, Math.round(distScore + craftBonus)));

    // 3. Sürdürülebilirlik Skoru
    let susRaw = 68;
    if (mat.embodiedCarbonKgCo2PerKg < 0) susRaw += 24; // Biyojenik negatif karbon
    else if (mat.embodiedCarbonKgCo2PerKg < 0.08) susRaw += 16;
    else if (mat.embodiedCarbonKgCo2PerKg > 1.0) susRaw -= 10;

    susRaw += mat.recyclabilityPct * 0.1;
    susRaw += mat.renewableContentPct * 0.08;
    if (distanceKm <= 500) susRaw += 5;
    const sustainabilityScore = Math.max(40, Math.min(99, Math.round(susRaw)));

    // 4. Bina Fonksiyonu Uyumu
    const functionFitScore = mat.suitableFunctions.includes(funcKey) ? 92 : 66;

    const overallScore = Math.round(
      climateFitScore * 0.34 +
        sustainabilityScore * 0.26 +
        accessibilityScore * 0.22 +
        functionFitScore * 0.18
    );

    return {
      material: mat,
      distanceKm,
      climateFitScore,
      accessibilityScore,
      sustainabilityScore,
      functionFitScore,
      overallScore,
      transportCarbonKgM2,
      materialCarbonKgM2,
      totalCarbonKgM2,
      thermalResistanceR,
      isRegionalLeed: distanceKm <= 500,
    };
  }).sort((a, b) => b.overallScore - a.overallScore);
}

export function getRecommendedMaterialSelection(
  evaluated: EvaluatedMaterial[]
): Record<MaterialCategoryKey, string> {
  const categories: MaterialCategoryKey[] = [
    'structure',
    'envelope_wall',
    'insulation',
    'facade_shading',
    'roof_finish',
    'courtyard_ground',
  ];
  const pick: Partial<Record<MaterialCategoryKey, string>> = {};
  for (const cat of categories) {
    const best = evaluated.find((e) => e.material.category === cat);
    if (best) pick[cat] = best.material.id;
  }
  return pick as Record<MaterialCategoryKey, string>;
}

export interface AssemblySummary {
  wallUValueWm2K: number;
  roofUValueWm2K: number;
  ts825WallLimit: number;
  ts825RoofLimit: number;
  ts825Spec: Ts825ZoneSpec;
  passesTs825: boolean;
  passesTs825Roof: boolean;
  recommendedInsulationThicknessCm: number;
  recommendedRoofInsulationCm: number;
  /** 01.01.2025 itibarıyla Türkiye'de ≥ 2.000 m² yeni yapılarda zorunlu nSEB (B sınıfı + ≥%10 Yenilenebilir) */
  nsebMandatory: boolean;
  nsebRenewableMinPct: number;
  thermalLagHours: number;
  embodiedCarbonPerBuiltM2: number;
  totalProjectCarbonTons: number;
  baselineConventionalTons: number;
  carbonSavedPct: number;
  regionalRatioPct: number;
}

export function calculateAssemblySummary(
  selectedIds: Record<MaterialCategoryKey, string>,
  evaluated: EvaluatedMaterial[],
  city: CityClimateProfile,
  totalBuiltAreaM2: number
): AssemblySummary {
  const findEval = (id: string) => evaluated.find((e) => e.material.id === id);

  const wallMat = findEval(selectedIds.envelope_wall);
  const insMat = findEval(selectedIds.insulation);
  const facMat = findEval(selectedIds.facade_shading);
  const strMat = findEval(selectedIds.structure);
  const roofMat = findEval(selectedIds.roof_finish);
  const grdMat = findEval(selectedIds.courtyard_ground);

  const ts825Spec = TS825_2024_LIMITS[city.ts825Zone] ?? TS825_2024_LIMITS[3];
  const insLambda = Math.max(0.025, Math.min(0.06, insMat?.material.lambdaWmK ?? 0.036));
  const wallCoreR = (wallMat?.thermalResistanceR ?? 0.95) + (facMat?.thermalResistanceR ?? 0.12) * 0.4;

  // TS 825:2024 U_D ve U_T sınırlarını karşılayacak minimum yalıtım kalınlığı (cm)
  const rsiRseWall = 0.17;
  const rNeededWall = Math.max(0.5, 1 / ts825Spec.uWallMax - rsiRseWall - wallCoreR);
  const recommendedInsulationThicknessCm = Math.max(
    6,
    Math.ceil((rNeededWall * insLambda * 100) / 1) // 1 cm hassasiyetle yukarı yuvarla
  );

  const rsiRseRoof = 0.14;
  const roofCoreR = (roofMat?.thermalResistanceR ?? 0.35) + 0.15;
  const rNeededRoof = Math.max(1.2, 1 / ts825Spec.uRoofMax - rsiRseRoof - roofCoreR);
  const recommendedRoofInsulationCm = Math.max(
    10,
    Math.ceil((rNeededRoof * insLambda * 100) / 1)
  );

  // Seçili yalıtım malzemesinin TS 825:2024 kalınlığında veya en az varsayılan kalınlığında oluşturduğu R değeri
  const effectiveWallInsR = Math.max(
    insMat?.thermalResistanceR ?? 2.2,
    (recommendedInsulationThicknessCm / 100) / insLambda
  );
  const rWall = rsiRseWall + wallCoreR + effectiveWallInsR;
  const wallUValueWm2K = Number((1 / Math.max(0.3, rWall)).toFixed(2));

  const effectiveRoofInsR = (recommendedRoofInsulationCm / 100) / insLambda;
  const rRoof = rsiRseRoof + roofCoreR + effectiveRoofInsR;
  const roofUValueWm2K = Number((1 / Math.max(0.25, rRoof)).toFixed(2));

  const ts825WallLimit = ts825Spec.uWallMax;
  const ts825RoofLimit = ts825Spec.uRoofMax;
  const passesTs825 = wallUValueWm2K <= ts825WallLimit;
  const passesTs825Roof = roofUValueWm2K <= ts825RoofLimit;
  const nsebMandatory = totalBuiltAreaM2 >= 2000;
  const nsebRenewableMinPct = 10;

  // Termal faz kayması (saat) tahmini: ısıl kapasite ve kalınlık fonksiyonu
  const wallHeatCap =
    (wallMat ? wallMat.material.densityKgM3 * wallMat.material.defaultThicknessM * wallMat.material.specificHeatJkgK : 180000) +
    (insMat ? insMat.material.densityKgM3 * (recommendedInsulationThicknessCm / 100) * insMat.material.specificHeatJkgK : 14000);
  const thermalLagHours = Number(
    Math.min(14.5, Math.max(3.5, 2.8 + wallHeatCap / 82000 + effectiveWallInsR * 0.8)).toFixed(1)
  );

  // İnşaat m² başına eşdeğer gömülü karbon (gerçek duvar & çatı yalıtım kalınlıklarına ölçeklenmiş)
  const insDefaultCm = Math.max(4, (insMat?.material.defaultThicknessM ?? 0.1) * 100);
  const wallInsScale = recommendedInsulationThicknessCm / insDefaultCm;
  const roofInsScale = recommendedRoofInsulationCm / insDefaultCm;
  const insBaseCarbon = insMat?.totalCarbonKgM2 ?? 12;

  const strCarbon = (strMat?.totalCarbonKgM2 ?? 65) * 1.35;
  const envCarbon =
    ((wallMat?.totalCarbonKgM2 ?? 28) +
      insBaseCarbon * wallInsScale +
      (facMat?.totalCarbonKgM2 ?? 14)) *
    0.72;
  const roofCarbon = ((roofMat?.totalCarbonKgM2 ?? 18) + insBaseCarbon * roofInsScale) * 0.35;
  const grdCarbon = (grdMat?.totalCarbonKgM2 ?? 6) * 0.25;
  const mepFinishesFixed = 78; // Sabit cam, doğrama ve MEP payı (kgCO2e/m²)

  const embodiedCarbonPerBuiltM2 = Math.round(
    Math.max(45, strCarbon + envCarbon + roofCarbon + grdCarbon + mepFinishesFixed)
  );

  const totalProjectCarbonTons = Math.round((embodiedCarbonPerBuiltM2 * totalBuiltAreaM2) / 1000);
  // Geleneksel C30 betonarme + XPS + standart tuğla referans bina (~430 kgCO2e/m²)
  const baselineConventionalTons = Math.round((430 * totalBuiltAreaM2) / 1000);
  const carbonSavedPct = Math.round(
    ((baselineConventionalTons - totalProjectCarbonTons) / Math.max(1, baselineConventionalTons)) * 100
  );

  const chosenList = [strMat, wallMat, insMat, facMat, roofMat, grdMat].filter(
    Boolean
  ) as EvaluatedMaterial[];
  const regionalCount = chosenList.filter((c) => c.isRegionalLeed).length;
  const regionalRatioPct = chosenList.length
    ? Math.round((regionalCount / chosenList.length) * 100)
    : 0;

  return {
    wallUValueWm2K,
    roofUValueWm2K,
    ts825WallLimit,
    ts825RoofLimit,
    ts825Spec,
    passesTs825,
    passesTs825Roof,
    recommendedInsulationThicknessCm,
    recommendedRoofInsulationCm,
    nsebMandatory,
    nsebRenewableMinPct,
    thermalLagHours,
    embodiedCarbonPerBuiltM2,
    totalProjectCarbonTons,
    baselineConventionalTons,
    carbonSavedPct,
    regionalRatioPct,
  };
}
