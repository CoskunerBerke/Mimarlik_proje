import {
  BuildingFunctionKey,
  CityClimateProfile,
  MassBlock,
  SpaceZoneRole,
} from '../types/architecture';
import { BUILDING_PROGRAMS } from '../data/programs';
import { buildRealisticArchitecturalMassing, GeneratedBuildingResult } from './buildingGenerator';
import { computeHygroThermalAndOrientation } from './hygroThermalEngine';

export type ParametricArchetypeKey =
  | 'auto_climate'
  | 'linear'
  | 'parallel'
  | 'porous'
  | 'l_shape'
  | 'u_shape'
  | 'courtyard'
  | 'h_shape'
  | 't_shape'
  | 'm_shape'
  | 'e_shape'
  | 'v_shape'
  | 'y_shape'
  | 'arc'
  | 'podium_tower'
  | 'bridge_portal';

export type SteppingMode = 'flat' | 'step_south' | 'step_north';
export type GroundRelationMode = 'on_grade' | 'pilotis' | 'sunken_basement';

export interface ParametricMassingConfig {
  archetype: ParametricArchetypeKey;
  blockCount: number; // 1..8 (paralel, geçirgen, yay vb. için)
  wingDepthM: number; // 6..16 m
  corridorGapM: number; // 4..22 m
  baseFloors: number; // 1..12
  steppingMode: SteppingMode;
  groundMode: GroundRelationMode;
}

export const DEFAULT_PARAMETRIC_CONFIG: ParametricMassingConfig = {
  archetype: 'auto_climate',
  blockCount: 3,
  wingDepthM: 10.5,
  corridorGapM: 10,
  baseFloors: 4,
  steppingMode: 'step_south',
  groundMode: 'on_grade',
};

