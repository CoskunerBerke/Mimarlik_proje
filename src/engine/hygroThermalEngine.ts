import { CityClimateProfile, MassBlock, SeasonKey } from '../types/architecture';
import { WindDirectionBin } from './realSiteAnalyzer';

export interface SeasonalPsychrometrics {
  season: SeasonKey;
  seasonLabel: string;
  meanTempC: number;
  diurnalRangeC: number; // Gece-gündüz sıcaklık farkı (ΔT = Tmax - Tmin)
  relativeHumidityPct: number;
  dewPointC: number; // Çiğ noktası sıcaklığı (°C)
  vaporPressureHpa: number; // Su buharı kısmi basıncı (hPa)
  humidityRatioGKg: number; // Mutlak nem oranı (g buhar / kg kuru hava)
  enthalpyKjKg: number; // Özgül entalpi (kJ/kg)
  comfortNote: string;
}

export interface MassingOrientationGuidance {
  /** Güney (180°) referansına göre önerilen sapma: + değer Güneydoğuya (GD), - değer Güneybatıya (GB) dönüş */
  recommendedRotationDeg: number;
  /** Ana uzun cephenin baktığı gerçek coğrafi pusula azimutu (0°=K, 90°=D, 180°=G, 270°=B) */
  mainFacadeAzimuthDeg: number;
  /** Ana uzun eksenin uzandığı doğrultu metni (örn. "78° KD — 258° GB Ekseni") */
  longAxisBearingLabel: string;
  /** Optimum yönelim tolerans aralığı (pusula derecesi) */
  optimalAzimuthRangeDeg: [number, number];
  /** Güney referanslı anlaşılır özet (örn. "Güneye göre 12° Güneydoğuya dönük (168° GGD)") */
  humanSummary: string;
  /** Olgyay biyoklimatik uzunluk / derinlik oranı */
  recommendedAspectRatioLabel: string;
  recommendedAspectRatioMin: number;
  recommendedAspectRatioMax: number;
  /** Önerilen kompaktlık (Yüzey / Hacim oranı S/V) */
  targetSvRatioLabel: string;
  /** Paralel kütleler arası minimum kış güneşi açıklık katsayısı (D / H) */
  minSolarSpacingMultiplierDH: number;
  /** Hakim rüzgar ile kütle ekseni arasındaki ilişki */
  windAxisStrategy: string;
  /** Tasarımı dikte etmeden öğrenciye yol gösteren yalın kütlesel ilkeler */
  conceptualMassingPrinciples: string[];
}

export interface HumidityAndThermalMassAnalysis {
  annualAvgRhPct: number;
  summerRhPct: number;
  winterRhPct: number;
  summerDewPointC: number;
  winterDewPointC: number;
  summerHumidityRatioGKg: number;
  winterHumidityRatioGKg: number;
  summerVaporPressureHpa: number;
  winterVaporPressureHpa: number;
  summerDiurnalRangeC: number;
  winterDiurnalRangeC: number;
  barometricPressureHpa: number;
  humidityRegimeTitle: string;
  condensationRiskLabel: 'Düşük' | 'Orta (Buhar Dengeleyici Katman)' | 'Yüksek (Yoğuşma & Buhar Kesici Kritik)';
  condensationNote: string;
  /** Givoni biyoklimatik diyagramına göre Nem × Termal Kütle & Kütle Geçirgenliği kararı */
  thermalMassStrategyTitle: string;
  recommendedTimeLagHours: { min: number; max: number };
  recommendedPorosityLabel: string;
  hygroMassRules: string[];
  seasonalPsychrometrics: SeasonalPsychrometrics[];
  orientation: MassingOrientationGuidance;
}

const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: 'İlkbahar',
  summer: 'Yaz',
  autumn: 'Sonbahar',
  winter: 'Kış',
};

/** Rakıma göre standart atmosfer basıncı (hPa) — ASHRAE Fundamentals */
export function calcBarometricPressureHpa(elevationM: number): number {
  const z = Math.max(-50, Math.min(4500, elevationM));
  return Number((1013.25 * Math.pow(1 - 2.25577e-5 * z, 5.25588)).toFixed(1));
}

