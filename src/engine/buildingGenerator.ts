import {
  BuildingFunctionKey,
  CityClimateProfile,
  MassBlock,
  RoofTypeKey,
  SpaceZoneRole,
} from '../types/architecture';
import { BUILDING_PROGRAMS } from '../data/programs';
import { computeHygroThermalAndOrientation } from './hygroThermalEngine';

export interface DesignPresetOption {
  id: string;
  label: string;
  promptText: string;
}

/**
 * Erken evre mimari stüdyo etüdü için tasarımı dikte etmeyen yalın kütlesel başlangıç şemaları.
 * Tüm fonksiyon gruplarında soyut kütle oryantasyonu, doluluk-boşluk ve rüzgar/güneş ilişkisi odaklıdır.
 */
export const CONCEPTUAL_MASSING_PRESETS: DesignPresetOption[] = [
  {
    id: 'auto_climate',
    label: 'İklim & Nem Verisine Göre İdeal Kütle',
    promptText: '',
  },
  {
    id: 'linear_ew',
    label: 'Tek Yalın Lineer Prizma (Maks. Güney)',
    promptText: 'Doğu-batı ekseninde uzanan tek yalın lineer kütle',
  },
  {
    id: 'porous_wind',
    label: 'Rüzgar Koridorlu Ayrık 3 Kütle (Nemli İklim)',
    promptText: 'Rüzgar koridorlu ayrık geçirgen 3 kütle',
  },
  {
    id: 'l_shield',
    label: 'L-Formu Rüzgar Kalkanı Kütle',
    promptText: 'L formunda rüzgar kalkanı oluşturan 2 kanatlı yalın kütle',
  },
  {
    id: 'u_solar',
    label: 'Güneye Açılan U-Kütle (Kademeli)',
    promptText: 'Güneye açılan U formunda güneye alçalan kademeli kütle',
  },
  {
    id: 'courtyard_4',
    label: 'Merkezi Avlulu 4 Kanatlı Kütle (Kurak İklim)',
    promptText: 'Merkezi avlulu 4 kanatlı kompakt kütle',
  },
  {
    id: 'parallel_stepped',
    label: 'Güneye Alçalan 2 Paralel Çubuk Kütle',
    promptText: 'Güneye doğru alçalan 2 paralel lineer kütle',
  },
  {
    id: 'podium_tower',
    label: 'Yatay Baza + Üst Kütle (Podyumlu)',
    promptText: '2 katlı yatay baza üzerinde yükselen kule kütle',
  },
];

export const FUNCTION_DESIGN_PRESETS: Partial<Record<BuildingFunctionKey, DesignPresetOption[]>> =
  {
    education: CONCEPTUAL_MASSING_PRESETS,
    residential: CONCEPTUAL_MASSING_PRESETS,
    villa: CONCEPTUAL_MASSING_PRESETS,
    office: CONCEPTUAL_MASSING_PRESETS,
    cultural: CONCEPTUAL_MASSING_PRESETS,
    library: CONCEPTUAL_MASSING_PRESETS,
    healthcare: CONCEPTUAL_MASSING_PRESETS,
    hotel: CONCEPTUAL_MASSING_PRESETS,
    dormitory: CONCEPTUAL_MASSING_PRESETS,
    religious: CONCEPTUAL_MASSING_PRESETS,
    sports: CONCEPTUAL_MASSING_PRESETS,
    commercial: CONCEPTUAL_MASSING_PRESETS,
    public_gov: CONCEPTUAL_MASSING_PRESETS,
    atelier: CONCEPTUAL_MASSING_PRESETS,
    industrial: CONCEPTUAL_MASSING_PRESETS,
    mixed: CONCEPTUAL_MASSING_PRESETS,
    kindergarten: CONCEPTUAL_MASSING_PRESETS,
    transport: CONCEPTUAL_MASSING_PRESETS,
    agro: CONCEPTUAL_MASSING_PRESETS,
    custom: CONCEPTUAL_MASSING_PRESETS,
  };

export interface GeneratedBuildingResult {
  blocks: MassBlock[];
  courtyardAreaM2: number;
  orientationDeg: number; // + değer Güneydoğuya (GD), - değer Güneybatıya (GB)
  appliedNotes: string[];
  summaryTitle: string;
}

type MassFormKind =
  | 'single_linear'
  | 'single_square'
  | 'parallel_bars'
  | 'porous_staggered'
  | 'l_shape'
  | 'u_shape'
  | 'h_shape'
  | 't_shape'
  | 'z_shape'
  | 'courtyard_ring'
  | 'podium_tower'
  | 'campus_cluster';

const TR_NUM_WORDS: Record<string, number> = {
  bir: 1,
  tek: 1,
  iki: 2,
  ikiz: 2,
  çift: 2,
  cift: 2,
  üç: 3,
  uc: 3,
  dört: 4,
  dort: 4,
  beş: 5,
  bes: 5,
  altı: 6,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
};

