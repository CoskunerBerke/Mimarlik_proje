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
  | 'c_shape'
  | 'h_shape'
  | 't_shape'
  | 'z_shape'
  | 'm_shape'
  | 'w_shape'
  | 'e_shape'
  | 'f_shape'
  | 'v_shape'
  | 'y_shape'
  | 'x_shape'
  | 'n_shape'
  | 'a_shape'
  | 'k_shape'
  | 'triangle_shape'
  | 'arc_crescent'
  | 'circular_ring'
  | 'bridge_portal'
  | 'ziggurat_stepped'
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

/**
 * Türkçe harf planı yakalayıcı:
 * "M tipi bina", "m planlı", "M şeklinde", "E tipi", "Y plan", "V formunda", "W kütle" vb.
 * "15 m" gibi metre ifadelerini M-planı ile karıştırmaz!
 */
function hasLetterPlan(text: string, letter: string, requireSuffix = false): boolean {
  const suffix =
    '(?:\\s*-?\\s*(?:tip\\w*|plan\\w*|şek\\w*|sek\\w*|form\\w*|kütle\\w*|kutle\\w*|bina\\w*|yapı\\w*|yapi\\w*|harf\\w*|biçim\\w*|bicim\\w*|şema\\w*|sema\\w*|model\\w*))';
  const suffixRe = new RegExp(`(?:^|[\\s,.;/-])${letter}${suffix}`, 'i');
  if (suffixRe.test(text)) {
    // "15 m bina" gibi metre sonrası istisnayı engelle
    if (letter === 'm') {
      const meterTrap = new RegExp(`\\d\\s*m\\b`, 'i');
      const cleaned = text.replace(meterTrap, '');
      return suffixRe.test(cleaned);
    }
    return true;
  }
  if (requireSuffix) return false;

  // Tek başına harf kullanımı ("M", "H 3 katlı") — rakam hemen öncesinde yoksa ("12 m" hariç)
  const standaloneRe = new RegExp(`(?:^|[\\s,.;/-])${letter}(?=[\\s,.;/-]|$)`, 'i');
  if (!standaloneRe.test(text)) return false;
  if (letter === 'm') {
    const cleaned = text.replace(/\d+(?:[.,]\d+)?\s*m\b/gi, '');
    return standaloneRe.test(cleaned);
  }
  return true;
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
  const w = Number(Math.max(4.0, Math.min(54, cfg.width)).toFixed(1));
  const d = Number(Math.max(4.0, Math.min(48, cfg.depth)).toFixed(1));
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
    rotationDeg: Number((cfg.rotationDeg ?? 0).toFixed(1)),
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
 * İki 2D plan koordinatı (x1,z1) -> (x2,z2) arasında tam oturan açılı soyut kütle kolu üretir.
 * Viewport3D (rotation.y = -rotationDeg) ve 2D SVG (rotate(+rotationDeg)) ile %100 özdeştir.
 */
function makeSegmentBar(cfg: {
  id: string;
  label: string;
  role: SpaceZoneRole;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  floors: number;
  floorHeight: number;
  yOffsetM?: number;
  basementFloors?: number;
  roofType?: RoofTypeKey;
  roofPitchDeg?: number;
  extendBothEndsM?: number;
}): MassBlock {
  const dx = cfg.x2 - cfg.x1;
  const dz = cfg.z2 - cfg.z1;
  const len = Math.max(4.5, Math.hypot(dx, dz) + (cfg.extendBothEndsM ?? 0));
  const cx = (cfg.x1 + cfg.x2) / 2;
  const cz = (cfg.z1 + cfg.z2) / 2;
  let rotDeg = (Math.atan2(-dx, dz) * 180) / Math.PI;
  if (rotDeg > 90) rotDeg -= 180;
  if (rotDeg < -90) rotDeg += 180;
  if (Object.is(rotDeg, -0) || Math.abs(rotDeg) < 0.05) rotDeg = 0;

  return makeAbstractBlk({
    id: cfg.id,
    label: cfg.label,
    role: cfg.role,
    x: cx,
    z: cz,
    yOffsetM: cfg.yOffsetM,
    basementFloors: cfg.basementFloors,
    width: cfg.thickness,
    depth: len,
    floors: cfg.floors,
    floorHeight: cfg.floorHeight,
    rotationDeg: rotDeg,
    roofType: cfg.roofType,
    roofPitchDeg: cfg.roofPitchDeg,
  });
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
  // 2. KÜTLE BOYUTU (EN × BOY) VE AÇIKÇA İSTENEN ÜST KESİT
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
      orientationDeg = Math.max(-90, Math.min(90, 180 - rawVal));
      appliedNotes.push(`Oryantasyon: Ana cephe ${rawVal}° pusula azimutuna hizalandı.`);
    } else if (
      p.includes('güneybatı') ||
      p.includes('guneybati') ||
      p.includes('gb') ||
      p.includes('batı')
    ) {
      orientationDeg = -Math.min(90, Math.abs(rawVal));
      appliedNotes.push(
        `Oryantasyon: Güneye göre ${Math.abs(rawVal)}° Güneybatıya (${180 - orientationDeg}°) döndürüldü.`
      );
    } else {
      orientationDeg = Math.max(-90, Math.min(90, rawVal));
      appliedNotes.push(
        `Oryantasyon: Güneye göre ${
          orientationDeg > 0 ? `+${orientationDeg}° Güneydoğuya` : `${orientationDeg}°`
        } (${180 - orientationDeg}°) döndürüldü.`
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
  // 4. TÜM HARF PLANLARI (M, W, E, F, C, L, U, H, T, Z, S, N, V, Y, X, A, K, O)
  //    VE GEOMETRİK FORMLARI (ÜÇGEN, HİLAL, DAİRESEL, KÖPRÜ, ZİGGURAT, PARALEL) ÇÖZÜMLE
  // =========================================================================
  const requestedCount = parseMassCount(p);

  let form: MassFormKind;
  if (hasPrompt) {
    if (p.includes('piramit') || p.includes('ziggurat') || p.includes('basamaklı teras')) {
      form = 'ziggurat_stepped';
    } else if (p.includes('köprü') || p.includes('kopru') || p.includes('portal') || p.includes('geçit')) {
      form = 'bridge_portal';
    } else if (p.includes('baza') || p.includes('podyum') || p.includes('kule')) {
      form = 'podium_tower';
    } else if (p.includes('üçgen') || p.includes('ucgen') || p.includes('delta')) {
      form = 'triangle_shape';
    } else if (
      p.includes('dairesel') ||
      p.includes('çember') ||
      p.includes('cember') ||
      p.includes('halka') ||
      p.includes('yuvarlak')
    ) {
      form = 'circular_ring';
    } else if (
      p.includes('hilal') ||
      p.includes('yay') ||
      p.includes('kavis') ||
      p.includes('yarım ay') ||
      p.includes('amfi')
    ) {
      form = 'arc_crescent';
    } else if (hasLetterPlan(p, 'm')) {
      form = 'm_shape';
    } else if (hasLetterPlan(p, 'w')) {
      form = 'w_shape';
    } else if (hasLetterPlan(p, 'e', true) || p.includes('tarak') || p.includes('parmak plan')) {
      form = 'e_shape';
    } else if (hasLetterPlan(p, 'f')) {
      form = 'f_shape';
    } else if (hasLetterPlan(p, 'v') || p.includes('yelpaze')) {
      form = 'v_shape';
    } else if (hasLetterPlan(p, 'y') || p.includes('3 kollu') || p.includes('üç kollu')) {
      form = 'y_shape';
    } else if (
      hasLetterPlan(p, 'x') ||
      p.includes('haç') ||
      p.includes('hac plan') ||
      p.includes('artı') ||
      p.includes('çapraz') ||
      p.includes('yıldız') ||
      p.includes('4 kollu') ||
      p.includes('dört kollu')
    ) {
      form = 'x_shape';
    } else if (hasLetterPlan(p, 'h')) {
      form = 'h_shape';
    } else if (hasLetterPlan(p, 't')) {
      form = 't_shape';
    } else if (hasLetterPlan(p, 'n')) {
      form = 'n_shape';
    } else if (hasLetterPlan(p, 'k')) {
      form = 'k_shape';
    } else if (hasLetterPlan(p, 'a', true)) {
      form = 'a_shape';
    } else if (hasLetterPlan(p, 'c')) {
      form = 'c_shape';
    } else if (hasLetterPlan(p, 'z') || hasLetterPlan(p, 's', true) || p.includes('zikzak') || p.includes('çift avlu')) {
      form = 'z_shape';
    } else if (
      hasLetterPlan(p, 'o', true) ||
      p.includes('merkezi avlu') ||
      p.includes('kapalı avlu') ||
      p.includes('iç avlu') ||
      p.includes('ic avlu') ||
      p.includes('kare avlu') ||
      p.includes('4 kanat') ||
      p.includes('dört kanat')
    ) {
      form = 'courtyard_ring';
    } else if (hasLetterPlan(p, 'u', true) || p.includes('at nalı') || p.includes('yarı açık avlu')) {
      form = 'u_shape';
    } else if (hasLetterPlan(p, 'l') || p.includes('köşe kütle') || p.includes('rüzgar kalkan')) {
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
      if (appliedNotes.length === 0) {
        appliedNotes.push(
          'Uyarı: Spesifik şema/harf algılanmadı (Örn: M, L, U, H, T, E, F, V, Y, X, W, Z, N, K, A, C, O tipi, üçgen, hilal, paralel, ayrık, baza+kule yazabilirsiniz).'
        );
      }
    }
  } else {
    // OTOMATİK İKLİM + NEM + ÖLÇEK BAŞLANGIÇ KÜTLESİ
    if (hygro.summerRhPct >= 64 && city.seasons.summer.avgTempC >= 21) {
      form = targetAreaM2 <= 900 ? 'single_linear' : 'porous_staggered';
    } else if (city.climateType === 'hot_arid') {
      form = targetAreaM2 <= 850 ? 'l_shape' : 'courtyard_ring';
    } else if (city.climateType === 'cold_mountain') {
      form = targetAreaM2 <= 1800 ? 'single_linear' : 'l_shape';
    } else {
      form = targetAreaM2 <= 750 ? 'single_linear' : targetAreaM2 <= 2200 ? 'l_shape' : 'u_shape';
    }
  }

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
      ? 8.5
      : p.includes('derin') || p.includes('kalın')
        ? 14.5
        : hygro.summerRhPct >= 64
          ? 9.5
          : Math.min(12.5, prog.idealMaxDepthM || 11.5);

  const blocks: MassBlock[] = [];
  let courtyardAreaM2 = 0;
  let summaryTitle = 'Yalın Soyut Kütle Etüdü';

  // =========================================================================
  // 5. SEÇİLEN KÜTLE ŞEMASINI MİLİMETRİK OLARAK OLUŞTUR
  // =========================================================================
  if (form === 'm_shape') {
    // GERÇEK MİMARİ M-PLAN (2 dış dikey kanat + ortada vadi oluşturan 2 açılı iç kanat)
    const fl = defaultFloors;
    const midFl = wantsStepped ? Math.max(1, fl - 1) : fl;
    const t = explicitDepthM ?? Math.max(5.5, Math.min(8.2, slimDepth * 0.68));
    const spanW = explicitWidthM ?? Math.max(24, Math.min(38, Math.sqrt(targetAreaM2 / fl) * 1.05));
    const spanH = Math.max(20, Math.min(30, spanW * 0.84));
    const halfW = spanW / 2;
    const halfH = spanH / 2;
    const valleyZ = halfH * 0.16;

    blocks.push(
      makeSegmentBar({
        id: 'mass_m_west',
        label: 'Batı Dış Kanat (M Sol)',
        role: 'service_buffer',
        x1: -halfW,
        z1: halfH,
        x2: -halfW,
        z2: -halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_m_east',
        label: 'Doğu Dış Kanat (M Sağ)',
        role: 'primary_living',
        x1: halfW,
        z1: halfH,
        x2: halfW,
        z2: -halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_m_diag_l',
        label: 'Kuzeybatı Açılı V-Kolu',
        role: 'north_daylight',
        x1: -halfW + t * 0.25,
        z1: -halfH + t * 0.28,
        x2: 0,
        z2: valleyZ,
        thickness: t * 0.92,
        floors: midFl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.28,
      }),
      makeSegmentBar({
        id: 'mass_m_diag_r',
        label: 'Kuzeydoğu Açılı V-Kolu',
        role: 'social_atrium',
        x1: halfW - t * 0.25,
        z1: -halfH + t * 0.28,
        x2: 0,
        z2: valleyZ,
        thickness: t * 0.92,
        floors: midFl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.28,
      })
    );
    courtyardAreaM2 = Math.round(spanW * spanH * 0.34);
    summaryTitle = 'M-Planlı 4 Kollu Soyut Kütle';
    appliedNotes.push(
      'Şema: İki dış kanat ve merkezde V-vadisi oluşturan 4 kollu M-tipi soyut kütle kuruldu.'
    );
  } else if (form === 'w_shape') {
    // GERÇEK MİMARİ W-PLAN (M'nin güneye ters çevrilmiş hali — güneyde çift güneş cebi!)
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(5.5, Math.min(8.0, slimDepth * 0.68));
    const spanW = explicitWidthM ?? Math.max(24, Math.min(38, Math.sqrt(targetAreaM2 / fl) * 1.05));
    const spanH = Math.max(20, Math.min(30, spanW * 0.84));
    const halfW = spanW / 2;
    const halfH = spanH / 2;
    const peakZ = -halfH * 0.16;

    blocks.push(
      makeSegmentBar({
        id: 'mass_w_west',
        label: 'Batı Dış Kanat (W Sol)',
        role: 'service_buffer',
        x1: -halfW,
        z1: -halfH,
        x2: -halfW,
        z2: halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_w_east',
        label: 'Doğu Dış Kanat (W Sağ)',
        role: 'primary_living',
        x1: halfW,
        z1: -halfH,
        x2: halfW,
        z2: halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_w_diag_l',
        label: 'Güneybatı Açılı V-Kolu',
        role: 'social_atrium',
        x1: -halfW + t * 0.25,
        z1: halfH - t * 0.28,
        x2: 0,
        z2: peakZ,
        thickness: t * 0.92,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.28,
      }),
      makeSegmentBar({
        id: 'mass_w_diag_r',
        label: 'Güneydoğu Açılı V-Kolu',
        role: 'north_daylight',
        x1: halfW - t * 0.25,
        z1: halfH - t * 0.28,
        x2: 0,
        z2: peakZ,
        thickness: t * 0.92,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.28,
      })
    );
    courtyardAreaM2 = Math.round(spanW * spanH * 0.34);
    summaryTitle = 'W-Planlı 4 Kollu Soyut Kütle';
    appliedNotes.push('Şema: 4 kollu W-tipi soyut kütle kuruldu.');
  } else if (form === 'e_shape') {
    // E-PLAN / TARAK PLANI (Batı/Kuzey omurga + 3 paralel parmak kanadı — maksimum günışığı ve çapraz havalandırma)
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(6.5, Math.min(9.5, slimDepth * 0.78));
    const spineLen = Math.max(28, Math.min(40, Math.sqrt(targetAreaM2 / fl) * 1.15));
    const fingerLen = Math.max(14, Math.min(22, spineLen * 0.56));
    const spineX = -fingerLen / 2;
    const fingerX = spineX + t / 2 + fingerLen / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_e_spine',
        label: 'Batı Ana Omurga (E Sırtı)',
        role: 'service_buffer',
        x: spineX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: t,
        depth: spineLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_e_top',
        label: 'Kuzey Parmak Kolu',
        role: 'north_daylight',
        x: fingerX,
        z: -(spineLen / 2 - t / 2),
        yOffsetM: globalYOffsetM,
        width: fingerLen,
        depth: t,
        floors: northFloorOverride ?? fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_e_mid',
        label: 'Orta Parmak Kolu',
        role: 'social_atrium',
        x: fingerX - fingerLen * 0.08,
        z: 0,
        yOffsetM: globalYOffsetM,
        width: fingerLen * 0.84,
        depth: t,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_e_bot',
        label: 'Güney Parmak Kolu',
        role: 'primary_living',
        x: fingerX,
        z: spineLen / 2 - t / 2,
        yOffsetM: globalYOffsetM,
        width: fingerLen,
        depth: t,
        floors: southFloorOverride ?? (wantsStepped ? Math.max(1, fl - 1) : fl),
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(fingerLen * (spineLen - 3 * t));
    summaryTitle = 'E-Planlı / Tarak (Parmak) Kütle Düzeni';
    appliedNotes.push(
      'Şema: Doğuya açılan 2 güneş/rüzgar cebi tanımlayan 4 parçalı E-tipi tarak kütle kuruldu.'
    );
  } else if (form === 'f_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(7.0, Math.min(10.0, slimDepth * 0.8));
    const spineLen = Math.max(24, Math.min(36, Math.sqrt(targetAreaM2 / fl) * 1.1));
    const armLen = Math.max(14, Math.min(24, spineLen * 0.62));
    const spineX = -armLen / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_f_spine',
        label: 'Batı Ana Omurga (F Sırtı)',
        role: 'service_buffer',
        x: spineX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: t,
        depth: spineLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_f_top',
        label: 'Kuzey Üst Kolu',
        role: 'north_daylight',
        x: spineX + t / 2 + armLen / 2,
        z: -(spineLen / 2 - t / 2),
        yOffsetM: globalYOffsetM,
        width: armLen,
        depth: t,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_f_mid',
        label: 'Orta Kısa Kol',
        role: 'primary_living',
        x: spineX + t / 2 + armLen * 0.38,
        z: 0,
        yOffsetM: globalYOffsetM,
        width: armLen * 0.76,
        depth: t,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(armLen * spineLen * 0.45);
    summaryTitle = 'F-Planlı 3 Kollu Soyut Kütle';
    appliedNotes.push('Şema: 3 parçalı F-tipi soyut kütle kuruldu.');
  } else if (form === 'c_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(7.5, Math.min(11.0, slimDepth * 0.85));
    const spineLen = Math.max(24, Math.min(36, Math.sqrt(targetAreaM2 / fl) * 1.1));
    const armLen = Math.max(13, Math.min(22, spineLen * 0.56));
    const spineX = -armLen / 2;
    const armX = spineX + t / 2 + armLen / 2;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_c_west',
        label: 'Batı Sırt Kütlesi (C Omurgası)',
        role: 'service_buffer',
        x: spineX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: t,
        depth: spineLen,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_c_north',
        label: 'Kuzey Kol Kütlesi',
        role: 'north_daylight',
        x: armX,
        z: -(spineLen / 2 - t / 2),
        yOffsetM: globalYOffsetM,
        width: armLen,
        depth: t,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_c_south',
        label: 'Güney Kol Kütlesi',
        role: 'primary_living',
        x: armX,
        z: spineLen / 2 - t / 2,
        yOffsetM: globalYOffsetM,
        width: armLen,
        depth: t,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(armLen * Math.max(8, spineLen - 2 * t));
    summaryTitle = 'C-Planlı Doğuya Açılan Avlulu Kütle';
    appliedNotes.push('Şema: Doğuya açılan 3 kanatlı C-tipi soyut kütle kuruldu.');
  } else if (form === 'v_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(7.5, Math.min(10.5, slimDepth * 0.82));
    const wingLen = Math.max(18, Math.min(30, Math.sqrt(targetAreaM2 / fl) * 0.92));
    const halfSpreadX = wingLen * 0.56;
    const apexZ = -wingLen * 0.42;
    const baseZ = wingLen * 0.44;

    blocks.push(
      makeSegmentBar({
        id: 'mass_v_west',
        label: 'Batı Açılı Kanat (V Sol)',
        role: 'service_buffer',
        x1: 0,
        z1: apexZ,
        x2: -halfSpreadX,
        z2: baseZ,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.3,
      }),
      makeSegmentBar({
        id: 'mass_v_east',
        label: 'Doğu Açılı Kanat (V Sağ)',
        role: 'primary_living',
        x1: 0,
        z1: apexZ,
        x2: halfSpreadX,
        z2: baseZ,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.3,
      })
    );
    courtyardAreaM2 = Math.round(halfSpreadX * (baseZ - apexZ) * 0.65);
    summaryTitle = 'V-Planlı Güneye Açılan İki Kanatlı Kütle';
    appliedNotes.push(
      'Şema: Kuzeyde rüzgarı yaran, güneye açılan açılı V-tipi soyut kütle kuruldu.'
    );
  } else if (form === 'y_shape') {
    // 120° AÇILI 3 KOLLU RADYAL Y-PLAN (Maksimum günışığı ve rüzgar akışı)
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(7.0, Math.min(10.0, slimDepth * 0.8));
    const armLen = Math.max(14, Math.min(22, Math.sqrt(targetAreaM2 / fl) * 0.68));
    const cos30 = Math.cos(Math.PI / 6);
    const sin30 = 0.5;

    blocks.push(
      makeSegmentBar({
        id: 'mass_y_nw',
        label: 'Kuzeybatı Kolu (Y-1)',
        role: 'north_daylight',
        x1: 0,
        z1: 0,
        x2: -armLen * cos30,
        z2: -armLen * sin30,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.25,
      }),
      makeSegmentBar({
        id: 'mass_y_ne',
        label: 'Kuzeydoğu Kolu (Y-2)',
        role: 'social_atrium',
        x1: 0,
        z1: 0,
        x2: armLen * cos30,
        z2: -armLen * sin30,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.25,
      }),
      makeSegmentBar({
        id: 'mass_y_s',
        label: 'Güney Kolu (Y-3)',
        role: 'primary_living',
        x1: 0,
        z1: 0,
        x2: 0,
        z2: armLen,
        thickness: t,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.25,
      })
    );
    courtyardAreaM2 = Math.round(armLen * armLen * 0.9);
    summaryTitle = 'Y-Planlı 120° Üç Kollu Radyal Kütle';
    appliedNotes.push('Şema: 120° açılarla ayrılan 3 kollu Y-tipi soyut kütle kuruldu.');
  } else if (form === 'x_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(7.0, Math.min(10.0, slimDepth * 0.8));
    const span = Math.max(26, Math.min(40, Math.sqrt(targetAreaM2 / fl) * 1.15));
    const isDiagonalX = hasLetterPlan(p, 'x') || p.includes('çapraz');
    const rot = isDiagonalX ? 45 : 0;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_x_bar1',
        label: isDiagonalX ? 'Çapraz Ana Kol #1' : 'Doğu-Batı Ana Kolu',
        role: 'primary_living',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: span,
        depth: t,
        floors: fl,
        floorHeight: fh,
        rotationDeg: rot,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_x_bar2',
        label: isDiagonalX ? 'Çapraz Ana Kol #2' : 'Kuzey-Güney Ana Kolu',
        role: 'north_daylight',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM,
        width: t,
        depth: span,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        rotationDeg: rot,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round((span - t) * (span - t) * 0.6);
    summaryTitle = isDiagonalX ? 'X-Planlı Çapraz 4 Kollu Kütle' : 'Haç (+) Planlı 4 Kollu Kütle';
    appliedNotes.push(`Şema: 4 yöne açılan ${isDiagonalX ? 'X-tipi çapraz' : 'haç (+)'} kütle kuruldu.`);
  } else if (form === 'n_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(6.2, Math.min(8.8, slimDepth * 0.72));
    const spanW = explicitWidthM ?? Math.max(20, Math.min(32, Math.sqrt(targetAreaM2 / fl) * 0.92));
    const spanH = Math.max(20, Math.min(30, spanW * 1.05));
    const halfW = spanW / 2;
    const halfH = spanH / 2;

    blocks.push(
      makeSegmentBar({
        id: 'mass_n_west',
        label: 'Batı Dikey Kol (N Sol)',
        role: 'service_buffer',
        x1: -halfW,
        z1: halfH,
        x2: -halfW,
        z2: -halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_n_diag',
        label: 'Çapraz Bağlantı Omurgası (N Orta)',
        role: 'social_atrium',
        x1: -halfW + t * 0.2,
        z1: -halfH + t * 0.25,
        x2: halfW - t * 0.2,
        z2: halfH - t * 0.25,
        thickness: t * 0.92,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.2,
      }),
      makeSegmentBar({
        id: 'mass_n_east',
        label: 'Doğu Dikey Kol (N Sağ)',
        role: 'primary_living',
        x1: halfW,
        z1: halfH,
        x2: halfW,
        z2: -halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(spanW * spanH * 0.42);
    summaryTitle = 'N-Planlı 3 Kollu Çapraz Kütle';
    appliedNotes.push('Şema: 3 kollu N-tipi diyagonal soyut kütle kuruldu.');
  } else if (form === 'a_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(6.2, Math.min(8.8, slimDepth * 0.72));
    const spanW = explicitWidthM ?? Math.max(22, Math.min(34, Math.sqrt(targetAreaM2 / fl) * 0.96));
    const spanH = Math.max(22, Math.min(30, spanW * 0.95));
    const halfW = spanW / 2;
    const halfH = spanH / 2;

    blocks.push(
      makeSegmentBar({
        id: 'mass_a_left',
        label: 'Batı Eğik Kolu (A Sol)',
        role: 'service_buffer',
        x1: 0,
        z1: -halfH,
        x2: -halfW,
        z2: halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.25,
      }),
      makeSegmentBar({
        id: 'mass_a_right',
        label: 'Doğu Eğik Kolu (A Sağ)',
        role: 'primary_living',
        x1: 0,
        z1: -halfH,
        x2: halfW,
        z2: halfH,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.25,
      }),
      makeAbstractBlk({
        id: 'mass_a_cross',
        label: 'Orta Yatay Bağlantı Kütlesi',
        role: 'social_atrium',
        x: 0,
        z: halfH * 0.26,
        yOffsetM: globalYOffsetM,
        width: spanW * 0.54,
        depth: t * 0.9,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(spanW * spanH * 0.3);
    summaryTitle = 'A-Planlı 3 Kollu Soyut Kütle';
    appliedNotes.push('Şema: 3 parçalı A-tipi soyut kütle kuruldu.');
  } else if (form === 'k_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(6.5, Math.min(9.0, slimDepth * 0.76));
    const spineH = Math.max(24, Math.min(34, Math.sqrt(targetAreaM2 / fl) * 1.05));
    const armReach = spineH * 0.56;
    const spineX = -armReach * 0.45;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_k_spine',
        label: 'Batı Ana Sırt (K Omurgası)',
        role: 'service_buffer',
        x: spineX,
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: t,
        depth: spineH,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_k_up',
        label: 'Kuzeydoğu Açılı Kol',
        role: 'north_daylight',
        x1: spineX + t * 0.25,
        z1: 0,
        x2: spineX + armReach,
        z2: -spineH * 0.44,
        thickness: t * 0.92,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeSegmentBar({
        id: 'mass_k_down',
        label: 'Güneydoğu Açılı Kol',
        role: 'primary_living',
        x1: spineX + t * 0.25,
        z1: 0,
        x2: spineX + armReach,
        z2: spineH * 0.44,
        thickness: t * 0.92,
        floors: wantsStepped ? Math.max(1, fl - 1) : fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(armReach * spineH * 0.45);
    summaryTitle = 'K-Planlı 3 Kollu Açılı Kütle';
    appliedNotes.push('Şema: 3 kollu K-tipi açılı soyut kütle kuruldu.');
  } else if (form === 'triangle_shape') {
    const fl = defaultFloors;
    const t = explicitDepthM ?? Math.max(6.5, Math.min(9.5, slimDepth * 0.78));
    const r = Math.max(14, Math.min(22, Math.sqrt(targetAreaM2 / fl) * 0.65));
    const vTop = { x: 0, z: -r };
    const vBL = { x: -r * 0.95, z: r * 0.65 };
    const vBR = { x: r * 0.95, z: r * 0.65 };

    blocks.push(
      makeSegmentBar({
        id: 'mass_tri_s',
        label: 'Güney Üçgen Kenarı',
        role: 'primary_living',
        x1: vBL.x,
        z1: vBL.z,
        x2: vBR.x,
        z2: vBR.z,
        thickness: t,
        floors: southFloorOverride ?? (wantsStepped ? Math.max(1, fl - 1) : fl),
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        basementFloors,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.3,
      }),
      makeSegmentBar({
        id: 'mass_tri_nw',
        label: 'Kuzeybatı Üçgen Kenarı',
        role: 'service_buffer',
        x1: vBL.x,
        z1: vBL.z,
        x2: vTop.x,
        z2: vTop.z,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.3,
      }),
      makeSegmentBar({
        id: 'mass_tri_ne',
        label: 'Kuzeydoğu Üçgen Kenarı',
        role: 'north_daylight',
        x1: vTop.x,
        z1: vTop.z,
        x2: vBR.x,
        z2: vBR.z,
        thickness: t,
        floors: fl,
        floorHeight: fh,
        yOffsetM: globalYOffsetM,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
        extendBothEndsM: t * 0.3,
      })
    );
    courtyardAreaM2 = Math.round(r * r * 0.85);
    summaryTitle = 'Üçgen Planlı Avlulu Soyut Kütle';
    appliedNotes.push('Şema: 3 açılı koldan oluşan üçgen planlı soyut kütle kuruldu.');
  } else if (form === 'arc_crescent' || form === 'circular_ring') {
    const fl = defaultFloors;
    const isFullRing = form === 'circular_ring';
    const segCount = isFullRing ? 8 : 5;
    const t = explicitDepthM ?? Math.max(6.5, Math.min(9.5, slimDepth * 0.78));
    const radius = Math.max(12, Math.min(20, Math.sqrt(targetAreaM2 / fl) * 0.56));
    const startDeg = isFullRing ? 0 : -155;
    const endDeg = isFullRing ? 360 : -25;
    const stepDeg = (endDeg - startDeg) / segCount;

    for (let i = 0; i < segCount; i++) {
      const a1 = ((startDeg + i * stepDeg) * Math.PI) / 180;
      const a2 = ((startDeg + (i + 1) * stepDeg) * Math.PI) / 180;
      blocks.push(
        makeSegmentBar({
          id: `mass_arc_${i + 1}`,
          label: `${isFullRing ? 'Halka' : 'Hilal / Yay'} Segmenti #${i + 1}`,
          role: i === 0 || i === segCount - 1 ? 'primary_living' : 'north_daylight',
          x1: Math.cos(a1) * radius,
          z1: Math.sin(a1) * radius + (isFullRing ? 0 : radius * 0.35),
          x2: Math.cos(a2) * radius,
          z2: Math.sin(a2) * radius + (isFullRing ? 0 : radius * 0.35),
          thickness: t,
          floors: wantsStepped && !isFullRing ? Math.max(1, fl - Math.abs(i - 2)) : fl,
          floorHeight: fh,
          yOffsetM: globalYOffsetM,
          basementFloors: i === 0 ? basementFloors : 0,
          roofType: explicitRoof,
          roofPitchDeg: explicitPitch,
          extendBothEndsM: t * 0.22,
        })
      );
    }
    courtyardAreaM2 = Math.round(Math.PI * Math.max(6, radius - t / 2) ** 2 * (isFullRing ? 1 : 0.6));
    summaryTitle = isFullRing
      ? 'Dairesel Halka (Radyal Avlulu) Soyut Kütle'
      : 'Hilal / Yay Formunda Güneye Açılan Kavisli Kütle';
    appliedNotes.push(
      `Şema: ${segCount} segmentli ${isFullRing ? 'dairesel halka' : 'kavisli hilal/yay'} soyut kütle kuruldu.`
    );
  } else if (form === 'bridge_portal') {
    const fl = Math.max(4, defaultFloors);
    const pierW = Math.max(9, Math.min(13, slimDepth));
    const pierD = Math.max(12, Math.min(18, slimDepth * 1.35));
    const clearSpan = 14;
    const bridgeFloors = 2;
    const bridgeY = Math.max(2, fl - bridgeFloors) * fh;

    blocks.push(
      makeAbstractBlk({
        id: 'mass_port_w',
        label: 'Batı Taşıyıcı Kule Kütlesi',
        role: 'service_buffer',
        x: -(clearSpan / 2 + pierW / 2),
        z: 0,
        yOffsetM: globalYOffsetM,
        basementFloors,
        width: pierW,
        depth: pierD,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_port_e',
        label: 'Doğu Taşıyıcı Kule Kütlesi',
        role: 'primary_living',
        x: clearSpan / 2 + pierW / 2,
        z: 0,
        yOffsetM: globalYOffsetM,
        width: pierW,
        depth: pierD,
        floors: fl,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      }),
      makeAbstractBlk({
        id: 'mass_port_bridge',
        label: 'Yükseltilmiş Köprü Kütlesi (Rüzgar Geçidi)',
        role: 'social_atrium',
        x: 0,
        z: 0,
        yOffsetM: globalYOffsetM + bridgeY,
        width: clearSpan,
        depth: pierD * 0.86,
        floors: bridgeFloors,
        floorHeight: fh,
        roofType: explicitRoof,
        roofPitchDeg: explicitPitch,
      })
    );
    courtyardAreaM2 = Math.round(clearSpan * pierD);
    summaryTitle = 'Portal / Köprülü Çift Kule Kütle (Altı Rüzgar Geçitli)';
    appliedNotes.push(
      'Şema: Alt kotu rüzgar ve yaya geçişine açık köprülü portal kütle kuruldu.'
    );
  } else if (form === 'ziggurat_stepped') {
    const tiers = 3;
    const flPerTier = Math.max(1, Math.round(defaultFloors / 2));
    const baseW = explicitWidthM ?? Math.max(26, Math.min(40, Math.sqrt(targetAreaM2 * 0.42)));
    const baseD = explicitDepthM ?? Math.max(22, Math.min(34, baseW * 0.85));

    for (let i = 0; i < tiers; i++) {
      const shrink = 1 - i * 0.27;
      blocks.push(
        makeAbstractBlk({
          id: `mass_zig_${i + 1}`,
          label: `${i + 1}. Basamaklı Teras Kütlesi`,
          role: i === 0 ? 'social_atrium' : i === 1 ? 'primary_living' : 'north_daylight',
          x: 0,
          z: -i * 2.2,
          yOffsetM: globalYOffsetM + i * flPerTier * fh,
          basementFloors: i === 0 ? basementFloors : 0,
          width: baseW * shrink,
          depth: baseD * shrink,
          floors: flPerTier,
          floorHeight: fh,
          roofType: i === tiers - 1 ? explicitRoof : 'flat_abstract',
          roofPitchDeg: explicitPitch,
        })
      );
    }
    courtyardAreaM2 = Math.round(baseW * baseD * 0.45);
    summaryTitle = 'Güneye Teraslanan Basamaklı Ziggurat Kütle';
    appliedNotes.push('Şema: 3 kademeli güneye teraslanan piramit/ziggurat kütle kuruldu.');
  } else if (form === 'single_square') {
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
    if (hasPrompt && appliedNotes.length === 0) {
      appliedNotes.push('Şema: Tekil lineer soyut prizma oluşturuldu.');
    }
  } else if (form === 'parallel_bars') {
    const barCount = Math.max(2, Math.min(6, requestedCount ?? 2));
    const flBase = defaultFloors;
    const d = explicitDepthM ?? Math.max(8.5, Math.min(12.5, slimDepth));
    const perBarFp = targetAreaM2 / (barCount * flBase);
    const w = explicitWidthM ?? Math.max(16, Math.min(42, perBarFp / d));

    const southRefFloors =
      southFloorOverride ?? (wantsStepped ? Math.max(1, flBase - 1) : flBase);
    const clearGap = Math.max(
      9,
      Math.min(16, southRefFloors * fh * Math.min(1.45, hygro.orientation.minSolarSpacingMultiplierDH))
    );
    const pitchZ = d + clearGap;
    const totalSpanZ = (barCount - 1) * pitchZ;

    for (let i = 0; i < barCount; i++) {
      const zPos = -totalSpanZ / 2 + i * pitchZ;
      let barFloors = flBase;
      if (northFloorOverride !== null && i === 0) barFloors = northFloorOverride;
      else if (southFloorOverride !== null && i === barCount - 1) barFloors = southFloorOverride;
      else if (wantsStepped) {
        barFloors = Math.max(1, flBase + Math.round(barCount - 1 - i - (barCount - 1) / 2));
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
        count <= 3 ? (i - (count - 1) / 2) * (d + 6.5) : (row - 0.5) * rowGapZ;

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
    const topW = explicitWidthM ?? Math.max(22, Math.min(42, targetAreaM2 / fl / (d * 1.6)));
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
    const barW = explicitWidthM ?? Math.max(16, Math.min(28, targetAreaM2 / fl / (d * 2.4)));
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
    appliedNotes.push(
      `Şema: Aralarında rüzgar ve günışığı koridorları bulunan ${count} ayrı kütle oluşturuldu.`
    );
  }

  return {
    blocks,
    courtyardAreaM2,
    orientationDeg,
    appliedNotes,
    summaryTitle,
  };
}