/** Magnus-Tetens psikrometrik denklemleri ile Çiğ Noktası, Buhar Basıncı, Nem Oranı ve Entalpi */
export function calcPsychrometricState(
  tempC: number,
  rhPct: number,
  pressureHpa: number
): {
  dewPointC: number;
  vaporPressureHpa: number;
  humidityRatioGKg: number;
  enthalpyKjKg: number;
} {
  const rh = Math.max(5, Math.min(100, rhPct));
  const es = 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5));
  const e = Math.max(0.2, (es * rh) / 100);
  const lnRatio = Math.log(e / 6.112);
  const dewPointC = Number(((243.5 * lnRatio) / (17.67 - lnRatio)).toFixed(1));
  const wKgKg = (0.62198 * e) / Math.max(50, pressureHpa - e);
  const humidityRatioGKg = Number((wKgKg * 1000).toFixed(1));
  const enthalpyKjKg = Number((1.006 * tempC + wKgKg * (2501 + 1.86 * tempC)).toFixed(1));

  return {
    dewPointC,
    vaporPressureHpa: Number(e.toFixed(1)),
    humidityRatioGKg,
    enthalpyKjKg,
  };
}

function normalizeCompassDeg(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

function compassSectorCode(deg: number): string {
  const d = normalizeCompassDeg(deg);
  const codes = [
    'K',
    'KKD',
    'KD',
    'DKD',
    'D',
    'DGD',
    'GD',
    'GGD',
    'G',
    'GGB',
    'GB',
    'BGB',
    'B',
    'BKB',
    'KB',
    'KKB',
  ];
  return codes[Math.round(d / 22.5) % 16];
}

/**
 * Seçili arsanın sıcaklık, bağıl nem, gece-gündüz genliği, rüzgar gülü ve enlemine göre
 * Givoni & Olgyay tabanlı Psikrometrik Nem-Kütle ve Yalın Kütle Oryantasyonu analizi üretir.
 */
export function computeHygroThermalAndOrientation(
  city: CityClimateProfile,
  annualWindRose?: WindDirectionBin[]
): HumidityAndThermalMassAnalysis {
  const pressureHpa = calcBarometricPressureHpa(city.elevationM);
  const seasonOrder: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];

  const seasonalPsychrometrics: SeasonalPsychrometrics[] = seasonOrder.map((sk) => {
    const st = city.seasons[sk];
    const diurnal = Number(Math.max(3.5, st.maxTempC - st.minTempC).toFixed(1));
    const psy = calcPsychrometricState(st.avgTempC, st.humidityPct, pressureHpa);

    let comfortNote = 'Dengeli higrotermal bölge';
    if (sk === 'summer') {
      if (psy.dewPointC >= 19 || (st.humidityPct >= 68 && st.avgTempC >= 23)) {
        comfortNote = 'Buhar basıncı yüksek (bunaltıcı nem): Hava hızı ve geçirgen kütle şart';
      } else if (st.humidityPct <= 42 && st.maxTempC >= 31) {
        comfortNote = `Kurak sıcak & yüksek ΔT (${diurnal}°C): Termal kütle faz gecikmesi ve gölgeleme ideal`;
      } else {
        comfortNote = 'Gölgeleme ve doğal çapraz havalandırma ile pasif yaz konforu sağlanır';
      }
    } else if (sk === 'winter') {
      if (st.avgTempC <= 2) {
        comfortNote = 'Düşük dış buhar basıncı & yoğuşma sınırı: Kompakt kütle ve ısı/buhar kontrolü';
      } else if (st.humidityPct >= 75) {
        comfortNote = 'Serin-nemli kış: Rüzgar sızdırmazlığı ve güney radyasyon kazanımı öncelikli';
      }
    }

    return {
      season: sk,
      seasonLabel: SEASON_LABELS[sk],
      meanTempC: st.avgTempC,
      diurnalRangeC: diurnal,
      relativeHumidityPct: st.humidityPct,
      dewPointC: psy.dewPointC,
      vaporPressureHpa: psy.vaporPressureHpa,
      humidityRatioGKg: psy.humidityRatioGKg,
      enthalpyKjKg: psy.enthalpyKjKg,
      comfortNote,
    };
  });

  const sumPsy = seasonalPsychrometrics[1];
  const winPsy = seasonalPsychrometrics[3];
  const annualAvgRhPct = Math.round(
    seasonalPsychrometrics.reduce((acc, s) => acc + s.relativeHumidityPct, 0) / 4
  );

  // Kış iç ortam (20°C, %50 RH -> iç çiğ noktası ~9.3°C) ile dış kış sıcaklığı/nemi karşılaştırması
  const winterMinT = city.seasons.winter.minTempC;
  const vaporDiffHpa = Number((11.7 - winPsy.vaporPressureHpa).toFixed(1)); // 20°C %50 RH iç buhar basıncı ~11.7 hPa

  let condensationRiskLabel: HumidityAndThermalMassAnalysis['condensationRiskLabel'] = 'Düşük';
  let condensationNote =
    'Kış dış sıcaklıkları ılıman seyrettiğinden standart dıştan ısı yalıtımı yüzey yoğuşmasını önlemek için yeterlidir.';

  if (winterMinT <= -4 || (city.seasons.winter.humidityPct >= 78 && winterMinT <= 2)) {
    condensationRiskLabel = 'Yüksek (Yoğuşma & Buhar Kesici Kritik)';
    condensationNote = `Kış minimum sıcaklığı (${winterMinT}°C), iç ortam çiğ noktası sınırının (~9.3°C) çok altına inmektedir (İç-dış buhar basıncı farkı ΔP ≈ ${Math.max(
      2,
      vaporDiffHpa
    )} hPa). Isı köprülerinden kaçınan yalın/kompakt kütle ve sıcak tarafta buhar kesici katman zorunludur.`;
  } else if (winterMinT <= 4 || city.seasons.winter.humidityPct >= 72) {
    condensationRiskLabel = 'Orta (Buhar Dengeleyici Katman)';
    condensationNote = `Kış gece sıcaklığı (${winterMinT}°C) iç ortam çiğ noktası (9.3°C) altına düşmektedir. Kuzey cephe köşelerinde küf/yoğuşma olmaması için kesintisiz dış yalıtım ve buhar dengeleyici detay önerilir.`;
  }

  // Givoni & Olgyay Nem × Termal Kütle ve Kütle Geçirgenliği (Porosity) Analizi
  let humidityRegimeTitle = 'Ilıman Dengeli Nem Rejimi';
  let thermalMassStrategyTitle = 'Orta Termal Kütle + Kontrollü Doğal Havalandırma';
  let recommendedTimeLagHours = { min: 6, max: 9 };
  let recommendedPorosityLabel = 'Orta Geçirgenlik (Yarı-Açık Avlulu veya Kademeli Kütle)';
  const hygroMassRules: string[] = [];

  if (city.climateType === 'cold_mountain' || city.heatingDegreeDays >= 3000) {
    humidityRegimeTitle = `Soğuk İklim & Kış Buhar Basıncı Rejimi (Kış RH %${winPsy.relativeHumidityPct}, HDD ${city.heatingDegreeDays})`;
    thermalMassStrategyTitle = 'İçeride Yalıtılmış Termal Kütle + Maksimum Kütle Kompaktlığı';
    recommendedTimeLagHours = { min: 7, max: 10 };
    recommendedPorosityLabel = 'Kompakt Kütle Formu (Düşük S/V Oranı ≤ 0.34 — Minimum Isı Kaybı)';
    hygroMassRules.push(
      `Yüksek ısıtma yükü (HDD ${city.heatingDegreeDays}) ve kış yoğuşma riski nedeniyle kütle parçalanmamalı; dış yüzey/hacim oranı (S/V) minimumda tutulan kompakt kütle seçilmelidir.`
    );
    hygroMassRules.push(
      `Güney cepheden alınan kış güneşini depolayacak iç termal kütle (döşeme/iç duvar), dıştan kesintisiz ısı yalıtımı ile korunmalıdır.`
    );
  } else if (sumPsy.relativeHumidityPct >= 64 && city.seasons.summer.avgTempC >= 21) {
    humidityRegimeTitle = `Yüksek Nemli İklim Rejimi (Yaz RH %${sumPsy.relativeHumidityPct}, Çiğ Noktası ${sumPsy.dewPointC}°C)`;
    thermalMassStrategyTitle = 'Hafif-Orta Termal Kütle + Rüzgar Geçirgen Ayrık Kütle';
    recommendedTimeLagHours = { min: 3, max: 6 };
    recommendedPorosityLabel = 'Yüksek Geçirgenlik (Ayrık / Kademeli Rüzgar Koridorlu Kütleler)';
    hygroMassRules.push(
      `Yaz bağıl nemi (%${sumPsy.relativeHumidityPct}) yüksek ve gece-gündüz sıcaklık farkı düşük (ΔT = ${sumPsy.diurnalRangeC}°C) olduğu için aşırı ağır termal kütle gece soğuyamaz ve ısıyı hapseder.`
    );
    hygroMassRules.push(
      `Kütleler tek bir kapalı/masif blok yerine rüzgarın aralarından akabileceği ayrık, kademeli veya ince kesitli (derinlik ≤ 11–13 m) hacimler olarak kurgulanmalıdır.`
    );
    hygroMassRules.push(
      `Zemin neminden ve durgun hava tabakasından korunmak için kütle tabanının alt kotlarda havalandırılması veya subasman/pilotis ile yükseltilmesi avantaj sağlar.`
    );
  } else if (sumPsy.relativeHumidityPct <= 46 && sumPsy.diurnalRangeC >= 11) {
    humidityRegimeTitle = `Düşük Nemli / Kurak Yaz Rejimi (Yaz RH %${sumPsy.relativeHumidityPct}, Gece-Gündüz ΔT ${sumPsy.diurnalRangeC}°C)`;
    thermalMassStrategyTitle = 'Yüksek Termal Kütle (8–12 Saat Faz Gecikmesi) + Kompakt Gölgeleme';
    recommendedTimeLagHours = { min: 8, max: 12 };
    recommendedPorosityLabel = 'Düşük-Orta Geçirgenlik (Birbirini Gölgeleyen Kompakt / Avlulu Kütle)';
    hygroMassRules.push(
      `Düşük nem (%${sumPsy.relativeHumidityPct}) sayesinde gündüz ile gece arasında ${sumPsy.diurnalRangeC}°C sıcaklık farkı oluşmaktadır; yüksek ısıl kütle gündüz pik ısısını 8–12 saat geciktirip gece serinliğiyle boşaltır.`
    );
    hygroMassRules.push(
      `Güneş radyasyonuna maruz dış yüzey alanını azaltmak için kütleler birbirini gölgeleyecek yakınlıkta veya gölgeli iç avlu etrafında kompakt tutulmalıdır.`
    );
    hygroMassRules.push(
      `Avlu veya kütleler arası boşlukta su/bitki öğesi kullanımı düşük nemde buharlaşmalı serinleme (evaporative cooling) etkisini doğrudan artırır.`
    );
  } else {
    humidityRegimeTitle = `Ilıman Geçiş Nem Rejimi (Yıllık Ort. RH %${annualAvgRhPct}, Yaz ΔT ${sumPsy.diurnalRangeC}°C)`;
    thermalMassStrategyTitle = 'Dengeli Termal Kütle (6–9 Saat Faz Gecikmesi) + Esnek Kütle Kurgusu';
    recommendedTimeLagHours = { min: 6, max: 9 };
    recommendedPorosityLabel = 'Dengeli Kompaktlık (Güneye Açılan U / L veya İnce Lineer Kütle)';
    hygroMassRules.push(
      `Mevsimsel nem (%${winPsy.relativeHumidityPct} kış / %${sumPsy.relativeHumidityPct} yaz) ve ${sumPsy.diurnalRangeC}°C yaz gece-gündüz farkı orta-yüksek termal kütle ile gece havalandırmasını birlikte destekler.`
    );
    hygroMassRules.push(
      `Kışın rüzgar kalkanı oluştururken yazın çapraz hava akışını kesmeyen L, U veya kademeli lineer kütle dizilimi en dengeli başlangıç kararını verir.`
    );
  }

  // ============================================================================
  // KÜTLE ORYANTASYONU HESABI (Olgyay Solar-Thermal Axis + Hakim Rüzgar Düzeltmesi)
  // ============================================================================
  // Temel ilke: Kuzey yarımkürede (36°-42°K Türkiye enlemleri) uzun eksen Doğu-Batı'ya yakın
  // kurgulanır; ancak sabah ısınması ve öğleden sonra Batı/Güneybatı (240°-285°) aşırı ısınmasından
  // kaçınmak için ana cephe Güney'den 10°-22° Güneydoğu'ya (158°-170° azimut) çevrilir.
  // Yüksek nemli bölgelerde ise yaz serinletici rüzgarını (deniz meltemi / imbat / poyraz)
  // cepheye 15°-30° eğik açıyla alacak şekilde ince ayar yapılır.
  const summerWindDeg = city.seasons.summer.windDirectionDeg;
  const winterWindDeg = city.seasons.winter.windDirectionDeg;
  const topAnnualWind = annualWindRose?.[0];

  let baseRotDeg = 14; // +14° => Ana cephe 166° (Güneye göre 14° Güneydoğuya dönük)
  let aspectMin = 1.4;
  let aspectMax = 2.0;
  let targetSvRatioLabel = 'S/V ≤ 0.38 (Dengeli)';

  if (city.climateType === 'cold_mountain') {
    baseRotDeg = 15; // Sabah güneşini hızla alıp kuzeybatı karayelinden kaçış
    aspectMin = 1.15;
    aspectMax = 1.55;
    targetSvRatioLabel = 'S/V ≤ 0.32 (Kompakt)';
  } else if (city.climateType === 'hot_arid') {
    baseRotDeg = 20; // Kavurucu batı güneşinden maksimum kaçış (160° GGD)
    aspectMin = 1.3;
    aspectMax = 1.75;
    targetSvRatioLabel = 'S/V ≤ 0.35 (Yoğun / Gölgeli)';
  } else if (city.climateType === 'hot_humid' || sumPsy.relativeHumidityPct >= 66) {
    // Nemli iklimde uzun ince kütle (Olgyay 1:1.7 – 1:2.6) + yaz rüzgarına duyarlı açı
    aspectMin = 1.7;
    aspectMax = 2.6;
    targetSvRatioLabel = 'S/V ≈ 0.40–0.52 (İnce & Havadar)';
    // Eğer yaz meltemi GB/B (İmbat ~230-270°) veya KD (Poyraz ~45°) ise aşırı batı güneşi almadan meltem yakala
    if (summerWindDeg >= 200 && summerWindDeg <= 280) {
      baseRotDeg = 6; // 174° G (Güneye yakın, hem batı güneşini sınırlar hem GB meltemini eğik alır)
    } else {
      baseRotDeg = 12; // 168° GGD (KD Poyraz rüzgarını kuzeydoğu cepheden eğik yakalar)
    }
  } else if (city.climateType === 'temperate_marine') {
    baseRotDeg = 12;
    aspectMin = 1.5;
    aspectMax = 2.2;
    targetSvRatioLabel = 'S/V ≈ 0.36–0.44';
  } else {
    baseRotDeg = 15;
    aspectMin = 1.4;
    aspectMax = 1.9;
    targetSvRatioLabel = 'S/V ≤ 0.36';
  }

  // Kış rüzgarı tam Güneydoğu'dan sert esiyorsa sapmayı hafif azalt
  if (winterWindDeg >= 120 && winterWindDeg <= 165 && city.seasons.winter.windSpeedMs >= 3.5) {
    baseRotDeg = Math.max(5, baseRotDeg - 6);
  }

  const mainFacadeAzimuthDeg = normalizeCompassDeg(180 - baseRotDeg);
  const axisEnd1 = normalizeCompassDeg(mainFacadeAzimuthDeg - 90);
  const axisEnd2 = normalizeCompassDeg(mainFacadeAzimuthDeg + 90);
  const minOptAz = normalizeCompassDeg(mainFacadeAzimuthDeg - 10);
  const maxOptAz = normalizeCompassDeg(mainFacadeAzimuthDeg + 10);

  // 21 Aralık öğle güneş yüksekliğine göre kütleler arası minimum gölge mesafesi (D/H)
  const winterNoonAlt = Math.max(18, 90 - Math.abs(city.lat) - 23.45);
  const minSolarSpacingMultiplierDH = Number(
    Math.min(2.6, Math.max(1.25, 1 / Math.tan((winterNoonAlt * Math.PI) / 180) * 0.85)).toFixed(2)
  );

  const dirWord =
    baseRotDeg > 2
      ? `Güneye göre ${baseRotDeg}° Güneydoğuya dönük`
      : baseRotDeg < -2
        ? `Güneye göre ${Math.abs(baseRotDeg)}° Güneybatıya dönük`
        : 'Tam Güney (180°) yönelimli';

  const windAxisStrategy = topAnnualWind
    ? `Yıllık hakim rüzgar ${topAnnualWind.name} (%${topAnnualWind.frequencyPct}) yönündedir. Önerilen ${axisEnd1}°–${axisEnd2}° kütle ekseni, kış rüzgarı türbülansını kırarken yazın kütle yüzeylerinde eğik basınç farkıyla doğal havalandırma üretir.`
    : `Uzun kütle ekseni (${axisEnd1}°–${axisEnd2}°), kış güneşini dik alırken batı aşırı ısınmasını keser.`;

  const conceptualMassingPrinciples: string[] = [
    `Uzun Eksen Doğrultusu: Kütle uzun kenarını ${axisEnd1}° (${compassSectorCode(
      axisEnd1
    )}) — ${axisEnd2}° (${compassSectorCode(
      axisEnd2
    )}) eksenine oturtun; ana cephe ${mainFacadeAzimuthDeg}° (${compassSectorCode(
      mainFacadeAzimuthDeg
    )}) yönüne baksın.`,
    `Kütle Oranı (En / Boy): Bu iklim ve bağıl nem (%${sumPsy.relativeHumidityPct}) için ideal kütle plan oranı 1 : ${aspectMin.toFixed(
      1
    )} ile 1 : ${aspectMax.toFixed(1)} aralığındadır (${targetSvRatioLabel}).`,
    `Kütleler Arası Açıklık: Birden fazla kütle kullanılacaksa kış güneşinin arka kütleye ulaşması için güneydeki kütle yüksekliğinin en az ${minSolarSpacingMultiplierDH} katı (D ≥ ${minSolarSpacingMultiplierDH}×H) mesafe bırakın.`,
    `Batı Tamponu: 245°–290° Batı/Güneybatı yönüne geniş kütle yüzeyi vermekten kaçının; dolaşım ve servis çekirdeklerini bu yönde veya kış rüzgarı (${city.seasons.winter.windLabel}) tarafında kurgulayın.`,
  ];

  return {
    annualAvgRhPct,
    summerRhPct: sumPsy.relativeHumidityPct,
    winterRhPct: winPsy.relativeHumidityPct,
    summerDewPointC: sumPsy.dewPointC,
    winterDewPointC: winPsy.dewPointC,
    summerHumidityRatioGKg: sumPsy.humidityRatioGKg,
    winterHumidityRatioGKg: winPsy.humidityRatioGKg,
    summerVaporPressureHpa: sumPsy.vaporPressureHpa,
    winterVaporPressureHpa: winPsy.vaporPressureHpa,
    summerDiurnalRangeC: sumPsy.diurnalRangeC,
    winterDiurnalRangeC: winPsy.diurnalRangeC,
    barometricPressureHpa: pressureHpa,
    humidityRegimeTitle,
    condensationRiskLabel,
    condensationNote,
    thermalMassStrategyTitle,
    recommendedTimeLagHours,
    recommendedPorosityLabel,
    hygroMassRules,
    seasonalPsychrometrics,
    orientation: {
      recommendedRotationDeg: baseRotDeg,
      mainFacadeAzimuthDeg,
      longAxisBearingLabel: `${axisEnd1}° ${compassSectorCode(axisEnd1)} — ${axisEnd2}° ${compassSectorCode(axisEnd2)}`,
      optimalAzimuthRangeDeg: [minOptAz, maxOptAz],
      humanSummary: `${dirWord} (${mainFacadeAzimuthDeg}° ${compassSectorCode(mainFacadeAzimuthDeg)})`,
      recommendedAspectRatioLabel: `1 : ${aspectMin.toFixed(1)} – 1 : ${aspectMax.toFixed(1)}`,
      recommendedAspectRatioMin: aspectMin,
      recommendedAspectRatioMax: aspectMax,
      targetSvRatioLabel,
      minSolarSpacingMultiplierDH,
      windAxisStrategy,
      conceptualMassingPrinciples,
    },
  };
}