function normalizeTr(raw: string): string {
  return raw
    .toLocaleLowerCase('tr-TR')
    .replace(/[’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMassCount(text: string): number | null {
  const massNoun = '(?:kütle|kutle|blok|parça|parca|hacim|pavyon|kanat|çubuk|cubuk)';
  const adjGap =
    '(?:(?!(?:kat\\w*|derece\\w*|bodrum\\w*|metre\\w*|m2|m²|\\d))[a-zçğıöşü-]+\\s+){0,4}';
  const digitRe = new RegExp(
    `(?:^|[\\s,.;-])(\\d{1,2})\\s*(?:adet\\s+)?${adjGap}${massNoun}`,
    'i'
  );
  const dm = text.match(digitRe);
  if (dm) {
    const val = Number(dm[1]);
    if (Number.isFinite(val) && val >= 1 && val <= 12) return val;
  }
  for (const [word, num] of Object.entries(TR_NUM_WORDS)) {
    const wordRe = new RegExp(
      `(?:^|[\\s,.;-])${word}\\s+(?:adet\\s+)?${adjGap}${massNoun}`,
      'i'
    );
    if (wordRe.test(text)) return num;
  }
  return null;
}

function parseWordOrDigitBefore(text: string, nounPattern: string): number | null {
  const digitRe = new RegExp(`(\\d{1,2})\\s*(?:adet\\s*)?(?:${nounPattern})`, 'i');
  const dm = text.match(digitRe);
  if (dm) {
    const val = Number(dm[1]);
    if (Number.isFinite(val) && val >= 1) return val;
  }
  for (const [word, num] of Object.entries(TR_NUM_WORDS)) {
    const wordRe = new RegExp(`(?:^|[\\s,.;-])${word}\\s+(?:adet\\s+)?(?:${nounPattern})`, 'i');
    if (wordRe.test(text)) return num;
  }
  return null;
}

function makeAbstractBlk(cfg: {
  id: string;
  label: string;
  role: SpaceZoneRole;
  x: number;
  z: number;
  yOffsetM?: number;
  basementFloors?: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  rotationDeg?: number;
  roofType?: RoofTypeKey;
  roofPitchDeg?: number;
}): MassBlock {
  const w = Number(Math.max(4.5, Math.min(54, cfg.width)).toFixed(1));
  const d = Number(Math.max(4.5, Math.min(48, cfg.depth)).toFixed(1));
  return {
    id: cfg.id,
    label: cfg.label,
    role: cfg.role,
    x: Number(cfg.x.toFixed(1)),
    z: Number(cfg.z.toFixed(1)),
    yOffsetM: Number((cfg.yOffsetM ?? 0).toFixed(1)),
    basementFloors: Math.max(0, Math.round(cfg.basementFloors ?? 0)),
    width: w,
    depth: d,
    floors: Math.max(1, Math.min(18, Math.round(cfg.floors))),
    floorHeight: Number(cfg.floorHeight.toFixed(2)),
    rotationDeg: cfg.rotationDeg ?? 0,
    roofType: cfg.roofType ?? 'flat_abstract',
    roofPitchDeg: cfg.roofPitchDeg ?? 0,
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
}

/**
 * Kullanıcının Türkçe kütle/oryantasyon tarifini (prompt) veya iklim + nem verisini esas alarak
 * tasarımı dikte etmeyen, sıfır çakışmalı SOYUT MİMARİ KÜTLE ETÜDÜ üretir.
 */
export function buildRealisticArchitecturalMassing(
  funcKey: BuildingFunctionKey,
  city: CityClimateProfile,
  targetAreaM2: number,
  userPrompt: string
): GeneratedBuildingResult {
  const p = normalizeTr(userPrompt);
  const hasPrompt = p.length > 0;
  const appliedNotes: string[] = [];

  const prog = BUILDING_PROGRAMS[funcKey];
  const hygro = computeHygroThermalAndOrientation(city);
  const fh = prog.defaultFloorHeightM || 3.4;

  // =========================================================================
  // 1. KAT SAYISI, KADEMELENME, BODRUM VE PİLOTİS ÇÖZÜMLEME
  // =========================================================================
  let baseFloors: number | null = null;

  // "Z+3", "zemin + 4 kat", "z + 2" kalıbı (Türkiye mimarlık pratiği)
  const zPlusMatch = p.match(/(?:z|zemin)\s*\+\s*(\d{1,2})/i);
  if (zPlusMatch) {
    baseFloors = Math.min(16, 1 + Number(zPlusMatch[1]));
    appliedNotes.push(`Kat Kurgusu: Z+${zPlusMatch[1]} (${baseFloors} kat) uygulandı.`);
  } else {
    const parsedFl = parseWordOrDigitBefore(p, 'katl[ıi]|kat\\b');
    if (parsedFl !== null) {
      baseFloors = Math.min(16, Math.max(1, parsedFl));
      appliedNotes.push(`Kat Sayısı: ${baseFloors} kat uygulandı.`);
    } else if (p.includes('az kat') || p.includes('alçak') || p.includes('yatay')) {
      baseFloors = 2;
      appliedNotes.push('Yatay / az katlı (2 kat) kütle oranı seçildi.');
    } else if (p.includes('yüksek kat') || p.includes('çok kat') || p.includes('dikey')) {
      baseFloors = 7;
      appliedNotes.push('Dikey / çok katlı (7 kat) kütle oranı seçildi.');
    }
  }

  // Kuzey / Güney farklı kat kademelenmesi ("kuzeyde 5 güneyde 2 kat", "arkada 6 önde 3", "güneye alçalan")
  let northFloorOverride: number | null = null;
  let southFloorOverride: number | null = null;
  const northFlMatch = p.match(/(?:kuzey\w*|arka\w*)\s*(\d{1,2})\s*kat/);
  const southFlMatch = p.match(/(?:güney\w*|guney\w*|ön\w*|on\w*)\s*(\d{1,2})\s*kat/);
  if (northFlMatch) northFloorOverride = Math.min(16, Math.max(1, Number(northFlMatch[1])));
  if (southFlMatch) southFloorOverride = Math.min(16, Math.max(1, Number(southFlMatch[1])));

  const wantsStepped =
    p.includes('kademe') ||
    p.includes('terasl') ||
    p.includes('alçalan') ||
    p.includes('alcalan') ||
    p.includes('yükselen') ||
    p.includes('farklı kat') ||
    northFloorOverride !== null ||
    southFloorOverride !== null;

  if (wantsStepped && northFloorOverride === null && southFloorOverride === null) {
    appliedNotes.push('Güneye doğru alçalan (kış güneşi alan) kademeli kat kurgusu uygulandı.');
  }

  // Bodrum / Zemin Altı / Gömülü Kütle
  let basementFloors = 0;
  let globalYOffsetM = 0;
  const bsmCount = parseWordOrDigitBefore(p, 'bodrum');
  if (bsmCount !== null) {
    basementFloors = Math.min(4, bsmCount);
    appliedNotes.push(`Zemin Altı: ${basementFloors} bodrum kat eklendi.`);
  } else if (p.includes('bodrum') || p.includes('zemin altı') || p.includes('yeraltı')) {
    basementFloors = 1;
    appliedNotes.push('Zemin Altı: 1 bodrum kat eklendi.');
  }

  if (p.includes('tam gömülü') || p.includes('toprak altı')) {
    globalYOffsetM = -3.4;
    appliedNotes.push('Topografyaya gömülü (-3.4 m Y kotu) kütle kesiti uygulandı.');
  } else if (p.includes('yarı gömülü') || p.includes('yari gomulu')) {
    globalYOffsetM = -1.8;
    appliedNotes.push('Topografyaya yarı gömülü (-1.8 m Y kotu) kütle kesiti uygulandı.');
  } else if (
    p.includes('pilotis') ||
    p.includes('yerden yüksek') ||
    p.includes('yerden kopuk') ||
    p.includes('kolon üzeri') ||
    p.includes('zemin boş')
  ) {
    globalYOffsetM = 3.5;
    appliedNotes.push('Zemin nemi ve rüzgar akışı için kütle pilotis kolonlarla (+3.5 m) yükseltildi.');
  }

  // =========================================================================
  // 2. KÜTLE BOYUTU (EN × BOY) VE ÇATI İSTEĞİ (YALNIZCA KULLANICI YAZARSA!)
  // =========================================================================
  let explicitWidthM: number | null = null;
  let explicitDepthM: number | null = null;
  const dimPair = p.match(/(\d{1,2}(?:[.,]\d)?)\s*[x×*]\s*(\d{1,2}(?:[.,]\d)?)/);
  if (dimPair) {
    explicitWidthM = Number(dimPair[1].replace(',', '.'));
    explicitDepthM = Number(dimPair[2].replace(',', '.'));
    appliedNotes.push(`Taban Ölçüsü: ${explicitWidthM}×${explicitDepthM} m uygulandı.`);
  } else {
    const wMatch = p.match(/(?:genişlik|genislik|uzunluk|boy)\s*:?\s*(\d{1,2})\s*m?/);
    const dMatch = p.match(/(?:derinlik|en)\s*:?\s*(\d{1,2})\s*m?/);
    if (wMatch) explicitWidthM = Number(wMatch[1]);
    if (dMatch) explicitDepthM = Number(dMatch[1]);
  }

  // Varsayılan üst yüzey: 100% soyut düz kütle ('flat_abstract'). Yalnızca açıkça yazılırsa çatı eklenir.
  let explicitRoof: RoofTypeKey = 'flat_abstract';
  let explicitPitch = 0;
  if (p.includes('testere') || p.includes('sawtooth')) {
    explicitRoof = 'sawtooth';
    explicitPitch = 28;
    appliedNotes.push('Üst Örtü: Kuzey ışıklıklı testere (sawtooth) kesit eklendi.');
  } else if (p.includes('beşik çatı') || p.includes('besik cati') || p.includes('eğimli çatı')) {
    explicitRoof = 'gable';
    explicitPitch = 24;
    appliedNotes.push('Üst Örtü: Çift yöne eğimli beşik kesit eklendi.');
  } else if (p.includes('tek eğim') || p.includes('mono')) {
    explicitRoof = 'mono_pitch';
    explicitPitch = 18;
    appliedNotes.push('Üst Örtü: Tek eğimli üst kesit eklendi.');
  } else if (p.includes('kelebek')) {
    explicitRoof = 'butterfly';
    explicitPitch = 15;
    appliedNotes.push('Üst Örtü: V-kesit kelebek üst form eklendi.');
  } else if (p.includes('kubbe')) {
    explicitRoof = 'dome';
    explicitPitch = 35;
    appliedNotes.push('Üst Örtü: Merkezi kubbe üst hacmi eklendi.');
  } else if (p.includes('tonoz') || p.includes('kemer çatı')) {
    explicitRoof = 'barrel_vault';
    explicitPitch = 22;
    appliedNotes.push('Üst Örtü: Tonoz üst kesit eklendi.');
  }

  // =========================================================================
  // 3. KÜTLE ORYANTASYON AÇISI ÇÖZÜMLEME (+ değer = Güneydoğuya dönüş)
  // =========================================================================
  let orientationDeg = hygro.orientation.recommendedRotationDeg;

  const degMatch = p.match(/([+-]?\d{1,3})\s*(?:°|derece)/);
  if (p.includes('kuzey-güney') || p.includes('kuzey güney') || p.includes('k-g eksen')) {
    orientationDeg = 90;
    appliedNotes.push('Oryantasyon: Uzun eksen Kuzey–Güney doğrultusuna (90°) hizalandı.');
  } else if (
    p.includes('doğu-batı') ||
    p.includes('doğu batı') ||
    p.includes('dogu-bati') ||
    p.includes('tam güney')
  ) {
    orientationDeg = degMatch ? Number(degMatch[1]) : 0;
    appliedNotes.push(
      `Oryantasyon: Uzun eksen Doğu–Batı doğrultusuna (${orientationDeg}°, Ana cephe 180° Güney) hizalandı.`
    );
  } else if (degMatch) {
    const rawVal = Number(degMatch[1]);
    if (p.includes('azimut') || rawVal > 90) {
      // Pusula azimutu verildiyse (örn. "165 derece azimut") -> rotation = 180 - azimut
      orientationDeg = Math.max(-90, Math.min(90, 180 - rawVal));
      appliedNotes.push(`Oryantasyon: Ana cephe ${rawVal}° pusula azimutuna hizalandı.`);
    } else if (p.includes('güneybatı') || p.includes('guneybati') || p.includes('gb') || p.includes('batı')) {
      orientationDeg = -Math.min(90, Math.abs(rawVal));
      appliedNotes.push(
        `Oryantasyon: Güneye göre ${Math.abs(rawVal)}° Güneybatıya (${180 - orientationDeg}°) döndürüldü.`
      );
    } else {
      orientationDeg = Math.max(-90, Math.min(90, rawVal));
      appliedNotes.push(
        `Oryantasyon: Güneye göre ${orientationDeg > 0 ? `+${orientationDeg}° Güneydoğuya` : `${orientationDeg}°`} (${180 - orientationDeg}°) döndürüldü.`
      );
    }
  } else if (p.includes('güneydoğu') || p.includes('guneydogu')) {
    orientationDeg = 35;
    appliedNotes.push('Oryantasyon: Ana cephe Güneydoğu (145°) yönüne döndürüldü.');
  } else if (p.includes('güneybatı') || p.includes('guneybati')) {
    orientationDeg = -35;
    appliedNotes.push('Oryantasyon: Ana cephe Güneybatı (215°) yönüne döndürüldü.');
  } else if (p.includes('kuzeydoğu') || p.includes('kuzeydogu')) {
    orientationDeg = 65;
    appliedNotes.push('Oryantasyon: Kütle Kuzeydoğu–Güneybatı aksına döndürüldü.');
  } else if (p.includes('kuzeybatı') || p.includes('kuzeybati')) {
    orientationDeg = -65;
    appliedNotes.push('Oryantasyon: Kütle Kuzeybatı–Güneydoğu aksına döndürüldü.');
  } else if (p.includes('rüzgara paralel') || p.includes('ruzgara paralel')) {
    const wAz = city.seasons.summer.windDirectionDeg;
    const mapped = (((90 - wAz) % 180) + 180) % 180;
    orientationDeg = mapped > 90 ? mapped - 180 : mapped;
    appliedNotes.push(
      `Oryantasyon: Uzun eksen hakim yaz rüzgarına (${city.seasons.summer.windLabel}) paralel hizalandı.`
    );
  } else if (p.includes('rüzgara dik') || p.includes('ruzgara dik')) {
    const wAz = city.seasons.winter.windDirectionDeg;
    const mapped = (((180 - wAz) % 180) + 180) % 180;
    orientationDeg = mapped > 90 ? mapped - 180 : mapped;
    appliedNotes.push(
      `Oryantasyon: Ana kütle kış rüzgarına (${city.seasons.winter.windLabel}) dik kalkan olarak hizalandı.`
    );
  }

  // =========================================================================
  // 4. KÜTLE ŞEMASI / FORMU VE BLOK SAYISI ÇÖZÜMLEME (HER İFADEYİ YAKALAR)
  // =========================================================================
  const requestedCount = parseMassCount(p);

  let form: MassFormKind;
  if (hasPrompt) {
    if (p.includes('baza') || p.includes('podyum') || p.includes('kule')) {
      form = 'podium_tower';
    } else if (/(?:^|[\s,-])h(?:\s*plan|\s*şek|\s*sek|\s*tip|\s*form|\s*kütle|\s*kutle|[\s,-]|$)/i.test(p)) {
      form = 'h_shape';
    } else if (/(?:^|[\s,-])t(?:\s*plan|\s*şek|\s*sek|\s*tip|\s*form|\s*kütle|\s*kutle|[\s,-]|$)/i.test(p)) {
      form = 't_shape';
    } else if (
      /(?:^|[\s,-])[zs](?:\s*plan|\s*şek|\s*sek|\s*tip|\s*form|\s*kütle|\s*kutle|[\s,-]|$)/i.test(p) ||
      p.includes('zikzak') ||
      p.includes('çift avlu')
    ) {
      form = 'z_shape';
    } else if (
      p.includes('merkezi avlu') ||
      p.includes('kapalı avlu') ||
      p.includes('iç avlu') ||
      p.includes('ic avlu') ||
      p.includes('kare avlu') ||
      p.includes('4 kanat') ||
      p.includes('dört kanat') ||
      /(?:^|[\s,-])o(?:\s*plan|\s*form|\s*kütle)/i.test(p)
    ) {
      form = 'courtyard_ring';
    } else if (
      /(?:^|[\s,-])u(?:\s*plan|\s*şek|\s*sek|\s*tip|\s*form|\s*kütle|\s*kutle|[\s,-]|$)/i.test(p) ||
      p.includes('at nalı') ||
      p.includes('yarı açık avlu')
    ) {
      form = 'u_shape';
    } else if (
      /(?:^|[\s,-])l(?:\s*plan|\s*şek|\s*sek|\s*tip|\s*form|\s*kütle|\s*kutle|[\s,-]|$)/i.test(p) ||
      p.includes('köşe kütle') ||
      p.includes('rüzgar kalkan')
    ) {
      form = 'l_shape';
    } else if (
      p.includes('paralel') ||
      p.includes('sıra') ||
      p.includes('sira') ||
      p.includes('ikiz') ||
      p.includes('bant')
    ) {
      form = 'parallel_bars';
    } else if (
      p.includes('ayrık') ||
      p.includes('ayrik') ||
      p.includes('geçirgen') ||
      p.includes('gecirgen') ||
      p.includes('rüzgar koridor') ||
      p.includes('ruzgar koridor') ||
      p.includes('parçalı') ||
      p.includes('parcali') ||
      p.includes('dağınık') ||
      p.includes('daginik') ||
      p.includes('şaşırtma') ||
      p.includes('sasirtma') ||
      p.includes('pavyon') ||
      p.includes('kampüs') ||
      p.includes('kampus')
    ) {
      form = 'porous_staggered';
    } else if (p.includes('kare') || p.includes('küp') || p.includes('kup') || p.includes('noktasal')) {
      form = 'single_square';
    } else if (
      requestedCount === 1 ||
      p.includes('tek kütle') ||
      p.includes('tek blok') ||
      p.includes('monoblok') ||
      p.includes('kompakt') ||
      p.includes('lineer') ||
      p.includes('ince uzun') ||
      p.includes('prizma')
    ) {
      form = 'single_linear';
    } else if (requestedCount !== null && requestedCount >= 2) {
      form = requestedCount <= 3 ? 'parallel_bars' : 'campus_cluster';
    } else if (p.includes('avlu')) {
      form = 'courtyard_ring';
    } else {
      form = 'single_linear';
    }
  } else {
    // OTOMATİK İKLİM + NEM + ÖLÇEK BAŞLANGIÇ KÜTLESİ (Tasarımı Dikte Etmeyen Soyut Öneri)
    if (hygro.summerRhPct >= 64 && city.seasons.summer.avgTempC >= 21) {
      // Yüksek nemli iklim: Hava akışına izin veren ayrık / geçirgen kütleler
      form = targetAreaM2 <= 900 ? 'single_linear' : 'porous_staggered';
    } else if (city.climateType === 'hot_arid') {
      // Sıcak-kurak düşük nemli iklim: Kendi kendini gölgeleyen avlu veya L kütlesi
      form = targetAreaM2 <= 850 ? 'l_shape' : 'courtyard_ring';
    } else if (city.climateType === 'cold_mountain') {
      // Soğuk iklim: Düşük S/V yüzey-hacim oranlı kompakt veya rüzgar kalkanlı L kütle
      form = targetAreaM2 <= 1800 ? 'single_linear' : 'l_shape';
    } else {
      // Ilıman iklim: Güneye açılan U veya L kütle
      form = targetAreaM2 <= 750 ? 'single_linear' : targetAreaM2 <= 2200 ? 'l_shape' : 'u_shape';
    }
  }

  // Varsayılan kat sayısı ölçek hesabı
  const defaultFloors =
    baseFloors ??
    (targetAreaM2 <= 450
      ? 2
      : targetAreaM2 <= 1600
        ? 3
        : targetAreaM2 <= 4200
          ? 4
          : targetAreaM2 <= 8000
            ? 5
            : 6);

  const slimDepth =
    p.includes('ince') || p.includes('dar')
      ? 9.0
      : p.includes('derin') || p.includes('kalın')
        ? 15.5
        : hygro.summerRhPct >= 64
          ? 10.5
          : Math.min(13.5, prog.idealMaxDepthM || 12.5);

  const blocks: MassBlock[] = [];
  let courtyardAreaM2 = 0;
  let summaryTitle = 'Yalın Soyut Kütle Etüdü';

  // =========================================================================
  // 5. SEÇİLEN KÜTLE ŞEMASINI SIFIR ÇAKIŞMAYLA OLUŞTUR
  // =========================================================================
  if (form === 'single_square') {
    const fl = defaultFloors;
    const fp = targetAreaM2 / fl;
    const side = explicitWidthM ?? Math.max(10, Math.min(38, Math.sqrt(fp)));
    blocks.push(
      makeAbstractBlk({
        id: 'mass_sq_1',
        label: 'Kompakt Kare Kütle',
        role: 'primary_living',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: side,
        depth: explicitDepthM ?? side,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    summaryTitle = 'Kompakt Noktasal / Kare Soyut Kütle (Minimum S/V)';
    if (hasPrompt) appliedNotes.push('Şema: 1:1 kompakt kare soyut prizma oluşturuldu.');
  } else if (form === 'single_linear') {
    const fl = defaultFloors;
    const fp = targetAreaM2 / fl;
    const targetRatio =
      p.includes('ince') || p.includes('uzun')
        ? 2.6
        : (hygro.orientation.recommendedAspectRatioMin +
            hygro.orientation.recommendedAspectRatioMax) /
          2;
    const d = explicitDepthM ?? Math.max(8, Math.min(18, Math.sqrt(fp / targetRatio)));
    const w = explicitWidthM ?? Math.max(14, Math.min(48, fp / d));
    blocks.push(
      makeAbstractBlk({
        id: 'mass_lin_1',
        label: 'Ana Lineer Soyut Kütle',
        role: 'primary_living',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: w,
        depth: d,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    summaryTitle = `Yalın Lineer Prizma (En/Boy 1:${(w / d).toFixed(1)})`;
    if (hasPrompt) appliedNotes.push('Şema: Tekil lineer soyut prizma oluşturuldu.');
  } else if (form === 'parallel_bars') {
    const barCount = Math.max(2, Math.min(6, requestedCount ?? 2));
    const flBase = defaultFloors;
    const d = explicitDepthM ?? Math.max(8.5, Math.min(12.5, slimDepth));
    const perBarFp = targetAreaM2 / (barCount * flBase);
    const w = explicitWidthM ?? Math.max(16, Math.min(42, perBarFp / d));

    // Kış güneşi gölge mesafesine göre kütleler arası boşluk
    const southRefFloors =
      southFloorOverride ?? (wantsStepped ? Math.max(1, flBase - 1) : flBase);
    const clearGap = Math.max(
      9,
      Math.min(16, southRefFloors * fh * Math.min(1.45, hygro.orientation.minSolarSpacingMultiplierDH))
    );
    const pitchZ = d + clearGap;
    const totalSpanZ = (barCount - 1) * pitchZ;

    for (let i = 0; i < barCount; i++) {
      // i=0 en Kuzey (-Z), i=barCount-1 en Güney (+Z)
      const zPos = -totalSpanZ / 2 + i * pitchZ;
      let barFloors = flBase;
      if (northFloorOverride !== null && i === 0) barFloors = northFloorOverride;
      else if (southFloorOverride !== null && i === barCount - 1) barFloors = southFloorOverride;
      else if (wantsStepped) {
        barFloors = Math.max(1, flBase + Math.round((barCount - 1 - i) - (barCount - 1) / 2));
      }

      blocks.push(
        makeAbstractBlk({
          id: `mass_par_${i + 1}`,
          label:
            i === 0
              ? `Kuzey Kütle #1`
              : i === barCount - 1
                ? `Güney Kütle #${i + 1}`
                : `Orta Kütle #${i + 1}`,
          role: i === 0 ? 'north_daylight' : i === barCount - 1 ? 'primary_living' : 'social_atrium',
          x: 0,
          z: zPos,
          yOffsetM: globalYOffsetM,
          basementFloors: i === 0 ? basementFloors : 0,
          width: w,
          depth: d,
          floors: barFloors,
          floorHeight: fh,
          roofType: explicitRoof,
          roofPitchDeg: explicitPitch,
        })
      );
    }
    courtyardAreaM2 = Math.round(w * clearGap * (barCount - 1));
    summaryTitle = `${barCount} Paralel Lineer Kütle (Güneş Açıklığı ${clearGap.toFixed(1)} m)`;
    if (hasPrompt) {
      appliedNotes.push(
        `Şema: Aralarında ${clearGap.toFixed(1)} m güneş/havalandırma koridoru bulunan ${barCount} paralel kütle kuruldu.`
      );
    }
  } else if (form === 'porous_staggered') {
    const count = Math.max(2, Math.min(7, requestedCount ?? 3));
    const flBase = defaultFloors;
    const d = explicitDepthM ?? Math.max(8.5, Math.min(11.5, slimDepth));
    const perFp = targetAreaM2 / (count * flBase);
    const w = explicitWidthM ?? Math.max(13, Math.min(28, perFp / d));

    const rowGapZ = d + Math.max(7.5, flBase * fh * 0.85);
    for (let i = 0; i < count; i++) {
      const row = i % 2;
      const col = Math.floor(i / 2);
      const totalCols = Math.ceil(count / 2);
      const xShift =
        totalCols === 1
          ? (i - (count - 1) / 2) * (w * 0.65)
          : (col - (totalCols - 1) / 2) * (w + 6.5) + (row === 1 ? w * 0.28 : -w * 0.28);
      const zShift =
        count <= 3
          ? (i - (count - 1) / 2) * (d + 6.5)
          : (row - 0.5) * rowGapZ;

      const fl = wantsStepped ? Math.max(1, flBase + (1 - row)) : flBase;

      blocks.push(
        makeAbstractBlk({
          id: `mass_por_${i + 1}`,
          label: `Geçirgen Kütle #${i + 1}`,
          role: i === 0 ? 'north_daylight' : i % 2 === 1 ? 'primary_living' : 'social_atrium',
          x: Math.max(-24, Math.min(24, xShift)),
          z: Math.max(-20, Math.min(20, zShift)),
          yOffsetM: globalYOffsetM,
          basementFloors: i === 0 ? basementFloors : 0,
          width: w,
          depth: d,
          floors: fl,
          floorHeight: fh,
          roofType: explicitRoof,
          roofPitchDeg: explicitPitch,
        })
      );
    }
    courtyardAreaM2 = Math.round(w * count * 5.5);
    summaryTitle = `Rüzgar Koridorlu Ayrık / Geçirgen ${count} Kütle`;
    if (hasPrompt) {
      appliedNotes.push(
        `Şema: Nem ve doğal havalandırma koridorları oluşturan şaşırtmalı ${count} ayrık kütle kuruldu.`
      );
    }
  } else if (form === 'l_shape') {
    const nFl = northFloorOverride ?? defaultFloors;
    const wFl = southFloorOverride ?? (wantsStepped ? Math.max(1, nFl - 1) : nFl);
    const totalFp = targetAreaM2 / ((nFl + wFl) / 2);
    const d = explicitDepthM ?? Math.max(8.0, Math.min(13.0, slimDepth));
    const armW = explicitWidthM ?? Math.max(18, Math.min(38, totalFp / (d * 1.62)));
    const legD = Math.max(11, Math.min(26, armW * 0.68));

    const placeEastLeg = p.includes('doğu kol') || p.includes('kuzeydoğu l');
    const placeSouthBar = p.includes('güney bar') || p.includes('kuzeye açık');

    const totalD = d + legD;
    const barZ = placeSouthBar ? totalD / 2 - d / 2 : -totalD / 2 + d / 2;
    const legZ = placeSouthBar ? barZ - d / 2 - legD / 2 : barZ + d / 2 + legD / 2;
    const legX = placeEastLeg ? armW / 2 - d / 2 : -armW / 2 + d / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_l_bar',
        label: placeSouthBar ? 'Güney Ana Kütle Kolu' : 'Kuzey Ana Kütle Kolu',
        role: placeSouthBar ? 'primary_living' : 'north_daylight',
        x: 0,
        z: barZ,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: armW,
        depth: d,
        floors: nFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_l_leg',
        label: placeEastLeg ? 'Doğu Yan Kütle Kolu' : 'Batı Rüzgar Kalkanı Kolu',
        role: 'service_buffer',
        x: legX,
        z: legZ,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: legD,
        floors: wFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(Math.max(6, armW - d) * legD);
    summaryTitle = 'L-Formu Rüzgar Kalkanı & Güney Avlu Kütlesi';
    if (hasPrompt) appliedNotes.push('Şema: 90° sıfır çakışmalı L-kütle kompozisyonu kuruldu.');
  } else if (form === 'u_shape') {
    const fl = northFloorOverride ?? defaultFloors;
    const sideFl = southFloorOverride ?? (wantsStepped ? Math.max(1, fl - 1) : fl);
    const d = explicitDepthM ?? Math.max(8.0, Math.min(12.5, slimDepth));
    const totalFp = targetAreaM2 / ((fl + sideFl * 2) / 3);
    const uWidth = explicitWidthM ?? Math.max(24, Math.min(44, totalFp / (d * 2.1)));
    const wingLen = Math.max(11, Math.min(24, (totalFp - uWidth * d) / Math.max(8, 2 * d)));

    const openNorth = p.includes('kuzeye açık') || p.includes('kuzeye bakan u');
    const totalD = d + wingLen;
    const backZ = openNorth ? totalD / 2 - d / 2 : -totalD / 2 + d / 2;
    const wingZ = openNorth ? backZ - d / 2 - wingLen / 2 : backZ + d / 2 + wingLen / 2;
    const wingX = uWidth / 2 - d / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_u_back',
        label: openNorth ? 'Güney Sırt Kütlesi' : 'Kuzey Sırt Kütlesi',
        role: 'north_daylight',
        x: 0,
        z: backZ,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: uWidth,
        depth: d,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_u_west',
        label: 'Batı Yan Kolu (Tampon Kütle)',
        role: 'service_buffer',
        x: -wingX,
        z: wingZ,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: wingLen,
        floors: sideFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_u_east',
        label: 'Doğu Yan Kolu (Sabah Işığı Kütlesi)',
        role: 'primary_living',
        x: wingX,
        z: wingZ,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: wingLen,
        floors: sideFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(Math.max(8, uWidth - d * 2) * wingLen);
    summaryTitle = openNorth
      ? 'Kuzeye Açılan U-Kütle Düzeni'
      : 'Güneye Açılan U-Kütle & Avlu Düzeni';
    if (hasPrompt) appliedNotes.push('Şema: Sıfır çakışmalı 3 kanatlı U-kütle kuruldu.');
  } else if (form === 'h_shape') {
    const fl = defaultFloors;
    const bridgeFl = wantsStepped ? Math.max(1, fl - 1) : fl;
    const d = explicitDepthM ?? Math.max(8.0, Math.min(11.5, slimDepth));
    const wingLen = Math.max(20, Math.min(36, Math.sqrt((targetAreaM2 / fl) * 0.95)));
    const bridgeSpan = Math.max(10, Math.min(20, wingLen * 0.52));
    const wingX = bridgeSpan / 2 + d / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_h_west',
        label: 'Batı Dikey Kanat Kütlesi',
        role: 'service_buffer',
        x: -wingX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: d,
        depth: wingLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_h_east',
        label: 'Doğu Dikey Kanat Kütlesi',
        role: 'primary_living',
        x: wingX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: wingLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_h_bridge',
        label: 'Merkez Bağlantı Kütlesi',
        role: 'social_atrium',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: bridgeSpan,
        depth: d * 0.92,
        floors: bridgeFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(bridgeSpan * (wingLen - d));
    summaryTitle = 'H-Formu Çift Avlulu Kütle Düzeni';
    appliedNotes.push('Şema: Kuzey ve güney cephede iki yarı-açık avlu üreten H-kütle kuruldu.');
  } else if (form === 't_shape') {
    const fl = northFloorOverride ?? defaultFloors;
    const stemFl = southFloorOverride ?? (wantsStepped ? Math.max(1, fl - 1) : fl);
    const d = explicitDepthM ?? Math.max(8.5, Math.min(12.5, slimDepth));
    const topW = explicitWidthM ?? Math.max(22, Math.min(42, (targetAreaM2 / fl) / (d * 1.6)));
    const stemLen = Math.max(12, Math.min(24, topW * 0.58));
    const totalD = d + stemLen;
    const barZ = -totalD / 2 + d / 2;
    const stemZ = barZ + d / 2 + stemLen / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_t_bar',
        label: 'Kuzey Ana Bar Kütlesi',
        role: 'north_daylight',
        x: 0,
        z: barZ,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: topW,
        depth: d,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_t_stem',
        label: 'Güney Orta Kol Kütlesi',
        role: 'primary_living',
        x: 0,
        z: stemZ,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: stemLen,
        floors: stemFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round((topW - d) * stemLen * 0.6);
    summaryTitle = 'T-Formu Kütle Düzeni';
    appliedNotes.push('Şema: Doğu ve batıda iki açık cephe cebi tanımlayan T-kütle kuruldu.');
  } else if (form === 'z_shape') {
    const fl = defaultFloors;
    const d = explicitDepthM ?? Math.max(8.0, Math.min(11.0, slimDepth));
    const barW = explicitWidthM ?? Math.max(16, Math.min(28, (targetAreaM2 / fl) / (d * 2.4)));
    const linkLen = Math.max(10, Math.min(16, barW * 0.58));

    blocks.push(
      makeAbstractBlk({
        id: 'mass_z_north',
        label: 'Kuzeybatı Kol Kütlesi',
        role: 'north_daylight',
        x: -(barW / 2 - d / 2),
        z: -(linkLen / 2 + d / 2),
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: barW,
        depth: d,
        floors: northFloorOverride ?? fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_z_mid',
        label: 'Merkez Omurga Kütlesi',
        role: 'social_atrium',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: linkLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_z_south',
        label: 'Güneydoğu Kol Kütlesi',
        role: 'primary_living',
        x: barW / 2 - d / 2,
        z: linkLen / 2 + d / 2,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: barW,
        depth: d,
        floors: southFloorOverride ?? (wantsStepped ? Math.max(1, fl - 1) : fl),
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round((barW - d) * linkLen);
    summaryTitle = 'Z-Formu Kademeli Çift Avlu Kütlesi';
    appliedNotes.push('Şema: İki zıt yönde avlu tanımlayan kademeli Z-kütle oluşturuldu.');
  } else if (form === 'courtyard_ring') {
    const fl = northFloorOverride ?? defaultFloors;
    const southFl =
      southFloorOverride ??
      (city.climateType === 'hot_arid' && !wantsStepped ? fl : Math.max(1, fl - 1));
    const d = explicitDepthM ?? Math.max(7.5, Math.min(11.0, slimDepth));
    const ringFp = targetAreaM2 / ((fl * 3 + southFl) / 4);
    const outerW = explicitWidthM ?? Math.max(26, Math.min(44, (ringFp / d + 4 * d) * 0.54));
    const outerD = Math.max(24, Math.min(38, outerW * 0.86));
    const innerW = Math.max(8, outerW - d * 2);
    const innerD = Math.max(8, outerD - d * 2);

    blocks.push(
      makeAbstractBlk({
        id: 'mass_cy_n',
        label: 'Kuzey Kanadı',
        role: 'north_daylight',
        x: 0,
        z: -(innerD / 2 + d / 2),
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: outerW,
        depth: d,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_cy_s',
        label: 'Güney Kanadı',
        role: 'primary_living',
        x: 0,
        z: innerD / 2 + d / 2,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: outerW,
        depth: d,
        floors: southFl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_cy_w',
        label: 'Batı Tampon Kanadı',
        role: 'service_buffer',
        x: -(innerW / 2 + d / 2),
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: innerD,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_cy_e',
        label: 'Doğu Kanadı',
        role: 'social_atrium',
        x: innerW / 2 + d / 2,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors: 0,
        width: d,
        depth: innerD,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(innerW * innerD);
    summaryTitle = `Merkezi Avlulu 4 Kanatlı Kütle (${courtyardAreaM2} m² Avlu)`;
    if (hasPrompt) {
      appliedNotes.push(
        `Şema: Ortasında ${courtyardAreaM2} m² gölgeli mikroiklim boşluğu bırakan 4 kanatlı avlu kütlesi kuruldu.`
      );
    }
  } else if (form === 'podium_tower') {
    const podiumFloors = southFloorOverride ?? 2;
    const towerFloors = northFloorOverride ?? Math.max(4, defaultFloors + 2);
    const podiumW = explicitWidthM ?? Math.max(24, Math.min(42, Math.sqrt(targetAreaM2 * 0.34)));
    const podiumD = explicitDepthM ?? Math.max(18, Math.min(32, podiumW * 0.76));
    const towerW = Math.max(12, Math.min(24, podiumW * 0.56));
    const towerD = Math.max(10, Math.min(16, podiumD * 0.48));

    blocks.push(
      makeAbstractBlk({
        id: 'mass_podium',
        label: 'Alt Yatay Baza (Podyum) Kütlesi',
        role: 'social_atrium',
        x: 0,
        z: 2,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: podiumW,
        depth: podiumD,
        floors: podiumFloors,
        floorHeight: fh,
        roofType: 'flat_abstract',
      }),
      makeAbstractBlk({
        id: 'mass_tower',
        label: 'Üst Dikey Kule Kütlesi',
        role: 'primary_living',
        x: -podiumW * 0.12,
        z: 2 - podiumD * 0.16,
        yOffsetM: globalYOffsetM + podiumFloors * fh,
        basementFloors: 0,
        width: towerW,
        depth: towerD,
        floors: towerFloors,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(podiumW * podiumD - towerW * towerD);
    summaryTitle = `Baza (${podiumFloors}K) + Üst Kule (${towerFloors}K) Kütle Kurgusu`;
    appliedNotes.push(
      `Şema: ${podiumFloors} katlı yatay baza üzerinde çakışmasız yükselen ${towerFloors} katlı üst kütle kuruldu.`
    );
  } else {
    // campus_cluster: N adet çakışmasız kütle (örn. "4 kütle", "5 blok", "6 parça")
    const count = Math.max(2, Math.min(9, requestedCount ?? 4));
    const cols = count <= 4 ? 2 : 3;
    const rows = Math.ceil(count / cols);
    const fl = defaultFloors;
    const perFp = targetAreaM2 / (count * fl);
    const d = explicitDepthM ?? Math.max(8.5, Math.min(12.5, Math.sqrt(perFp * 0.65)));
    const w = explicitWidthM ?? Math.max(11, Math.min(20, perFp / d));
    const gapX = 6.5;
    const gapZ = 7.5;

    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = (c - (cols - 1) / 2) * (w + gapX);
      const z = (r - (rows - 1) / 2) * (d + gapZ);
      const itemFl = wantsStepped ? Math.max(1, fl + (rows - 1 - r)) : fl;

      blocks.push(
        makeAbstractBlk({
          id: `mass_cl_${i + 1}`,
          label: `Kütle #${i + 1}`,
          role: r === 0 ? 'north_daylight' : r === rows - 1 ? 'primary_living' : 'social_atrium',
          x,
          z,
          yOffsetM: globalYOffsetM,
          basementFloors: i === 0 ? basementFloors : 0,
          width: w,
          depth: d,
          floors: itemFl,
          floorHeight: fh,
          roofType: explicitRoof,
          roofPitchDeg: explicitPitch,
        })
      );
    }
    courtyardAreaM2 = Math.round(count * gapX * gapZ * 2.2);
    summaryTitle = `${count} Parçalı Çoklu Kütle Dizilimi`;
    appliedNotes.push(`Şema: Aralarında rüzgar ve günışığı koridorları bulunan ${count} ayrı kütle oluşturuldu.`);
  }

  return {
    blocks,
    courtyardAreaM2,
    orientationDeg,
    appliedNotes,
    summaryTitle,
  };
}