function mkBlk(cfg: {
  id: string;
  label: string;
  role: SpaceZoneRole;
  x: number;
  z: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  yOffsetM?: number;
  basementFloors?: number;
  rotationDeg?: number;
}): MassBlock {
  const w = Number(Math.max(4, Math.min(50, cfg.width)).toFixed(1));
  const d = Number(Math.max(4, Math.min(44, cfg.depth)).toFixed(1));
  let rot = cfg.rotationDeg ?? 0;
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  if (Math.abs(rot) < 0.05) rot = 0;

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
    floors: Math.max(1, Math.min(16, Math.round(cfg.floors))),
    floorHeight: Number(cfg.floorHeight.toFixed(2)),
    rotationDeg: Number(rot.toFixed(1)),
    roofType: 'flat_abstract',
    roofPitchDeg: 0,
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

function applyVerticalModifiers(
  blocks: MassBlock[],
  cfg: ParametricMassingConfig,
  floorHeight: number
): MassBlock[] {
  if (blocks.length === 0) return blocks;
  const zs = blocks.map((b) => b.z);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const spanZ = Math.max(1, maxZ - minZ);
  const yLift = cfg.groundMode === 'pilotis' ? 3.5 : 0;
  const bsm = cfg.groundMode === 'sunken_basement' ? 1 : 0;

  // Baza+Kule veya Köprülü Portal kendi yOffsetM değerlerini korusun; sadece zemin bazasını kaydır
  const hasElevatedPart = blocks.some((b) => (b.yOffsetM ?? 0) > 1.0);

  return blocks.map((b, idx) => {
    let nextFloors = b.floors;
    if (!hasElevatedPart && cfg.steppingMode !== 'flat' && blocks.length > 1) {
      // normZ = 0 (en Kuzey) -> 1 (en Güney)
      const normZ = (b.z - minZ) / spanZ;
      if (cfg.steppingMode === 'step_south') {
        // Güneye doğru alçalır (kuzey yüksek, güney düşük -> kış güneşi arkaya girer)
        nextFloors = Math.max(1, Math.round(cfg.baseFloors + (0.5 - normZ) * 2));
      } else {
        // Kuzeye doğru alçalır
        nextFloors = Math.max(1, Math.round(cfg.baseFloors + (normZ - 0.5) * 2));
      }
    }

    const baseY = b.yOffsetM ?? 0;
    return {
      ...b,
      floors: nextFloors,
      floorHeight,
      yOffsetM: Number((baseY + yLift).toFixed(1)),
      basementFloors: baseY <= 0.1 && idx === 0 ? bsm : 0,
    };
  });
}

/**
 * Autodesk Forma tarzı parametrik kart + sürgü ayarlarından anında, sıfır çakışmalı
 * soyut 3D kütle kompozisyonu üretir.
 */
export function buildParametricMassing(
  cfg: ParametricMassingConfig,
  city: CityClimateProfile,
  funcKey: BuildingFunctionKey,
  targetAreaM2: number
): GeneratedBuildingResult {
  const prog = BUILDING_PROGRAMS[funcKey];
  const fh = prog.defaultFloorHeightM || 3.4;
  const hygro = computeHygroThermalAndOrientation(city);
  const orient = hygro.orientation.recommendedRotationDeg;
  const fl = Math.max(1, Math.min(12, Math.round(cfg.baseFloors)));
  const d = Math.max(6, Math.min(16, cfg.wingDepthM));
  const gap = Math.max(4, Math.min(22, cfg.corridorGapM));

  // Paralel çubuklar ve ayrık rüzgar koridorlu kütlelerde sürgüler doğrudan geometrik kontrol sağlar
  if (cfg.archetype === 'parallel') {
    const count = Math.max(2, Math.min(6, cfg.blockCount));
    const perFp = targetAreaM2 / (count * fl);
    const w = Math.max(14, Math.min(44, perFp / d));
    const pitchZ = d + gap;
    const totalSpan = (count - 1) * pitchZ;
    const raw: MassBlock[] = [];
    for (let i = 0; i < count; i++) {
      raw.push(
        mkBlk({
          id: `pm_par_${i + 1}`,
          label: i === 0 ? 'Kuzey Kütle #1' : i === count - 1 ? `Güney Kütle #${i + 1}` : `Orta Kütle #${i + 1}`,
          role: i === 0 ? 'north_daylight' : i === count - 1 ? 'primary_living' : 'social_atrium',
          x: 0,
          z: -totalSpan / 2 + i * pitchZ,
          width: w,
          depth: d,
          floors: fl,
          floorHeight: fh,
        })
      );
    }
    const blocks = applyVerticalModifiers(raw, cfg, fh);
    return {
      blocks,
      courtyardAreaM2: Math.round(w * gap * (count - 1)),
      orientationDeg: orient,
      summaryTitle: `${count} Paralel Kütle · ${d}m Derinlik · ${gap}m Güneş/Rüzgar Koridoru`,
      appliedNotes: [
        `Parametrik Kontrol: ${count} paralel kütle, ${d} m derinlik ve ${gap} m ara boşluk uygulandı.`,
      ],
    };
  }

  if (cfg.archetype === 'porous') {
    const count = Math.max(2, Math.min(8, cfg.blockCount));
    const perFp = targetAreaM2 / (count * fl);
    const w = Math.max(10, Math.min(26, perFp / d));
    const cols = count <= 3 ? count : Math.ceil(count / 2);
    const rows = Math.ceil(count / cols);
    const raw: MassBlock[] = [];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const staggerX = rows > 1 ? (r % 2 === 0 ? -gap * 0.35 : gap * 0.35) : 0;
      const staggerZ = rows === 1 ? (i % 2 === 0 ? -gap * 0.45 : gap * 0.45) : 0;
      const x = (c - (cols - 1) / 2) * (w + gap * 0.85) + staggerX;
      const z = (r - (rows - 1) / 2) * (d + gap) + staggerZ;
      raw.push(
        mkBlk({
          id: `pm_por_${i + 1}`,
          label: `Geçirgen Kütle #${i + 1}`,
          role: r === 0 ? 'north_daylight' : 'primary_living',
          x: Math.max(-25, Math.min(25, x)),
          z: Math.max(-21, Math.min(21, z)),
          width: w,
          depth: d,
          floors: fl,
          floorHeight: fh,
        })
      );
    }
    const blocks = applyVerticalModifiers(raw, cfg, fh);
    return {
      blocks,
      courtyardAreaM2: Math.round(count * gap * d * 0.7),
      orientationDeg: orient,
      summaryTitle: `Rüzgar Koridorlu Ayrık ${count} Kütle (${gap}m Hava Koridoru)`,
      appliedNotes: [
        `Parametrik Kontrol: Yüksek nem ve doğal çapraz havalandırma için ${count} şaşırtmalı kütle kuruldu.`,
      ],
    };
  }

  if (cfg.archetype === 'linear') {
    const fp = targetAreaM2 / fl;
    const w = Math.max(14, Math.min(48, fp / d));
    const blocks = applyVerticalModifiers(
      [
        mkBlk({
          id: 'pm_lin_1',
          label: 'Ana Lineer Soyut Kütle',
          role: 'primary_living',
          x: 0,
          z: 0,
          width: w,
          depth: d,
          floors: fl,
          floorHeight: fh,
        }),
      ],
      cfg,
      fh
    );
    return {
      blocks,
      courtyardAreaM2: 0,
      orientationDeg: orient,
      summaryTitle: `Yalın Lineer Prizma (${w.toFixed(1)}×${d}m · ${fl} Kat)`,
      appliedNotes: [`Parametrik Kontrol: ${w.toFixed(1)}×${d} m tekil lineer prizma kuruldu.`],
    };
  }

  // Diğer tüm tipolojileri zenginleştirdiğimiz deterministik harf/şema motoruna parametrelerle aktar
  const promptMap: Record<ParametricArchetypeKey, string> = {
    auto_climate: '',
    linear: `${fl} katlı derinlik ${Math.round(d)} tek lineer kütle`,
    parallel: `${fl} katlı ${cfg.blockCount} paralel kütle`,
    porous: `${fl} katlı ${cfg.blockCount} ayrık rüzgar koridorlu kütle`,
    l_shape: `${fl} katlı derinlik ${Math.round(d)} L tipi kütle`,
    u_shape: `${fl} katlı derinlik ${Math.round(d)} U tipi kütle`,
    courtyard: `${fl} katlı derinlik ${Math.round(d)} merkezi avlulu kütle`,
    h_shape: `${fl} katlı derinlik ${Math.round(d)} H tipi kütle`,
    t_shape: `${fl} katlı derinlik ${Math.round(d)} T tipi kütle`,
    m_shape: `${fl} katlı M tipi kütle`,
    e_shape: `${fl} katlı E tipi tarak kütle`,
    v_shape: `${fl} katlı V tipi kütle`,
    y_shape: `${fl} katlı Y tipi 3 kollu kütle`,
    arc: `${fl} katlı hilal yay kütle`,
    podium_tower: `${fl} katlı baza üzeri kule kütle`,
    bridge_portal: `${fl} katlı köprülü portal kütle`,
  };

  const basePrompt =
    cfg.archetype === 'auto_climate'
      ? ''
      : `${promptMap[cfg.archetype]}${
          cfg.steppingMode === 'step_south' ? ' güneye alçalan kademeli' : ''
        }`;

  const baseRes = buildRealisticArchitecturalMassing(funcKey, city, targetAreaM2, basePrompt);
  const adjustedBlocks = applyVerticalModifiers(baseRes.blocks, cfg, fh);

  return {
    ...baseRes,
    blocks: adjustedBlocks,
  };
}