/** Aktif 3D soyut kütlelerin gerçek Yüzey/Hacim (S/V), Taban Alanı ve Narinlik metriklerini hesaplar */
export function computeLiveMassingMetrics(blocks: MassBlock[]): {
  footprintM2: number;
  totalFloorAreaM2: number;
  volumeM3: number;
  envelopeSurfaceM2: number;
  svRatio: number;
  avgHeightM: number;
  avgAspectRatio: number;
} {
  if (blocks.length === 0) {
    return {
      footprintM2: 0,
      totalFloorAreaM2: 0,
      volumeM3: 0,
      envelopeSurfaceM2: 0,
      svRatio: 0,
      avgHeightM: 0,
      avgAspectRatio: 1,
    };
  }

  let footprintM2 = 0;
  let totalFloorAreaM2 = 0;
  let volumeM3 = 0;
  let envelopeSurfaceM2 = 0;
  let weightedH = 0;
  let weightedAspect = 0;

  for (const b of blocks) {
    const fp = b.width * b.depth;
    const h = b.floors * b.floorHeight;
    const bsm = Math.max(0, b.basementFloors ?? 0);
    footprintM2 += fp;
    totalFloorAreaM2 += fp * (b.floors + bsm);
    volumeM3 += fp * h;
    const sharedDiscount = blocks.length > 1 ? 0.9 : 1.0;
    envelopeSurfaceM2 += fp + 2 * (b.width + b.depth) * h * sharedDiscount;
    weightedH += h * fp;
    const ratio = Math.max(b.width, b.depth) / Math.max(1, Math.min(b.width, b.depth));
    weightedAspect += ratio * fp;
  }

  return {
    footprintM2: Math.round(footprintM2),
    totalFloorAreaM2: Math.round(totalFloorAreaM2),
    volumeM3: Math.round(volumeM3),
    envelopeSurfaceM2: Math.round(envelopeSurfaceM2),
    svRatio: volumeM3 > 0 ? Number((envelopeSurfaceM2 / volumeM3).toFixed(2)) : 0,
    avgHeightM: footprintM2 > 0 ? Number((weightedH / footprintM2).toFixed(1)) : 0,
    avgAspectRatio: footprintM2 > 0 ? Number((weightedAspect / footprintM2).toFixed(2)) : 1,
  };
}

export interface SeasonalOutdoorUtci {
  season: SeasonKey;
  seasonLabel: string;
  /** Gündüz açık güneş altında dış mekan UTCI (°C) */
  sunExposedUtciC: number;
  /** Gölgeli avlu / kütle gölgesinde dış mekan UTCI (°C) */
  shadedUtciC: number;
  /** Gölgeleme / avlu kütle kurgusunun sağladığı termal stres azalması (°C) */
  shadeCoolingDeltaC: number;
  sunStressLabel: string;
  shadedStressLabel: string;
  /** ASHRAE 55 Doğal Havalandırmalı Uyarlanabilir İç Konfor Bandı (%80 kabul) */
  ashrae55OptC: number;
  ashrae55MinC: number;
  ashrae55MaxC: number;
}

export function classifyUtciStress(utciC: number): string {
  if (utciC > 46) return 'Aşırı Sıcaklık Stresi';
  if (utciC > 38) return 'Çok Güçlü Sıcaklık Stresi';
  if (utciC > 32) return 'Güçlü Sıcaklık Stresi';
  if (utciC > 26) return 'Orta Sıcaklık Stresi';
  if (utciC >= 9) return 'Termal Stres Yok (Konforlu)';
  if (utciC >= 0) return 'Hafif Soğuk Stresi';
  if (utciC >= -13) return 'Orta Soğuk Stresi';
  return 'Güçlü Soğuk Stresi';
}

/**
 * Bröde et al. (2012) / COST Action 730 Fiala-UTCI tabanlı dış mekan termal konfor indeksi.
 * Ta: Kuru termometre sıcaklığı (°C), Tmrt: Ortalama ışınım sıcaklığı (°C),
 * v10m: 10m rüzgar hızı (m/s), rhPct: Bağıl nem (%)
 */
export function estimateUtciC(
  taC: number,
  tmrtC: number,
  v10mMs: number,
  rhPct: number
): number {
  const v = Math.max(0.5, Math.min(17, v10mMs));
  const rh = Math.max(5, Math.min(100, rhPct));
  const es = 6.112 * Math.exp((17.67 * taC) / (taC + 243.5));
  const ea = (es * rh) / 100; // hPa
  const dTmrt = Math.max(-15, Math.min(45, tmrtC - taC));

  // Işınım etkisi (rüzgar arttıkça ışınım yükü konveksiyonla hafifçe dengelenir)
  const radOffset = dTmrt * (0.255 - 0.0085 * Math.min(10, v));

  // Rüzgar etkisi: 28°C altında serinletir (wind chill), 33°C üstünde kuru sıcak rüzgar yük bindirir
  let windOffset = 0;
  if (taC < 29) {
    const chillFactor = Math.max(0, 29 - taC);
    windOffset = -0.115 * chillFactor * Math.pow(v - 0.4, 0.56);
  } else if (taC > 33) {
    windOffset = 0.045 * (taC - 33) * Math.pow(v - 0.5, 0.45);
  }

  // Yüksek nem + yüksek sıcaklık buharlaşma engeli
  let humOffset = 0;
  if (taC > 22 && ea > 14) {
    humOffset = 0.135 * (ea - 14) * Math.min(1.6, (taC - 20) / 11);
  }

  return Number((taC + radOffset + windOffset + humOffset).toFixed(1));
}

/**
 * 4 mevsim için açık güneş altı vs. gölgeli avlu UTCI dış mekan termal konforu ve
 * ASHRAE 55-2023 Uyarlanabilir İç Mekan Konfor Bandını (T_comf = 0.31*T_out + 17.8 ± 3.5°C) hesaplar.
 */
export function computeSeasonalUtciAndAshrae55(city: CityClimateProfile): SeasonalOutdoorUtci[] {
  const order: SeasonKey[] = ['spring', 'summer', 'autumn', 'winter'];
  return order.map((sk) => {
    const st = city.seasons[sk];
    // Öğleden sonra gündüz aktivite sıcaklığı (avg + 0.65 * (max - avg))
    const daytimeTa = Number((st.avgTempC + 0.65 * Math.max(2, st.maxTempC - st.avgTempC)).toFixed(1));
    const daytimeRh = Math.max(15, Math.min(95, st.humidityPct - (sk === 'summer' ? 8 : 4)));

    // Açık güneş altında Tmrt (direkt + yaygın radyasyon + yer yansıması)
    const dirRad = Math.max(120, st.directRadiationWm2);
    const diffRad = Math.max(40, st.diffuseRadiationWm2);
    const sunDeltaMrt = Math.min(24, Math.max(5, dirRad * 0.024 + diffRad * 0.01));
    const sunTmrt = daytimeTa + sunDeltaMrt;

    // Gölgeli avlu / kütle gölgesi altında Tmrt (direkt güneş kesilmiş, avlu rüzgarı %30 sakinleşmiş)
    const shadedDeltaMrt = Math.min(4.5, diffRad * 0.009) - (st.humidityPct < 45 && sk === 'summer' ? 1.2 : 0);
    const shadedTmrt = daytimeTa + shadedDeltaMrt;
    const courtyardWind = Math.max(0.6, st.windSpeedMs * (sk === 'winter' ? 0.55 : 0.78));

    const sunExposedUtciC = estimateUtciC(daytimeTa, sunTmrt, st.windSpeedMs, daytimeRh);
    const shadedUtciC = estimateUtciC(daytimeTa, shadedTmrt, courtyardWind, daytimeRh);
    const shadeCoolingDeltaC = Number((sunExposedUtciC - shadedUtciC).toFixed(1));

    // ASHRAE 55 Adaptive Comfort (geçerli dış ortam aralığı 10°C – 33.5°C)
    const tOutClamped = Math.max(10, Math.min(33.5, st.avgTempC));
    const ashrae55OptC = Number((0.31 * tOutClamped + 17.8).toFixed(1));
    const ashrae55MinC = Number((ashrae55OptC - 3.5).toFixed(1));
    const ashrae55MaxC = Number((ashrae55OptC + 3.5).toFixed(1));

    return {
      season: sk,
      seasonLabel: SEASON_LABELS[sk],
      sunExposedUtciC,
      shadedUtciC,
      shadeCoolingDeltaC,
      sunStressLabel: classifyUtciStress(sunExposedUtciC),
      shadedStressLabel: classifyUtciStress(shadedUtciC),
      ashrae55OptC,
      ashrae55MinC,
      ashrae55MaxC,
    };
  });
}
