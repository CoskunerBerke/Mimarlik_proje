import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BuildingFunctionKey,
  MassBlock,
  MassTypologyKey,
  MaterialCategoryKey,
  NeighborContextBlock,
  RoofTypeKey,
  SeasonKey,
  SiteParameters,
} from './types/architecture';
import { BUILDING_FUNCTION_GROUPS, BUILDING_PROGRAMS } from './data/programs';
import {
  calculateSolarPosition,
  getSeasonalSolarSummary,
  SEASON_REPRESENTATIVE_DOY,
} from './engine/solarEngine';
import {
  computeSoilMassRecommendation,
  fetchVerifiedSiteBundle,
  LocationSuggestion,
  resolveLocationInput,
  reverseGeocodeCoordinates,
  searchLocationSuggestions,
  VerifiedSiteBundle,
} from './engine/realSiteAnalyzer';
import { generateTypologyRecommendations } from './engine/massingEngine';
import {
  buildRealisticArchitecturalMassing,
  FUNCTION_DESIGN_PRESETS,
} from './engine/buildingGenerator';
import {
  analyzeBlockRoofPerformance,
  recommendOptimalRoofForBlock,
  ROOF_TYPES_META,
} from './engine/roofEngine';
import {
  calculateAssemblySummary,
  evaluateMaterialsForProject,
  getRecommendedMaterialSelection,
  MATERIAL_CATEGORY_LABELS,
  TS825_2024_LIMITS,
  Ts825Zone2024,
} from './engine/materialEngine';
import { SiteMapPicker } from './components/SiteMapPicker';
import { TerrainSoil3DBlock } from './components/TerrainSoil3DBlock';
import { Viewport3D } from './components/Viewport3D';
import { InteractiveBuildingDesigner } from './components/InteractiveBuildingDesigner';
import { OrientationCompass2D } from './components/OrientationCompass2D';
import { GivoniPsychrometricChart } from './components/GivoniPsychrometricChart';
import { JuryBoardPrintModal } from './components/JuryBoardPrintModal';
import { ParametricMassingStudio } from './components/ParametricMassingStudio';
import {
  buildParametricMassing,
  DEFAULT_PARAMETRIC_CONFIG,
  ParametricArchetypeKey,
  ParametricMassingConfig,
} from './engine/parametricMassingEngine';
import { generateAiArchitecturalMassing } from './engine/aiMassingService';
import {
  computeHygroThermalAndOrientation,
  computeLiveMassingMetrics,
  computeSeasonalUtciAndAshrae55,
} from './engine/hygroThermalEngine';
import {
  findNearestOneBuildingStations,
  parseOneBuildingEpwOrZipFile,
} from './engine/epwAndOneBuildingEngine';
import {
  fetchOsmSurroundingBuildings,
  OsmBuildingFootprint,
} from './engine/osmNeighborsEngine';
import { ONEBUILDING_TURKIYE_INDEX_URL } from './data/oneBuildingStationsTR';
import {
  createSampleProjectFile,
  importArchitectProjectFile,
  Imported3DModelData,
  PlanUnderlayData,
  renderPdfProjectPage,
} from './engine/projectFileImporter';
import {
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Database,
  Download,
  Droplets,
  ExternalLink,
  FileUp,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Mountain,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Truck,
  Undo2,
  Wind,
  X,
} from 'lucide-react';

export type StudioDesignMode = 'auto' | 'upload' | 'custom_build';
export type ReportTabKey = 'overview' | 'studio3d' | 'climate' | 'soil' | 'ts825';

const REPORT_TABS: Array<{ key: ReportTabKey; code: string; label: string; shortLabel: string }> = [
  { key: 'overview', code: '01', label: 'Özet & Oryantasyon', shortLabel: 'Özet' },
  { key: 'studio3d', code: '02', label: '3D Kütle Stüdyosu', shortLabel: '3D Kütle' },
  { key: 'climate', code: '03', label: 'İklim, Nem & Givoni', shortLabel: 'İklim' },
  { key: 'soil', code: '04', label: 'Zemin & Yapısal Kütle', shortLabel: 'Zemin' },
  { key: 'ts825', code: '05', label: 'TS 825:2024 & Malzeme', shortLabel: 'TS 825' },
];

const DEFAULT_SITE: SiteParameters = {
  parcelWidthM: 68,
  parcelDepthM: 58,
  slopeDeg: 2,
  slopeAspect: 'Güney',
  maxTaks: 0.45,
  maxKaks: 1.8,
  setbackM: 5,
};

const EMPTY_NEIGHBORS: NeighborContextBlock[] = [];

const DEFAULT_AREA_BY_FUNCTION: Record<BuildingFunctionKey, number> = {
  villa: 340,
  kindergarten: 950,
  atelier: 1100,
  religious: 1250,
  agro: 1500,
  library: 2200,
  commercial: 2400,
  custom: 2500,
  residential: 2800,
  sports: 2800,
  hotel: 3000,
  public_gov: 3200,
  cultural: 3400,
  dormitory: 3600,
  education: 3800,
  office: 4200,
  transport: 4200,
  mixed: 4500,
  industrial: 4800,
  healthcare: 5200,
};

const PROMPT_PLACEHOLDER_DEFAULT =
  'Örn: Güneydoğuya 20 derece dönük rüzgar koridorlu 3 ayrık kütle · Güneye alçalan 2 paralel blok · Z+3 kat H planlı kütle · Pilotis üzerinde ince lineer prizma...';

const QUICK_EXAMPLES = [
  { label: 'Ankara Yenimahalle', query: 'Yenimahalle, Ankara' },
  { label: 'İstanbul Beşiktaş', query: 'Beşiktaş, İstanbul' },
  { label: 'İzmir Alsancak', query: 'Alsancak, İzmir' },
  { label: 'Diyarbakır Sur', query: 'Sur, Diyarbakır' },
  { label: 'Rize Merkez', query: 'Rize Merkez' },
  { label: 'Erzurum Yakutiye', query: 'Yakutiye, Erzurum' },
];

const SEASON_META: Array<{ key: SeasonKey; label: string }> = [
  { key: 'spring', label: 'İlkbahar' },
  { key: 'summer', label: 'Yaz' },
  { key: 'autumn', label: 'Sonbahar' },
  { key: 'winter', label: 'Kış' },
];

const ROOF_OPTIONS: Array<{ key: RoofTypeKey; label: string }> = [
  { key: 'flat_abstract', label: 'Yalın Soyut Kütle Üstü (0° Konsept Maket)' },
  { key: 'flat_terrace', label: 'Parapetli Düz Teras Üst Kesit' },
  { key: 'sawtooth', label: 'Testere Dişi Kuzey Işıklığı (Sawtooth)' },
  { key: 'mono_pitch', label: 'Tek Eğimli Üst Kesit (Mono-Pitch)' },
  { key: 'asymmetric_gable', label: 'Asimetrik Çift Eğimli Kesit' },
  { key: 'gable', label: 'Simetrik Beşik Kesit' },
  { key: 'butterfly', label: 'Kelebek (V-Kesit) Üst Form' },
  { key: 'louver_canopy', label: 'Güneş Kırıcı Kanopi / Pergola' },
  { key: 'flat_green', label: 'Yeşil Teras + Tepe Işık Feneri' },
  { key: 'barrel_vault', label: 'Tonoz / Kemer Üst Kesit' },
  { key: 'dome', label: 'Merkezi Kubbe Üst Hacmi' },
];

interface BlockHistorySnapshot {
  blocks: MassBlock[];
  selectedBlockId: string | null;
}

export const App: React.FC = () => {
  // Giriş Formu ve Tam Konum Kilidi Durumu
  const [locationText, setLocationText] = useState('');
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [lockedLocation, setLockedLocation] = useState<{
    lat: number;
    lng: number;
    shortTitle: string;
    displayAddress: string;
  } | null>(null);

  const [showMapSelector, setShowMapSelector] = useState(false);
  const [pickerCoord, setPickerCoord] = useState<{ lat: number; lng: number }>({
    lat: 39.9334,
    lng: 32.8597,
  });

  // Bina Türü, Alanı ve "Nasıl Bir Bina İstiyorsunuz?" Özelleştirme İsteği
  const [funcKey, setFuncKey] = useState<BuildingFunctionKey>('education');
  const [customFuncTitle, setCustomFuncTitle] = useState<string>('');
  const [targetAreaM2, setTargetAreaM2] = useState<number>(3800);
  const [userBuildingPrompt, setUserBuildingPrompt] = useState<string>('');

  // Canlı Analiz Durumu ve 5 Sekmeli Temiz Stüdyo Çalışma Alanı
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bundle, setBundle] = useState<VerifiedSiteBundle | null>(null);
  const [isSetupExpanded, setIsSetupExpanded] = useState(true);
  const [activeReportTab, setActiveReportTab] = useState<ReportTabKey>('overview');
  const [showJuryBoard, setShowJuryBoard] = useState(false);
  const [snapshot3DDataUrl, setSnapshot3DDataUrl] = useState<string | null>(null);

  const captureLive3DSnapshot = useCallback(() => {
    const canvas = document.getElementById('iklimform-3d-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl && dataUrl.length > 2000) {
        setSnapshot3DDataUrl(dataUrl);
      }
    } catch {
      // Canvas henüz çizilmediyse atla
    }
  }, []);

  const switchReportTab = useCallback(
    (tab: ReportTabKey) => {
      if (activeReportTab === 'studio3d' && tab !== 'studio3d') {
        captureLive3DSnapshot();
      }
      setActiveReportTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeReportTab, captureLive3DSnapshot]
  );

  const handleOpenJuryBoard = useCallback(() => {
    captureLive3DSnapshot();
    setShowJuryBoard(true);
  }, [captureLive3DSnapshot]);

  // 3D Simülasyon, Proje Dosyası Yükleme ve Kendi Binanı Tasarlama Durumu
  const [show3DStudio, setShow3DStudio] = useState(true);
  const [studioMode, setStudioMode] = useState<StudioDesignMode>('auto');
  const [planUnderlay, setPlanUnderlay] = useState<PlanUnderlayData | null>(null);
  const [imported3DModel, setImported3DModel] = useState<Imported3DModelData | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [season, setSeason] = useState<SeasonKey>('summer');
  const [solarHour, setSolarHour] = useState<number>(13.0);
  const [activeTypologyKey, setActiveTypologyKey] = useState<MassTypologyKey>('u_court');
  const [blocks, setBlocksRaw] = useState<MassBlock[]>([]);
  const [generatedCourtyardM2, setGeneratedCourtyardM2] = useState<number>(320);
  const [generatedOrientationDeg, setGeneratedOrientationDeg] = useState<number>(14);
  const [generatedSummaryTitle, setGeneratedSummaryTitle] = useState<string>(
    'Yalın Soyut Kütle Etüdü'
  );
  const [appliedPromptNotes, setAppliedPromptNotes] = useState<string[]>([]);
  const [parametricConfig, setParametricConfig] = useState<ParametricMassingConfig>(
    DEFAULT_PARAMETRIC_CONFIG
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiProviderLabel, setAiProviderLabel] = useState<string | null>(null);
  const [aiWarning, setAiWarning] = useState<string | null>(null);
  const [epwLoading, setEpwLoading] = useState(false);
  const [activeEpwBadge, setActiveEpwBadge] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [exportTrigger, setExportTrigger] = useState(0);
  const [osmBuildings, setOsmBuildings] = useState<OsmBuildingFootprint[]>([]);
  const [osmLoading, setOsmLoading] = useState(false);

  // Seçili parselin çevresindeki (135m yarıçap) gerçek OpenStreetMap binalarını arka planda çek
  useEffect(() => {
    if (!bundle) {
      setOsmBuildings([]);
      return;
    }
    let cancelled = false;
    setOsmLoading(true);
    fetchOsmSurroundingBuildings(
      bundle.cityProfile.lat,
      bundle.cityProfile.lng,
      DEFAULT_SITE.parcelWidthM,
      DEFAULT_SITE.parcelDepthM,
      115
    )
      .then((res) => {
        if (!cancelled) setOsmBuildings(res.buildings);
      })
      .catch(() => {
        if (!cancelled) setOsmBuildings([]);
      })
      .finally(() => {
        if (!cancelled) setOsmLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bundle?.cityProfile.lat, bundle?.cityProfile.lng]);

  // Tam Geri Al (Ctrl+Z / Undo) ve İleri Al (Ctrl+Y / Redo) Geçmiş Yığını
  const [undoStack, setUndoStack] = useState<BlockHistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<BlockHistorySnapshot[]>([]);
  const blocksRef = useRef<MassBlock[]>(blocks);
  blocksRef.current = blocks;
  const selectedBlockIdRef = useRef<string | null>(selectedBlockId);
  selectedBlockIdRef.current = selectedBlockId;
  const undoStackRef = useRef<BlockHistorySnapshot[]>(undoStack);
  undoStackRef.current = undoStack;
  const redoStackRef = useRef<BlockHistorySnapshot[]>(redoStack);
  redoStackRef.current = redoStack;
  const lastCoalesceTimeRef = useRef<number>(0);

  const cloneBlocks = (list: MassBlock[]): MassBlock[] => list.map((b) => ({ ...b }));

  const resetBlockHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    lastCoalesceTimeRef.current = 0;
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const replaceBlocksClean = useCallback(
    (nextBlocks: MassBlock[], nextSelectedId?: string | null) => {
      blocksRef.current = nextBlocks;
      const sel =
        nextSelectedId !== undefined ? nextSelectedId : (nextBlocks[0]?.id ?? null);
      selectedBlockIdRef.current = sel;
      setBlocksRaw(nextBlocks);
      setSelectedBlockId(sel);
      resetBlockHistory();
    },
    [resetBlockHistory]
  );

  const setBlocks: React.Dispatch<React.SetStateAction<MassBlock[]>> = useCallback((action) => {
    const prev = blocksRef.current;
    const next = typeof action === 'function' ? action(prev) : action;
    if (next === prev) return;

    const now = Date.now();
    const sameIds =
      prev.length === next.length && prev.every((b, idx) => b.id === next[idx]?.id);
    const shouldCoalesce =
      sameIds &&
      undoStackRef.current.length > 0 &&
      now - lastCoalesceTimeRef.current < 650;

    if (!shouldCoalesce) {
      const snap: BlockHistorySnapshot = {
        blocks: cloneBlocks(prev),
        selectedBlockId: selectedBlockIdRef.current,
      };
      const nextUndo = [...undoStackRef.current.slice(-49), snap];
      undoStackRef.current = nextUndo;
      setUndoStack(nextUndo);
    }
    lastCoalesceTimeRef.current = now;
    if (redoStackRef.current.length > 0) {
      redoStackRef.current = [];
      setRedoStack([]);
    }

    blocksRef.current = next;
    setBlocksRaw(next);
  }, []);

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const nextUndo = stack.slice(0, -1);
    const currentSnap: BlockHistorySnapshot = {
      blocks: cloneBlocks(blocksRef.current),
      selectedBlockId: selectedBlockIdRef.current,
    };
    const nextRedo = [...redoStackRef.current.slice(-49), currentSnap];

    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    lastCoalesceTimeRef.current = 0;

    const restoredBlocks = cloneBlocks(previous.blocks);
    const restoredSel =
      previous.selectedBlockId && restoredBlocks.some((b) => b.id === previous.selectedBlockId)
        ? previous.selectedBlockId
        : (restoredBlocks[0]?.id ?? null);

    blocksRef.current = restoredBlocks;
    selectedBlockIdRef.current = restoredSel;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setBlocksRaw(restoredBlocks);
    setSelectedBlockId(restoredSel);
  }, []);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const restored = stack[stack.length - 1];
    const nextRedo = stack.slice(0, -1);
    const currentSnap: BlockHistorySnapshot = {
      blocks: cloneBlocks(blocksRef.current),
      selectedBlockId: selectedBlockIdRef.current,
    };
    const nextUndo = [...undoStackRef.current.slice(-49), currentSnap];

    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    lastCoalesceTimeRef.current = 0;

    const restoredBlocks = cloneBlocks(restored.blocks);
    const restoredSel =
      restored.selectedBlockId && restoredBlocks.some((b) => b.id === restored.selectedBlockId)
        ? restored.selectedBlockId
        : (restoredBlocks[0]?.id ?? null);

    blocksRef.current = restoredBlocks;
    selectedBlockIdRef.current = restoredSel;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setBlocksRaw(restoredBlocks);
    setSelectedBlockId(restoredSel);
  }, []);

  // Klavyeden Ctrl+Z / Cmd+Z (Geri Al) ve Ctrl+Y / Ctrl+Shift+Z (İleri Al) Desteği
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el) {
        const tag = el.tagName;
        if (tag === 'TEXTAREA' || el.isContentEditable) return;
        if (tag === 'INPUT') {
          const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
          if (
            inputType !== 'range' &&
            inputType !== 'checkbox' &&
            inputType !== 'radio' &&
            inputType !== 'button'
          ) {
            return;
          }
        }
      }

      const key = e.key.toLowerCase();
      if (key === 'z') {
        if (e.shiftKey) {
          if (redoStackRef.current.length > 0) {
            e.preventDefault();
            handleRedo();
          }
        } else if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (key === 'y') {
        if (redoStackRef.current.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Canlı Konum Otomatik Tamamlama (Yanlış yan mahalleyi alma sorununu önler)
  useEffect(() => {
    const q = locationText.trim();
    if (
      q.length < 2 ||
      /^https?:\/\//i.test(q) ||
      (lockedLocation && lockedLocation.shortTitle === q)
    ) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      const list = await searchLocationSuggestions(q);
      setSuggestions(list);
    }, 260);

    return () => window.clearTimeout(timer);
  }, [locationText, lockedLocation]);

  // Yeni lokasyon, program türü veya hedef m² değiştiğinde parametrik/iklim başlangıç kütlesini güncelle
  useEffect(() => {
    if (!bundle || studioMode !== 'auto') return;
    const generated =
      userBuildingPrompt.trim().length > 0 && parametricConfig.archetype === 'auto_climate'
        ? buildRealisticArchitecturalMassing(
            funcKey,
            bundle.cityProfile,
            targetAreaM2,
            userBuildingPrompt
          )
        : buildParametricMassing(parametricConfig, bundle.cityProfile, funcKey, targetAreaM2);
    replaceBlocksClean(generated.blocks, generated.blocks[0]?.id ?? null);
    setGeneratedCourtyardM2(generated.courtyardAreaM2);
    setGeneratedOrientationDeg(generated.orientationDeg);
    setGeneratedSummaryTitle(generated.summaryTitle);
    setAppliedPromptNotes(generated.appliedNotes);
    setAiProviderLabel('Parametrik Kütle Stüdyosu');
    setAiWarning(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle, funcKey, targetAreaM2]);

  const handleParametricChange = useCallback(
    (nextCfg: ParametricMassingConfig) => {
      setParametricConfig(nextCfg);
      setStudioMode('auto');
      setAiWarning(null);
      setAiProviderLabel('Parametrik Kütle Stüdyosu');
      if (!bundle) return;
      const res = buildParametricMassing(nextCfg, bundle.cityProfile, funcKey, targetAreaM2);
      setBlocks(res.blocks);
      setSelectedBlockId(res.blocks[0]?.id ?? null);
      setGeneratedCourtyardM2(res.courtyardAreaM2);
      setGeneratedOrientationDeg(res.orientationDeg);
      setGeneratedSummaryTitle(res.summaryTitle);
      setAppliedPromptNotes(res.appliedNotes);
    },
    [bundle, funcKey, targetAreaM2, setBlocks]
  );

  const handleSubmitAiPrompt = useCallback(async () => {
    if (!bundle || userBuildingPrompt.trim().length < 2) return;
    setAiLoading(true);
    setAiWarning(null);
    setStudioMode('auto');
    try {
      const res = await generateAiArchitecturalMassing({
        prompt: userBuildingPrompt,
        funcKey,
        city: bundle.cityProfile,
        targetAreaM2,
        site: DEFAULT_SITE,
        prevailingWindLabel: bundle.climateEvidence.annualWindRose[0]?.name ?? 'KD (Poyraz)',
      });
      setBlocks(res.blocks);
      setSelectedBlockId(res.blocks[0]?.id ?? null);
      setGeneratedCourtyardM2(res.courtyardAreaM2);
      setGeneratedOrientationDeg(res.orientationDeg);
      setGeneratedSummaryTitle(res.summaryTitle);
      setAppliedPromptNotes(res.appliedNotes);
      setAiProviderLabel(res.providerLabel);
      setAiWarning(res.warningMessage ?? null);
    } finally {
      setAiLoading(false);
    }
  }, [bundle, userBuildingPrompt, funcKey, targetAreaM2, setBlocks]);

  const handleSelectFunction = (nextKey: BuildingFunctionKey) => {
    setFuncKey(nextKey);
    setTargetAreaM2(DEFAULT_AREA_BY_FUNCTION[nextKey] ?? 3000);
    if (studioMode !== 'upload') {
      setStudioMode('auto');
    }
  };

  // Climate.OneBuilding.Org (.EPW veya TMYx .ZIP) 8760 Saatlik Resmi İklim Dosyası Yükleyici
  const handleEpwFileUpload = async (file: File) => {
    setEpwLoading(true);
    setErrorMsg(null);
    setImportError(null);
    try {
      const parsed = await parseOneBuildingEpwOrZipFile(file);
      if (bundle) {
        // Seçili arsanın tam parsel topoğrafya & zemin verisini koruyup resmi EPW iklim/nem serisini uygula
        const mergedProfile = {
          ...parsed.cityProfile,
          lat: bundle.cityProfile.lat,
          lng: bundle.cityProfile.lng,
          elevationM: bundle.topography.elevationM,
          name: `${bundle.shortTitle} · ${parsed.stationName}`,
        };
        setBundle({
          ...bundle,
          cityProfile: mergedProfile,
          climateEvidence: parsed.climateEvidence,
        });
      } else {
        const rev = await reverseGeocodeCoordinates(parsed.lat, parsed.lng);
        const baseVerified = await fetchVerifiedSiteBundle(
          parsed.lat,
          parsed.lng,
          `${parsed.stationName} (${rev.shortTitle})`,
          rev.displayAddress
        );
        setPickerCoord({ lat: parsed.lat, lng: parsed.lng });
        setLockedLocation({
          lat: parsed.lat,
          lng: parsed.lng,
          shortTitle: rev.shortTitle,
          displayAddress: rev.displayAddress,
        });
        setLocationText(rev.shortTitle);
        setBundle({
          ...baseVerified,
          cityProfile: {
            ...parsed.cityProfile,
            lat: parsed.lat,
            lng: parsed.lng,
          },
          climateEvidence: parsed.climateEvidence,
        });
      }
      setActiveEpwBadge(
        `${parsed.stationName}${parsed.wmoCode ? ` (WMO #${parsed.wmoCode})` : ''} · ${parsed.hoursCount.toLocaleString('tr-TR')} Saatlik TMYx/EPW`
      );
      setIsSetupExpanded(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'EPW / OneBuilding ZIP dosyası okunamadı.'
      );
    } finally {
      setEpwLoading(false);
    }
  };

  const handleProjectFileDrop = async (file: File) => {
    if (file.name.toLowerCase().endsWith('.epw')) {
      await handleEpwFileUpload(file);
      return;
    }
    setImportLoading(true);
    setImportError(null);
    try {
      const res = await importArchitectProjectFile(file);
      setShow3DStudio(true);
      if (res.kind === 'underlay') {
        setPlanUnderlay(res.underlay);
        setStudioMode('upload');
        if (res.underlay.suggestedAreaM2) {
          setTargetAreaM2(res.underlay.suggestedAreaM2);
        }
        if (res.underlay.extractedDxfBlocks && res.underlay.extractedDxfBlocks.length > 0) {
          setBlocks(res.underlay.extractedDxfBlocks);
          setSelectedBlockId(res.underlay.extractedDxfBlocks[0]?.id ?? null);
        }
      } else if (res.kind === 'model3d') {
        setImported3DModel(res.model);
        setStudioMode('upload');
      } else if (res.kind === 'blocks_json') {
        setBlocks(res.blocks);
        setSelectedBlockId(res.blocks[0]?.id ?? null);
        setStudioMode('custom_build');
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Proje dosyası okunurken bir hata oluştu.'
      );
    } finally {
      setImportLoading(false);
    }
  };

  const handlePdfPageSwitch = async (nextPage: number) => {
    if (!planUnderlay || planUnderlay.fileKind !== 'pdf' || !planUnderlay.rawFile) return;
    setImportLoading(true);
    setImportError(null);
    try {
      const updated = await renderPdfProjectPage(planUnderlay.rawFile, nextPage);
      setPlanUnderlay({
        ...updated,
        widthM: planUnderlay.widthM,
        offsetX: planUnderlay.offsetX,
        offsetZ: planUnderlay.offsetZ,
        rotationDeg: planUnderlay.rotationDeg,
        opacity: planUnderlay.opacity,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'PDF sayfası değiştirilemedi.');
    } finally {
      setImportLoading(false);
    }
  };

  const [gpsLoading, setGpsLoading] = useState(false);

  const handleMapPinPick = async (lat: number, lng: number) => {
    const exactLat = Number(lat.toFixed(6));
    const exactLng = Number(lng.toFixed(6));
    setPickerCoord({ lat: exactLat, lng: exactLng });
    const rev = await reverseGeocodeCoordinates(exactLat, exactLng);
    setLockedLocation({
      lat: exactLat,
      lng: exactLng,
      shortTitle: rev.shortTitle,
      displayAddress: rev.displayAddress,
    });
    setLocationText(rev.shortTitle);
    setShowSuggestions(false);
  };

  const handleUseDeviceGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Cihazınız veya tarayıcınız GPS konum özelliğini desteklemiyor.');
      return;
    }
    setGpsLoading(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await handleMapPinPick(pos.coords.latitude, pos.coords.longitude);
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        setErrorMsg(
          'GPS konum izni alınamadı. Tarayıcınızdan konum izni verebilir veya uydu haritasından arsanıza dokunabilirsiniz.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const runFullAnalysis = async (
    customQuery?: string,
    directCoord?: { lat: number; lng: number; shortTitle?: string; displayAddress?: string }
  ) => {
    setLoading(true);
    setErrorMsg(null);
    setShowSuggestions(false);
    try {
      let resolved: {
        lat: number;
        lng: number;
        displayAddress: string;
        shortTitle: string;
      };

      if (directCoord) {
        if (directCoord.shortTitle && directCoord.displayAddress) {
          resolved = {
            lat: Number(directCoord.lat.toFixed(6)),
            lng: Number(directCoord.lng.toFixed(6)),
            shortTitle: directCoord.shortTitle,
            displayAddress: directCoord.displayAddress,
          };
        } else {
          resolved = await reverseGeocodeCoordinates(directCoord.lat, directCoord.lng);
        }
        setLocationText(resolved.shortTitle);
      } else if (!customQuery && lockedLocation) {
        // Kullanıcı açılan listeden veya haritadan tam nokta kilitlediyse ASLA yeniden metin araması yapıp kaydırma!
        resolved = {
          lat: lockedLocation.lat,
          lng: lockedLocation.lng,
          shortTitle: lockedLocation.shortTitle,
          displayAddress: lockedLocation.displayAddress,
        };
      } else {
        const q = (customQuery ?? locationText).trim();
        resolved = await resolveLocationInput(q);
      }

      setPickerCoord({ lat: resolved.lat, lng: resolved.lng });
      setLockedLocation({
        lat: resolved.lat,
        lng: resolved.lng,
        shortTitle: resolved.shortTitle,
        displayAddress: resolved.displayAddress,
      });

      const verified = await fetchVerifiedSiteBundle(
        resolved.lat,
        resolved.lng,
        resolved.shortTitle,
        resolved.displayAddress
      );

      setBundle(verified);
      setActiveEpwBadge(null);
      setIsSetupExpanded(false);

      const recs = generateTypologyRecommendations(
        verified.cityProfile,
        funcKey,
        targetAreaM2,
        DEFAULT_SITE
      );
      if (recs[0]) {
        setActiveTypologyKey(recs[0].key);
      }

      if (studioMode === 'auto' || blocks.length === 0) {
        const generated = buildRealisticArchitecturalMassing(
          funcKey,
          verified.cityProfile,
          targetAreaM2,
          userBuildingPrompt
        );
        if (studioMode !== 'custom_build') {
          replaceBlocksClean(generated.blocks, generated.blocks[0]?.id ?? null);
        }
        setGeneratedCourtyardM2(generated.courtyardAreaM2);
        setGeneratedOrientationDeg(generated.orientationDeg);
        setGeneratedSummaryTitle(generated.summaryTitle);
        setAppliedPromptNotes(generated.appliedNotes);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Analiz sırasında beklenmeyen bir hata oluştu.'
      );
    } finally {
      setLoading(false);
    }
  };

  // İklimsel kütle skorlaması (Bölüm 03 tablosu için)
  const recommendations = useMemo(() => {
    if (!bundle) return [];
    return generateTypologyRecommendations(
      bundle.cityProfile,
      funcKey,
      targetAreaM2,
      DEFAULT_SITE
    );
  }, [bundle, funcKey, targetAreaM2]);

  const preferLightweight = useMemo(() => {
    if (!bundle) return false;
    return bundle.soilAndMass.recommendedUnitMassKgM2.max <= 850;
  }, [bundle]);

  const evaluatedMaterials = useMemo(() => {
    if (!bundle) return [];
    return evaluateMaterialsForProject(bundle.cityProfile, funcKey, preferLightweight);
  }, [bundle, funcKey, preferLightweight]);

  const recommendedMaterialsMap = useMemo(
    () => getRecommendedMaterialSelection(evaluatedMaterials),
    [evaluatedMaterials]
  );

  const assemblySummary = useMemo(() => {
    if (!bundle || evaluatedMaterials.length === 0) return null;
    return calculateAssemblySummary(
      recommendedMaterialsMap,
      evaluatedMaterials,
      bundle.cityProfile,
      targetAreaM2
    );
  }, [bundle, evaluatedMaterials, recommendedMaterialsMap, targetAreaM2]);

  const handleDownloadMarkdown = () => {
    if (!bundle || recommendations.length === 0) return;
    const city = bundle.cityProfile;
    const sm = bundle.soilAndMass;
    const tp = bundle.topography;
    const ce = bundle.climateEvidence;
    const hygro = computeHygroThermalAndOrientation(city, ce.annualWindRose);
    const utciAll = computeSeasonalUtciAndAshrae55(city);
    const summerUtci = utciAll.find((u) => u.season === 'summer');
    const tsSpec = TS825_2024_LIMITS[city.ts825Zone] ?? TS825_2024_LIMITS[3];
    const liveM = computeLiveMassingMetrics(blocks);
    const nearestOb = findNearestOneBuildingStations(city.lat, city.lng, 1)[0];

    const minTotalTon = Math.round((sm.recommendedUnitMassKgM2.min * targetAreaM2) / 1000);
    const maxTotalTon = Math.round((sm.recommendedUnitMassKgM2.max * targetAreaM2) / 1000);

    const md = `# İKLİMFORM — İklimsel Konfor, Nem-Kütle, TS 825:2024 ve Yalın Kütle Oryantasyonu Etüt Raporu

## Konum ve Program Ölçeği
- **İncelenen Parsel Konumu:** ${bundle.displayAddress}
- **Tam Koordinatlar:** ${city.lat.toFixed(6)}°K, ${city.lng.toFixed(6)}°D (Rakım: ${tp.elevationM} m)
- **Fonksiyon Grubu & Program Alanı:** ${BUILDING_PROGRAMS[funcKey].title} — ${targetAreaM2.toLocaleString('tr-TR')} m²
${nearestOb ? `- **En Yakın Resmi Climate.OneBuilding.Org İstasyonu:** ${nearestOb.station.name} (WMO #${nearestOb.station.wmo}, ${nearestOb.distanceKm} km, ASHRAE 2025: ${nearestOb.station.ashraeZone}) — ${nearestOb.station.zipUrl}\n` : ''}${userBuildingPrompt.trim() ? `- **Kullanıcı Kütle/Oryantasyon Komutu:** ${userBuildingPrompt.trim()}\n` : ''}
## 1. İklim, Rüzgar Gülü, Givoni Psikrometrik Nem & Dış Mekan UTCI (${ce.periodLabel})
- **İklim Sınıfı:** ${city.koppenDesc} (Köppen: ${city.koppen}, **TS 825:2024 ${tsSpec.label}**)
- **Yıllık Hakim Rüzgar Yönleri:** ${ce.annualWindRose
      .slice(0, 3)
      .map((w) => `${w.name} (%${w.frequencyPct})`)
      .join(', ')}
- **Yaz Bağıl Nemi & Çiğ Noktası:** %${hygro.summerRhPct} RH · Çiğ Noktası ${hygro.summerDewPointC}°C · Mutlak Nem ${hygro.summerHumidityRatioGKg} g/kg · Gece-Gündüz ΔT ${hygro.summerDiurnalRangeC}°C
- **Kış Bağıl Nemi & Yoğuşma Riski:** %${hygro.winterRhPct} RH · Çiğ Noktası ${hygro.winterDewPointC}°C · Yoğuşma Riski: **${hygro.condensationRiskLabel}**
${summerUtci ? `- **Dış Mekan Yaz UTCI (Açık Güneş vs. Gölgeli Avlu):** Açık Alan **${summerUtci.sunExposedUtciC}°C** (${summerUtci.sunStressLabel}) → Gölgeli Avlu **${summerUtci.shadedUtciC}°C** (**-${summerUtci.shadeCoolingDeltaC}°C** gölgeleme kazancı) · ASHRAE 55 İç Konfor: ${summerUtci.ashrae55MinC}–${summerUtci.ashrae55MaxC}°C\n` : ''}- **Nem × Termal Kütle Stratejisi (Givoni):** ${hygro.thermalMassStrategyTitle} (Önerilen Faz Gecikmesi: ${hygro.recommendedTimeLagHours.min}–${hygro.recommendedTimeLagHours.max} saat)
- **Kütle Geçirgenliği / Kompaktlığı:** ${hygro.recommendedPorosityLabel}

## 2. TS 825:2024 (6 Bölgeli Standart) & nSEB Kabuk Sınırları
- **Bölge:** ${tsSpec.label} (${tsSpec.hddRangeLabel})
- **Sınır Değerler:** Duvar $U_D \\le ${tsSpec.uWallMax}$, Çatı $U_T \\le ${tsSpec.uRoofMax}$, Taban $U_t \\le ${tsSpec.uFloorMax}$, Pencere $U_p \\le ${tsSpec.uWindowMax}$ W/m²K · Cam Güneş Faktörü: ${tsSpec.solarFactorGLabel}
- **nSEB (Neredeyse Sıfır Enerjili Bina — 01.01.2025):** ${targetAreaM2 >= 2000 ? 'ZORUNLU (≥ 2.000 m² — Min. Enerji Sınıfı B ve ≥ %10 Yenilenebilir Enerji)' : 'İsteğe Bağlı (< 2.000 m²)'}

## 3. Yalın Kütle Oryantasyonu ve Geometrik Başlangıç Kararları
- **Önerilen Uzun Eksen Doğrultusu:** ${hygro.orientation.longAxisBearingLabel}
- **Önerilen Ana Cephe Yönelimi:** ${hygro.orientation.humanSummary}
- **Önerilen Kütle En/Boy Oranı:** ${hygro.orientation.recommendedAspectRatioLabel} (${hygro.orientation.targetSvRatioLabel})
- **Aktif Soyut Kütle Özeti:** ${generatedSummaryTitle} (${blocks.length} kütle, Taban: ${liveM.footprintM2} m², S/V: ${liveM.svRatio}, Aktif Cephe: ${(((180 - Math.round(generatedOrientationDeg)) % 360) + 360) % 360}°)

## 4. Topoğrafya, Zemin Yapısı ve Yapısal Kütle Sınırı
- **Arazi Eğimi ve Bakısı:** %${tp.slopePct} (${tp.slopeDeg}°) — ${tp.aspectLabel}
- **Jeolojik Birim & Zemin:** ${sm.geologicAgeTr} — ${sm.soilTypeTitle} (TBDY 2018 Ön Sınıf: ${sm.estimatedTbdyClass})
- **Önerilen Birim Yapısal Kütle:** ${sm.recommendedUnitMassKgM2.min}–${sm.recommendedUnitMassKgM2.max} kg/m² (${targetAreaM2} m² için toplam **${minTotalTon}–${maxTotalTon} ton**)
- **Önerilen Temel ve Taşıyıcı Sistem:** ${sm.recommendedFoundation} / ${sm.recommendedStructure}

## Doğrulanabilir Veri Kaynakları
1. Climate.OneBuilding.Org WMO Region 6 TUR_Turkiye TMYx Arşivi: ${ONEBUILDING_TURKIYE_INDEX_URL}
2. TS 825:2024 (1 Nisan 2025) Binalarda Isı Yalıtım Kuralları & Binalarda Enerji Performansı (nSEB) Yönetmeliği
3. ${ce.sourceName}
4. ${tp.sourceName}
5. ${sm.sources.join(' | ')}
`;

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iklimform_kutle_oryantasyon_raporu_${city.lat.toFixed(4)}_${city.lng.toFixed(4)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activePresets = FUNCTION_DESIGN_PRESETS[funcKey] ?? [];
  const promptPlaceholder = PROMPT_PLACEHOLDER_DEFAULT;
  const previewNearestStation = useMemo(() => {
    const c = lockedLocation ?? pickerCoord;
    return findNearestOneBuildingStations(c.lat, c.lng, 1)[0] ?? null;
  }, [lockedLocation, pickerCoord]);

  return (
    <div className="min-h-screen bg-[#F6F5F2] text-[#181816]">
      {/* ÜST KURUMSAL STÜDYO BARI */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 sm:py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 bg-[#181816] text-white flex items-center justify-center font-mono font-bold text-xs sm:text-sm shrink-0">
              İF
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base tracking-tight truncate">
                İKLİMFORM
              </div>
              <div className="text-[11px] sm:text-xs text-stone-500 truncate">
                Mimari Çevre Kontrolü, Psikrometrik Nem-Kütle & Erken Evre Oryantasyon Stüdyosu
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={ONEBUILDING_TURKIYE_INDEX_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FAF9F6] hover:bg-stone-100 border border-stone-300 text-[11px] font-semibold text-stone-800 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-[#C85A17]" />
              OneBuilding Türkiye (EPW)
              <ExternalLink className="w-3 h-3 text-stone-500" />
            </a>

            {bundle && (
              <>
                <button
                  type="button"
                  onClick={handleOpenJuryBoard}
                  className="px-2.5 sm:px-3 py-2 bg-[#C85A17] hover:bg-amber-800 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="A3 / A4 Jüri Sunum Paftası Önizle ve PDF Kaydet"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="sm:hidden">PDF</span>
                  <span className="hidden sm:inline">Jüri Paftası (PDF)</span>
                </button>
                <button
                  onClick={handleDownloadMarkdown}
                  className="px-2.5 sm:px-3 py-2 bg-[#181816] hover:bg-stone-800 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="sm:hidden">.MD</span>
                  <span className="hidden sm:inline">Etüt Raporu (.MD)</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        className={`max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 ${
          bundle ? 'pb-24 md:pb-12' : ''
        }`}
      >
        {/* =================================================================== */}
        {/* AKTİF PARSEL & PROGRAM ÖZET ŞERİDİ (Analiz sonrası tek satır temizlik) */}
        {/* =================================================================== */}
        {bundle && (
          <div className="bg-white border-2 border-[#181816] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-stone-500">
                <span className="font-bold text-[#15803D]">● AKTİF PARSEL</span>
                <span>
                  {bundle.cityProfile.lat.toFixed(5)}°K, {bundle.cityProfile.lng.toFixed(5)}°D
                </span>
                <span>Rakım {bundle.topography.elevationM} m</span>
                <span className="font-bold text-[#181816]">
                  TS 825:2024 · Bölge {bundle.cityProfile.ts825Zone}/6
                </span>
                {targetAreaM2 >= 2000 && (
                  <span className="font-bold text-[#C85A17]">nSEB Zorunlu (≥2.000 m²)</span>
                )}
              </div>
              <div className="text-sm sm:text-base font-bold text-[#181816] truncate">
                {bundle.shortTitle}{' '}
                <span className="font-normal text-stone-500 text-xs sm:text-sm">
                  —{' '}
                  {funcKey === 'custom' && customFuncTitle.trim()
                    ? customFuncTitle.trim()
                    : BUILDING_PROGRAMS[funcKey].title}{' '}
                  ({targetAreaM2.toLocaleString('tr-TR')} m²)
                </span>
              </div>
              {activeEpwBadge && (
                <div className="text-[11px] font-semibold text-[#166534]">
                  ✓ Resmi EPW Yüklü: {activeEpwBadge}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsSetupExpanded((v) => !v)}
              className="px-3 py-2 border border-stone-300 bg-[#FAF9F6] hover:bg-stone-100 text-xs font-bold text-[#181816] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5 text-[#C85A17]" />
              {isSetupExpanded ? 'Giriş Panelini Gizle' : 'Parseli / Programı Değiştir'}
              {isSetupExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}

        {/* =================================================================== */}
        {/* 1. AKADEMİK ÇERÇEVE VE MİMARİ YAKLAŞIM (Yalnızca ilk açılışta açık)  */}
        {/* =================================================================== */}
        {!bundle && (
        <section className="bg-white border border-stone-200 p-5 sm:p-8 space-y-5">
          <div className="space-y-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500">
              ERKEN EVRE MİMARİ TASARIM DESTEK SİSTEMİ · KONSEPT KÜTLE & ORYANTASYON
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#181816] leading-snug">
              Tasarımı Dikte Etmeden; İklim, Bağıl Nem, Rüzgar ve Zemin Verileriyle Yalın Kütle
              Oryantasyonu ve Başlangıç Kararları Üretir
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed max-w-4xl">
              Mimari proje sürecinde cephe, pencere veya üslup dayatmaz. Seçtiğiniz parselin{' '}
              <strong>Climate.OneBuilding.Org (WMO TMYx / EPW)</strong>, <strong>ECMWF ERA5</strong>{' '}
              ve <strong>Copernicus DEM</strong> verilerini çözümleyerek; kütlelerin hangi açıyla
              yönlenmesi gerektiğini, bağıl nem ve gece-gündüz sıcaklık farkına göre kütlelerin{' '}
              <strong>kompakt mı yoksa rüzgar geçirgen mi</strong> kurgulanacağını ve zeminin
              taşıyabileceği <strong>birim kütle sınırını (kg/m²)</strong> soyut 3D maket üzerinde
              gösterir.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-4 border-t border-stone-200 text-xs">
            <div className="space-y-1">
              <span className="font-mono text-xs font-bold text-[#181816]">
                01 · İKLİM & ONEBUILDING EPW
              </span>
              <p className="text-stone-600 leading-relaxed">
                Tam parsel koordinatını seçin veya doğrudan{' '}
                <code className="font-mono text-[11px]">climate.onebuilding.org</code> Türkiye
                arşivinden indirdiğiniz <strong>.EPW / .ZIP</strong> dosyasını yükleyin.
              </p>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-xs font-bold text-[#181816]">
                02 · NEM, TERMAL & YAPISAL KÜTLE
              </span>
              <p className="text-stone-600 leading-relaxed">
                Bağıl nem (%), çiğ noktası (°C), yoğuşma riski ve zemin sınıfına göre termal faz
                gecikmesi, kütle geçirgenliği ve <code className="font-mono">kg/m²</code> sınırını
                okuyun.
              </p>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-xs font-bold text-[#181816]">
                03 · SOYUT KÜTLE & ORYANTASYON
              </span>
              <p className="text-stone-600 leading-relaxed">
                Yalın prizmatik kütlelerin güneş/rüzgar oryantasyon açısını, <code className="font-mono">S/V</code>{' '}
                kompaktlık oranını ve gölge açıklıklarını 2D pusula ve 3D makette test edin.
              </p>
            </div>
          </div>
        </section>
        )}

        {/* =================================================================== */}
        {/* 2. HASSAS KONUM VE BİNA TASARIM GİRİŞ KUTUSU                         */}
        {/* =================================================================== */}
        {(!bundle || isSetupExpanded) && (
        <section
          id="bolum-konum"
          className="scroll-mt-16 bg-white border border-stone-200 p-4 sm:p-8 space-y-5"
        >
          <h2 className="text-base sm:text-lg font-bold text-[#181816]">
            Çalışacağınız Tam Arsayı ve İstediğiniz Binayı Belirleyin
          </h2>

          {/* Konum Satırı + Canlı Nokta Tamamlama */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-600">
              1. Tam Arsa Konumu (Mahalle/Sokak Yazıp Seçin, Uydu Haritasından Pinleyin veya Harita Linki Yapıştırın)
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runFullAnalysis();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={locationText}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setLocationText(e.target.value);
                    setLockedLocation(null);
                    setShowSuggestions(true);
                  }}
                  placeholder="Örn: Ragıp Tüzün Yenimahalle, Moda Kadıköy veya Google Maps Pin Linki..."
                  className="w-full pl-10 pr-3.5 py-3 bg-[#FAF9F6] border border-stone-300 text-sm focus:outline-none focus:bg-white focus:border-[#181816]"
                />

                {/* Canlı Tam Konum Önerileri (Yanlış Yeri Seçmeyi Önler) */}
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border-2 border-[#181816] shadow-lg z-30 max-h-64 overflow-y-auto divide-y divide-stone-100">
                    {suggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setLocationText(item.shortTitle);
                          setPickerCoord({ lat: item.lat, lng: item.lng });
                          setLockedLocation({
                            lat: item.lat,
                            lng: item.lng,
                            shortTitle: item.shortTitle,
                            displayAddress: item.displayAddress,
                          });
                          setSuggestions([]);
                          setShowSuggestions(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#FAF9F5] transition flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#181816] truncate">
                            {item.shortTitle}
                          </div>
                          <div className="text-[11px] text-stone-500 truncate">
                            {item.displayAddress}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 bg-stone-100 border border-stone-200 text-stone-700 block">
                            {item.categoryLabel}
                          </span>
                          <span className="font-mono text-[10px] text-stone-500">
                            {item.lat.toFixed(4)}°, {item.lng.toFixed(4)}°
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={handleUseDeviceGps}
                  className="px-3.5 py-3 border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {gpsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#C85A17]" />
                  ) : (
                    <LocateFixed className="w-4 h-4 text-[#C85A17]" />
                  )}
                  GPS Konumum
                </button>

                <button
                  type="button"
                  onClick={() => setShowMapSelector((v) => !v)}
                  className="px-3.5 py-3 border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <MapPin className="w-4 h-4 text-[#C85A17]" />
                  <span className="sm:hidden">{showMapSelector ? 'Kapat' : 'Harita Seç'}</span>
                  <span className="hidden sm:inline">
                    {showMapSelector ? 'Uydu Haritasını Kapat' : 'Uydu Haritasından Tam Arsa Seç'}
                  </span>
                </button>
              </div>
            </form>

            {/* Kilitlenen Tam Koordinat Teyit Satırı */}
            {lockedLocation && (
              <div className="bg-[#F2FBF5] border border-[#BBF7D0] px-3 py-2 text-xs text-[#166534] flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    <strong>Tam Konum Kilitlendi:</strong> {lockedLocation.shortTitle} (
                    <span className="font-mono">
                      {lockedLocation.lat.toFixed(5)}°K, {lockedLocation.lng.toFixed(5)}°D
                    </span>
                    )
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowMapSelector(true)}
                  className="underline font-semibold whitespace-nowrap"
                >
                  Uydu Görünümünde İncele / Pini Kaydır
                </button>
              </div>
            )}

            {/* Hızlı Örnek Konumlar */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs text-stone-500 mr-1">Hızlı dene:</span>
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setLockedLocation(null);
                    setLocationText(ex.query);
                    runFullAnalysis(ex.query);
                  }}
                  className="px-2.5 py-1 text-xs bg-[#F5F4F0] hover:bg-stone-200 text-stone-700 border border-stone-200 transition"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          {/* İnteraktif Uydu & Sokak Harita Seçici */}
          {showMapSelector && (
            <div className="space-y-2 pt-1">
              <SiteMapPicker
                lat={pickerCoord.lat}
                lng={pickerCoord.lng}
                defaultLayer="satellite"
                onPickCoordinate={handleMapPinPick}
              />
              <button
                type="button"
                onClick={() => {
                  setShowMapSelector(false);
                  runFullAnalysis(
                    undefined,
                    lockedLocation ?? { lat: pickerCoord.lat, lng: pickerCoord.lng }
                  );
                }}
                className="w-full py-2.5 bg-stone-800 hover:bg-black text-white text-xs font-semibold transition"
              >
                Seçilen Tam Parsel Noktasını ({pickerCoord.lat.toFixed(5)}°K,{' '}
                {pickerCoord.lng.toFixed(5)}°D) Analiz Et
              </button>
            </div>
          )}

          {/* Bina Fonksiyonu ve Metrekare */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-100">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5">
                2. Program Fonksiyonu (Yalnızca Mekan Oranı ve Ölçek Referansı İçin)
              </label>
              <select
                value={funcKey}
                onChange={(e) => handleSelectFunction(e.target.value as BuildingFunctionKey)}
                className="w-full bg-[#FAF9F6] border border-stone-300 px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:border-[#181816]"
              >
                {BUILDING_FUNCTION_GROUPS.map((grp) => (
                  <optgroup key={grp.category} label={grp.category}>
                    {grp.items.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {funcKey === 'custom' && (
                <input
                  type="text"
                  value={customFuncTitle}
                  onChange={(e) => setCustomFuncTitle(e.target.value)}
                  placeholder="Proje konunuzu yazın (Örn: Arkeopark Ziyaretçi Merkezi, İtfaiye Binası)..."
                  className="w-full bg-white border border-stone-400 px-3.5 py-2 text-sm focus:outline-none focus:border-[#181816]"
                />
              )}
            </div>

            <div>
              <label className="flex justify-between text-xs font-bold uppercase tracking-wider text-stone-600 mb-1.5">
                <span>Toplam İnşaat Alanı (m²)</span>
                <span className="font-mono text-[#181816]">
                  {targetAreaM2.toLocaleString('tr-TR')} m²
                </span>
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={180}
                  max={15000}
                  step={50}
                  value={targetAreaM2}
                  onChange={(e) => setTargetAreaM2(Number(e.target.value))}
                  className="flex-1"
                />
                <input
                  type="number"
                  min={120}
                  max={50000}
                  step={50}
                  value={targetAreaM2}
                  onChange={(e) =>
                    setTargetAreaM2(Math.max(120, Number(e.target.value) || 1000))
                  }
                  className="w-24 bg-[#FAF9F6] border border-stone-300 px-2.5 py-2 text-sm font-semibold text-right"
                />
              </div>
              <p className="text-[11px] text-stone-500 mt-1">
                Seçilen yapı türüne göre ortalama ölçek otomatik ayarlanır; dilediğiniz gibi
                değiştirebilirsiniz.
              </p>
            </div>
          </div>

          {/* 3. YALIN KÜTLE ŞEMASI VE ORYANTASYON KOMUTU (PROMPT) */}
          <div className="bg-[#FAF9F6] border border-stone-300 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[#181816] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#C85A17]" />
                3. Kütlesel Başlangıç Şeması ve Oryantasyon Komutu (İsteğe Bağlı — Soyut Kütle Üretir)
              </label>
              {userBuildingPrompt.trim() !== '' && (
                <button
                  type="button"
                  onClick={() => setUserBuildingPrompt('')}
                  className="text-[11px] text-stone-600 hover:text-stone-900 underline"
                >
                  İklim Otomatik Kütlesine Dön
                </button>
              )}
            </div>

            {activePresets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activePresets.map((preset) => {
                  const isActive = userBuildingPrompt.trim() === preset.promptText.trim();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setUserBuildingPrompt(preset.promptText)}
                      className={`px-2.5 py-1.5 text-xs font-semibold border transition ${
                        isActive
                          ? 'bg-[#181816] text-white border-[#181816]'
                          : 'bg-white text-stone-700 border-stone-300 hover:border-[#181816]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              value={userBuildingPrompt}
              onChange={(e) => setUserBuildingPrompt(e.target.value)}
              placeholder={promptPlaceholder}
              className="w-full bg-white border border-stone-300 px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none focus:border-[#181816]"
            />

            <p className="text-[11px] text-stone-600 leading-relaxed">
              Tüm harf ve geometrik kütle şemalarını (<em>M, W, E, F, C, L, U, H, T, Z, S, N, V, Y, X, A, K, O tipi; üçgen, hilal/yay, dairesel halka, köprülü portal, ziggurat, 3 paralel blok, 4 ayrık kütle, baza + kule</em>), kat kademesini (<em>Z+3 kat, güneye alçalan, kuzeyde 5 güneyde 2 kat, pilotis, 2 bodrum</em>) ve yönelimi (<em>güneydoğuya 20°, kuzey-güney eksen, rüzgara paralel, 28x12m</em>) doğrudan yazabilirsiniz.
            </p>
          </div>

          {/* 4. RESMİ CLIMATE.ONEBUILDING.ORG (TMYx / .EPW) ENTEGRASYONU & PROJE YÜKLEME */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="border border-stone-300 bg-[#FAF9F6] p-3.5 space-y-2">
              <div className="font-bold text-[#181816] flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-[#C85A17]" />
                  Resmi Climate.OneBuilding.Org (Türkiye TMYx / EPW)
                </span>
                <a
                  href={ONEBUILDING_TURKIYE_INDEX_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-semibold text-[#C85A17] underline inline-flex items-center gap-0.5 whitespace-nowrap"
                >
                  Türkiye İstasyon Arşivi <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              {activeEpwBadge ? (
                <div className="bg-[#F2FBF5] border border-[#BBF7D0] px-2.5 py-1.5 text-[#166534] font-semibold">
                  ✓ Aktif Yüklü EPW: {activeEpwBadge}
                </div>
              ) : (
                <p className="text-stone-600 leading-relaxed">
                  {previewNearestStation ? (
                    <>
                      En yakın resmi WMO istasyonu:{' '}
                      <strong>
                        {previewNearestStation.station.name} (WMO #{previewNearestStation.station.wmo})
                      </strong>{' '}
                      — ASHRAE {previewNearestStation.station.ashraeZone}. İsterseniz istasyonun{' '}
                      <a
                        href={previewNearestStation.station.zipUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline font-semibold text-[#181816]"
                      >
                        TMYx.2009-2023.zip
                      </a>{' '}
                      dosyasını indirip aşağıdan doğrudan simülasyona yükleyebilirsiniz.
                    </>
                  ) : (
                    'Climate.OneBuilding.Org üzerinden indirilen 8.760 saatlik .EPW veya TMYx .ZIP iklim arşivini doğrudan yükleyebilirsiniz.'
                  )}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label className="px-3 py-1.5 bg-[#181816] hover:bg-stone-800 text-white font-semibold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
                  <FileUp className="w-3.5 h-3.5" />
                  {epwLoading ? 'EPW Çözümleniyor...' : '.EPW veya OneBuilding .ZIP Yükle'}
                  <input
                    type="file"
                    accept=".epw,.zip"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleEpwFileUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleProjectFileDrop(f);
              }}
              className="border border-dashed border-stone-400 bg-white p-3.5 flex flex-col justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="font-bold text-[#181816] flex items-center gap-1.5">
                  <FileUp className="w-4 h-4 text-[#C85A17]" />
                  Vaziyet Paftası / CAD / 3D Kütle Dosyası veya Serbest Çizim
                </div>
                <div className="text-stone-600 leading-relaxed">
                  {planUnderlay
                    ? `✓ Yüklü Plan/Pafta: ${planUnderlay.fileName}`
                    : imported3DModel
                      ? `✓ Yüklü 3D Model: ${imported3DModel.fileName}`
                      : 'PDF vaziyet paftası (.pdf), AutoCAD (.dxf) veya Rhino/SketchUp 3D kütlesini (.obj, .glb, .stl) sürükleyebilir ya da kareli arsada kendiniz çizebilirsiniz.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 bg-[#FAF9F6] hover:bg-stone-100 border border-stone-300 font-semibold cursor-pointer whitespace-nowrap">
                  {importLoading ? 'Okunuyor...' : 'Pafta / CAD / 3D Seç'}
                  <input
                    type="file"
                    accept=".pdf,.dxf,.glb,.gltf,.obj,.fbx,.dae,.stl,.ply,.png,.jpg,.jpeg,.webp,.svg,.json,.epw"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleProjectFileDrop(f);
                      e.target.value = '';
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setStudioMode('custom_build')}
                  className={`px-3 py-1.5 border font-semibold whitespace-nowrap flex items-center gap-1 ${
                    studioMode === 'custom_build'
                      ? 'bg-[#181816] text-white border-[#181816]'
                      : 'bg-white hover:bg-stone-50 text-[#181816] border-stone-300'
                  }`}
                >
                  <PenTool className="w-3.5 h-3.5 text-[#C85A17]" /> Kendim Çizeceğim
                </button>
              </div>
            </div>
          </div>

          {(errorMsg || importError) && (
            <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-xs sm:text-sm">
              {errorMsg || importError}
            </div>
          )}

          {/* Ana Analiz Butonu */}
          <button
            type="button"
            disabled={loading}
            onClick={() => runFullAnalysis()}
            className="w-full py-3.5 bg-[#181816] hover:bg-stone-800 disabled:opacity-60 text-white text-sm font-bold transition flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Tam Arsa Koordinatı İçin Uydu, ERA5 İklim ve Zemin Verileri Sorgulanıyor...
              </>
            ) : (
              'Gerçek Verilerle Araziyi Analiz Et ve 3D Sahneyi Aç'
            )}
          </button>
        </section>
        )}

        {/* =================================================================== */}
        {/* 5 SEKMELİ STÜDYO ÇALIŞMA ALANI GEZİNTİ ÇUBUĞU (CBE Clima / Forma)   */}
        {/* =================================================================== */}
        {bundle && recommendations.length > 0 && assemblySummary && (
          <>
            <div
              role="tablist"
              aria-label="Analiz çalışma alanı sekmeleri"
              className="sticky top-[57px] sm:top-[61px] z-30 bg-[#F6F5F2]/95 backdrop-blur py-1 -mx-4 px-4 sm:mx-0 sm:px-0"
            >
              <div className="flex items-stretch overflow-x-auto bg-white border border-stone-300 divide-x divide-stone-200">
                {REPORT_TABS.map((tab) => {
                  const isActive = activeReportTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      role="tab"
                      type="button"
                      aria-selected={isActive}
                      onClick={() => switchReportTab(tab.key)}
                      className={`flex-1 min-w-[132px] px-3 py-2.5 text-left transition whitespace-nowrap ${
                        isActive
                          ? 'bg-[#181816] text-white'
                          : 'bg-white text-stone-700 hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] font-bold block ${
                          isActive ? 'text-[#F59E0B]' : 'text-stone-400'
                        }`}
                      >
                        {tab.code}
                      </span>
                      <span className="text-xs font-bold block mt-0.5">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <ReportSections
              activeReportTab={activeReportTab}
              onChangeReportTab={switchReportTab}
              bundle={bundle}
            funcKey={funcKey}
            customFuncTitle={customFuncTitle}
            targetAreaM2={targetAreaM2}
            studioMode={studioMode}
            setStudioMode={setStudioMode}
            planUnderlay={planUnderlay}
            setPlanUnderlay={setPlanUnderlay}
            imported3DModel={imported3DModel}
            setImported3DModel={setImported3DModel}
            importLoading={importLoading}
            importError={importError}
            onDropProjectFile={handleProjectFileDrop}
            onSwitchPdfPage={handlePdfPageSwitch}
            onResetToAutoBuilding={() => {
              setUserBuildingPrompt('');
              handleParametricChange({ ...DEFAULT_PARAMETRIC_CONFIG, archetype: 'auto_climate' });
            }}
            userBuildingPrompt={userBuildingPrompt}
            setUserBuildingPrompt={(val) => {
              setUserBuildingPrompt(val);
            }}
            parametricConfig={parametricConfig}
            onChangeParametricConfig={handleParametricChange}
            onSubmitAiPrompt={handleSubmitAiPrompt}
            aiLoading={aiLoading}
            aiProviderLabel={aiProviderLabel}
            aiWarning={aiWarning}
            appliedPromptNotes={appliedPromptNotes}
            generatedSummaryTitle={generatedSummaryTitle}
            generatedCourtyardM2={generatedCourtyardM2}
            generatedOrientationDeg={generatedOrientationDeg}
            setGeneratedOrientationDeg={setGeneratedOrientationDeg}
            activeEpwBadge={activeEpwBadge}
            epwLoading={epwLoading}
            onUploadEpwFile={handleEpwFileUpload}
            onRelocateExactPin={(lat, lng) => {
              runFullAnalysis(undefined, { lat, lng });
            }}
            recommendations={recommendations}
            activeTypologyKey={activeTypologyKey}
            onSelectTypology={(key) => {
              setActiveTypologyKey(key);
              const archMap: Record<MassTypologyKey, ParametricArchetypeKey> = {
                l_shield: 'l_shape',
                courtyard: 'courtyard',
                compact_prism: 'linear',
                staggered_pavilion: 'porous',
                linear_ew: 'linear',
                u_court: 'u_shape',
              };
              handleParametricChange({ ...parametricConfig, archetype: archMap[key] ?? 'u_shape' });
            }}
            blocks={blocks}
            setBlocks={setBlocks}
            selectedBlockId={selectedBlockId}
            setSelectedBlockId={setSelectedBlockId}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            evaluatedMaterials={evaluatedMaterials}
            recommendedMaterialsMap={recommendedMaterialsMap}
            assemblySummary={assemblySummary}
            show3DStudio={show3DStudio}
            setShow3DStudio={setShow3DStudio}
            season={season}
            setSeason={setSeason}
            solarHour={solarHour}
            setSolarHour={setSolarHour}
            exportTrigger={exportTrigger}
            setExportTrigger={setExportTrigger}
            osmBuildings={osmBuildings}
            osmLoading={osmLoading}
          />
          </>
        )}
      </main>

      {/* MOBİL HIZLI ERİŞİM ALT ÇUBUĞU (Telefonlar için 5 Sekme Tek Parmak Geçişi) */}
      {bundle && (
        <nav
          aria-label="Mobil hızlı bölüm menüsü"
          className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 backdrop-blur border-t border-stone-300 safe-bottom-pad"
        >
          <div className="grid grid-cols-5 divide-x divide-stone-200 text-[11px] font-bold text-[#181816]">
            {(
              [
                { key: 'overview', label: 'Özet', Icon: Compass },
                { key: 'studio3d', label: '3D Kütle', Icon: Box },
                { key: 'climate', label: 'İklim', Icon: Wind },
                { key: 'soil', label: 'Zemin', Icon: Mountain },
                { key: 'ts825', label: 'TS 825', Icon: ShieldCheck },
              ] as const
            ).map(({ key, label, Icon }) => {
              const isAct = activeReportTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => switchReportTab(key)}
                  className={`py-2.5 flex flex-col items-center justify-center gap-0.5 transition ${
                    isAct ? 'bg-[#181816] text-white' : 'bg-white text-[#181816] active:bg-stone-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isAct ? 'text-[#F59E0B]' : 'text-[#C85A17]'}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
      {/* A3 / A4 MİMARİ JÜRİ SUNUM PAFTASI (PDF / YAZDIRMA MODALI) */}
      {showJuryBoard && bundle && assemblySummary && (
        <JuryBoardPrintModal
          bundle={bundle}
          programTitle={
            funcKey === 'custom' && customFuncTitle.trim()
              ? customFuncTitle.trim()
              : BUILDING_PROGRAMS[funcKey].title
          }
          targetAreaM2={targetAreaM2}
          blocks={blocks}
          orientationDeg={generatedOrientationDeg}
          summaryTitle={generatedSummaryTitle}
          activeEpwBadge={activeEpwBadge}
          osmBuildingCount={osmBuildings.length}
          assemblySummary={assemblySummary}
          evaluatedMaterials={evaluatedMaterials}
          recommendedMaterialsMap={recommendedMaterialsMap}
          snapshot3DDataUrl={snapshot3DDataUrl}
          onClose={() => setShowJuryBoard(false)}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * ALT BİLEŞEN: DOĞRULANMIŞ MİMARİ ANALİZ RAPORU VE GERÇEKÇİ 3D STÜDYO
 * ========================================================================== */
interface ReportSectionsProps {
  activeReportTab: ReportTabKey;
  onChangeReportTab: (tab: ReportTabKey) => void;
  bundle: VerifiedSiteBundle;
  funcKey: BuildingFunctionKey;
  customFuncTitle: string;
  targetAreaM2: number;
  studioMode: StudioDesignMode;
  setStudioMode: (m: StudioDesignMode) => void;
  planUnderlay: PlanUnderlayData | null;
  setPlanUnderlay: React.Dispatch<React.SetStateAction<PlanUnderlayData | null>>;
  imported3DModel: Imported3DModelData | null;
  setImported3DModel: React.Dispatch<React.SetStateAction<Imported3DModelData | null>>;
  importLoading: boolean;
  importError: string | null;
  onDropProjectFile: (file: File) => void;
  onSwitchPdfPage: (page: number) => void;
  onResetToAutoBuilding: () => void;
  userBuildingPrompt: string;
  setUserBuildingPrompt: (v: string) => void;
  parametricConfig: ParametricMassingConfig;
  onChangeParametricConfig: (next: ParametricMassingConfig) => void;
  onSubmitAiPrompt: () => void;
  aiLoading: boolean;
  aiProviderLabel: string | null;
  aiWarning: string | null;
  appliedPromptNotes: string[];
  generatedSummaryTitle: string;
  generatedCourtyardM2: number;
  generatedOrientationDeg: number;
  setGeneratedOrientationDeg: (deg: number) => void;
  activeEpwBadge: string | null;
  epwLoading: boolean;
  onUploadEpwFile: (file: File) => void;
  onRelocateExactPin: (lat: number, lng: number) => void;
  recommendations: ReturnType<typeof generateTypologyRecommendations>;
  activeTypologyKey: MassTypologyKey;
  onSelectTypology: (k: MassTypologyKey) => void;
  blocks: MassBlock[];
  setBlocks: React.Dispatch<React.SetStateAction<MassBlock[]>>;
  selectedBlockId: string | null;
  setSelectedBlockId: (id: string | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  evaluatedMaterials: ReturnType<typeof evaluateMaterialsForProject>;
  recommendedMaterialsMap: Record<MaterialCategoryKey, string>;
  assemblySummary: NonNullable<ReturnType<typeof calculateAssemblySummary>>;
  show3DStudio: boolean;
  setShow3DStudio: (v: boolean) => void;
  season: SeasonKey;
  setSeason: (s: SeasonKey) => void;
  solarHour: number;
  setSolarHour: (h: number) => void;
  exportTrigger: number;
  setExportTrigger: React.Dispatch<React.SetStateAction<number>>;
  osmBuildings: OsmBuildingFootprint[];
  osmLoading: boolean;
}

const FACADE_SWATCHES: Array<{ label: string; hex: string; glazing?: MassBlock['glazingStyle'] }> = [
  { label: 'Doğal Kalker Taşı', hex: '#EAE3D2', glazing: 'punched' },
  { label: 'Pişmiş Toprak / Tuğla', hex: '#B65E45', glazing: 'punched' },
  { label: 'Doğal Yapısal Ahşap', hex: '#C19363', glazing: 'punched' },
  { label: 'Modern Beyaz Sıva', hex: '#F5F4F0', glazing: 'punched' },
  { label: 'Koyu Bazalt Taşı', hex: '#57534E', glazing: 'punched' },
  { label: 'Giydirme Cam Cephe', hex: '#CBD5E1', glazing: 'curtain_wall' },
  { label: 'Kemerli Anıtsal Taş', hex: '#E8E0CF', glazing: 'arched_classic' },
];

const ReportSections: React.FC<ReportSectionsProps> = ({
  activeReportTab,
  onChangeReportTab,
  bundle,
  funcKey,
  customFuncTitle,
  targetAreaM2,
  studioMode,
  setStudioMode,
  planUnderlay,
  setPlanUnderlay,
  imported3DModel,
  setImported3DModel,
  importLoading,
  importError,
  onDropProjectFile,
  onSwitchPdfPage,
  onResetToAutoBuilding,
  userBuildingPrompt,
  setUserBuildingPrompt,
  parametricConfig,
  onChangeParametricConfig,
  onSubmitAiPrompt,
  aiLoading,
  aiProviderLabel,
  aiWarning,
  appliedPromptNotes,
  generatedSummaryTitle,
  generatedCourtyardM2,
  generatedOrientationDeg,
  setGeneratedOrientationDeg,
  activeEpwBadge,
  epwLoading,
  onUploadEpwFile,
  onRelocateExactPin,
  recommendations,
  activeTypologyKey,
  onSelectTypology,
  blocks,
  setBlocks,
  selectedBlockId,
  setSelectedBlockId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  evaluatedMaterials,
  recommendedMaterialsMap,
  assemblySummary,
  show3DStudio,
  setShow3DStudio,
  season,
  setSeason,
  solarHour,
  setSolarHour,
  exportTrigger,
  setExportTrigger,
  osmBuildings,
  osmLoading,
}) => {
  const city = bundle.cityProfile;
  const tp = bundle.topography;
  const sm = bundle.soilAndMass;
  const ce = bundle.climateEvidence;
  const prog = BUILDING_PROGRAMS[funcKey];
  const displayProgTitle =
    funcKey === 'custom' && customFuncTitle.trim() ? customFuncTitle.trim() : prog.title;

  const [adjustedPin, setAdjustedPin] = useState<{ lat: number; lng: number } | null>(null);
  const [dropHover, setDropHover] = useState(false);

  useEffect(() => {
    setAdjustedPin(null);
  }, [city.lat, city.lng]);

  const [showFieldOverride, setShowFieldOverride] = useState(false);
  const [overrideSoilClass, setOverrideSoilClass] = useState<'AUTO' | 'ZB' | 'ZC' | 'ZD' | 'ZE'>(
    'AUTO'
  );
  const [overrideSlopePct, setOverrideSlopePct] = useState<string>('');

  const effectiveSoilClass =
    overrideSoilClass === 'AUTO' ? sm.estimatedTbdyClass : overrideSoilClass;
  const effectiveSlopePct =
    overrideSlopePct.trim() !== '' && !Number.isNaN(Number(overrideSlopePct))
      ? Math.max(0, Number(overrideSlopePct))
      : tp.slopePct;

  const effectiveMassCalc = useMemo(
    () =>
      computeSoilMassRecommendation(
        effectiveSoilClass,
        sm.seismicHazardLevel,
        sm.seismicCount100km,
        sm.maxHistoricalMag
      ),
    [effectiveSoilClass, sm.seismicHazardLevel, sm.seismicCount100km, sm.maxHistoricalMag]
  );

  const activeRec =
    recommendations.find((r) => r.key === activeTypologyKey) || recommendations[0];
  const currentBlocks = blocks;
  const activeBlock: MassBlock | null =
    currentBlocks.find((b) => b.id === selectedBlockId) || currentBlocks[0] || null;
  const fallbackRoofRefBlock = activeBlock ?? activeRec.blocks[0];

  const solarSum = getSeasonalSolarSummary(
    city.lat,
    season,
    city.seasons[season].directRadiationWm2,
    city.seasons[season].diffuseRadiationWm2
  );
  const summerShadow = calculateSolarPosition(city.lat, 172, 12).shadowMultiplier;
  const winterShadow = calculateSolarPosition(city.lat, 355, 12).shadowMultiplier;

  const optRoof = recommendOptimalRoofForBlock(fallbackRoofRefBlock, city, funcKey);
  const roofPerf = analyzeBlockRoofPerformance(fallbackRoofRefBlock, city);

  const minBuildingTons = Math.round(
    (effectiveMassCalc.recommendedUnitMassKgM2.min * targetAreaM2) / 1000
  );
  const maxBuildingTons = Math.round(
    (effectiveMassCalc.recommendedUnitMassKgM2.max * targetAreaM2) / 1000
  );
  const heavyBuildingTons = Math.round((sm.conventionalConcreteMassKgM2 * targetAreaM2) / 1000);
  const avgUnitMassKgM2 = Math.round(
    (effectiveMassCalc.recommendedUnitMassKgM2.min + effectiveMassCalc.recommendedUnitMassKgM2.max) /
      2
  );

  const activeWallColor =
    evaluatedMaterials.find((e) => e.material.id === recommendedMaterialsMap.envelope_wall)
      ?.material.colorHex ?? '#D6D3C9';
  const activeRoofColor =
    evaluatedMaterials.find((e) => e.material.id === recommendedMaterialsMap.roof_finish)
      ?.material.colorHex ?? '#334155';

  const hygro = useMemo(
    () => computeHygroThermalAndOrientation(city, ce.annualWindRose),
    [city, ce.annualWindRose]
  );
  const utciSeasonal = useMemo(() => computeSeasonalUtciAndAshrae55(city), [city]);
  const summerUtci = utciSeasonal.find((u) => u.season === 'summer');
  const liveMetrics = useMemo(() => computeLiveMassingMetrics(currentBlocks), [currentBlocks]);
  const nearestObStations = useMemo(
    () => findNearestOneBuildingStations(city.lat, city.lng, 3),
    [city.lat, city.lng]
  );

  const updateActiveBlock = (patch: Partial<MassBlock>) => {
    if (!activeBlock) return;
    setBlocks((prev) => prev.map((b) => (b.id === activeBlock.id ? { ...b, ...patch } : b)));
  };

  return (
    <div className="space-y-6">
      {/* ===================================================================== */}
      {/* SEKME 01: YÖNETİCİ ÖZETİ, 2D ORYANTASYON PUSULASI & UYDU HARİTASI     */}
      {/* ===================================================================== */}
      {activeReportTab === 'overview' && (
        <>
          <section className="bg-white border border-stone-200 p-4 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-stone-200 pb-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#15803D]">
                  <ShieldCheck className="w-4 h-4" /> Doğrulanmış Parsel, İklim, Nem-Kütle ve Oryantasyon Özeti
                </div>
                <h2 className="text-xl font-bold text-[#181816] mt-1">{bundle.shortTitle}</h2>
                <p className="text-xs text-stone-500 mt-0.5">{bundle.displayAddress}</p>
              </div>
              <div className="font-mono text-xs bg-[#F8F8F6] border border-stone-200 px-3 py-2 shrink-0">
                <div>Enlem: {city.lat.toFixed(5)}°K</div>
                <div>Boylam: {city.lng.toFixed(5)}°D</div>
                <div>Rakım: {tp.elevationM} m · Basınç: {hygro.barometricPressureHpa} hPa</div>
              </div>
            </div>

            {/* 4 Net Özet Gösterge Şeridi */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-[#FAF9F6] border border-stone-200 p-3">
                <span className="text-[10px] font-mono uppercase text-stone-500 block">
                  01 · Önerilen Ana Cephe
                </span>
                <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                  {hygro.orientation.mainFacadeAzimuthDeg}° Azimut
                </strong>
                <span className="text-[11px] text-stone-600 block mt-0.5">
                  {hygro.orientation.humanSummary}
                </span>
              </div>
              <div className="bg-[#FAF9F6] border border-stone-200 p-3">
                <span className="text-[10px] font-mono uppercase text-stone-500 block">
                  02 · Yaz UTCI Gölge Kazancı
                </span>
                <strong className="font-mono text-sm text-[#15803D] block mt-0.5">
                  {summerUtci ? `-${summerUtci.shadeCoolingDeltaC}°C UTCI` : `Yaz RH %${hygro.summerRhPct}`}
                </strong>
                <span className="text-[11px] text-stone-600 block mt-0.5">
                  {summerUtci
                    ? `Güneş ${summerUtci.sunExposedUtciC}°C → Avlu ${summerUtci.shadedUtciC}°C`
                    : `Çiğ Noktası ${hygro.summerDewPointC}°C`}
                </span>
              </div>
              <div className="bg-[#FAF9F6] border border-stone-200 p-3">
                <span className="text-[10px] font-mono uppercase text-stone-500 block">
                  03 · TS 825:2024 & nSEB
                </span>
                <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                  Bölge {city.ts825Zone}/6 · U_D ≤ {assemblySummary.ts825Spec.uWallMax}
                </strong>
                <span className="text-[11px] text-stone-600 block mt-0.5">
                  {assemblySummary.nsebMandatory
                    ? 'nSEB Zorunlu (Min. B + ≥%10 Yenilenebilir)'
                    : `Çatı U_T ≤ ${assemblySummary.ts825Spec.uRoofMax} W/m²K`}
                </span>
              </div>
              <div className="bg-[#FAF9F6] border border-stone-200 p-3">
                <span className="text-[10px] font-mono uppercase text-stone-500 block">
                  04 · Yapısal Kütle Sınırı
                </span>
                <strong className="font-mono text-sm text-[#C85A17] block mt-0.5">
                  {effectiveMassCalc.recommendedUnitMassKgM2.min}–{effectiveMassCalc.recommendedUnitMassKgM2.max} kg/m²
                </strong>
                <span className="text-[11px] text-stone-600 block mt-0.5">
                  TBDY 2018 {effectiveSoilClass} · Eğim %{effectiveSlopePct}
                </span>
              </div>
            </div>

            {/* Erken Evre Mimari Başlangıç Özeti (Tasarımı Dikte Etmeyen Kütlesel İlkeler) */}
            <div className="bg-[#FAF9F5] border border-stone-200 p-4 sm:p-5 space-y-2.5 text-sm leading-relaxed text-stone-800">
              <div className="font-bold text-[#181816]">
                Erken Tasarım Evresi İçin Veriye Dayalı Kütlesel Başlangıç Kararları
              </div>
              <p>
                <strong>01 · Kütle Oryantasyonu ve Eksen Doğrultusu:</strong> Güneş yörüngesi, öğleden
                sonra batı aşırı ısınması ve hakim rüzgar (
                <strong>
                  {ce.annualWindRose[0]?.name} %{ce.annualWindRose[0]?.frequencyPct}
                </strong>
                ) birlikte değerlendirildiğinde kütle uzun ekseni{' '}
                <strong>{hygro.orientation.longAxisBearingLabel}</strong> doğrultusuna oturtulmalı; ana
                cephe <strong>{hygro.orientation.humanSummary}</strong> yönüne bakmalıdır.
              </p>
              <p>
                <strong>02 · Psikrometrik Nem ve Termal Kütle / Geçirgenlik:</strong> Yaz bağıl nemi{' '}
                <strong>%{hygro.summerRhPct}</strong> (Çiğ noktası{' '}
                <strong>{hygro.summerDewPointC}°C</strong>, Gece-gündüz ΔT{' '}
                <strong>{hygro.summerDiurnalRangeC}°C</strong>) ve kış bağıl nemi{' '}
                <strong>%{hygro.winterRhPct}</strong> düzeyindedir. Bu higrotermal rejimde{' '}
                <strong>{hygro.thermalMassStrategyTitle}</strong> ve{' '}
                <strong>{hygro.recommendedPorosityLabel}</strong> başlangıç stratejisi önerilir.
              </p>
              <p>
                <strong>03 · Topografya ve Yapısal Kütle Sınırı (kg/m²):</strong> Parsel{' '}
                <strong>{tp.flatnessVerdict}</strong> karakterinde ve{' '}
                <strong>
                  {sm.soilTypeTitle} (TBDY 2018 {effectiveSoilClass})
                </strong>{' '}
                zemindedir. Sismik atalet kuvvetlerini sınırlamak için birim yapısal kütle{' '}
                <strong>
                  {effectiveMassCalc.recommendedUnitMassKgM2.min}–
                  {effectiveMassCalc.recommendedUnitMassKgM2.max} kg/m²
                </strong>{' '}
                ({targetAreaM2.toLocaleString('tr-TR')} m² ölçekte toplam{' '}
                <strong>
                  {minBuildingTons.toLocaleString('tr-TR')}–{maxBuildingTons.toLocaleString('tr-TR')} ton
                </strong>
                ) aralığında tutulmalıdır.
              </p>
              {nearestObStations[0] && (
                <p className="text-xs text-stone-600 pt-1.5 border-t border-stone-200">
                  <strong>04 · Resmi Meteoroloji Referansı (Climate.OneBuilding.Org):</strong> Parsele en
                  yakın uluslararası TMYx istasyonu{' '}
                  <strong>
                    {nearestObStations[0].station.name} (WMO #{nearestObStations[0].station.wmo},{' '}
                    {nearestObStations[0].distanceKm} km, ASHRAE {nearestObStations[0].station.ashraeZone})
                  </strong>{' '}
                  —{' '}
                  <a
                    href={nearestObStations[0].station.zipUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#C85A17] font-semibold underline"
                  >
                    TMYx.2009-2023.zip İndir
                  </a>
                  .
                </p>
              )}
            </div>

            {/* Hızlı Çalışma Alanı Geçiş Butonları */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChangeReportTab('studio3d')}
                className="px-3.5 py-2 bg-[#181816] hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Box className="w-3.5 h-3.5 text-[#F59E0B]" /> 02 · 3D Soyut Kütle Stüdyosunu Aç
              </button>
              <button
                type="button"
                onClick={() => onChangeReportTab('climate')}
                className="px-3.5 py-2 bg-[#FAF9F6] hover:bg-stone-100 border border-stone-300 text-[#181816] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Droplets className="w-3.5 h-3.5 text-sky-700" /> 03 · Givoni Psikrometrik & UTCI Analizi
              </button>
              <button
                type="button"
                onClick={() => onChangeReportTab('ts825')}
                className="px-3.5 py-2 bg-[#FAF9F6] hover:bg-stone-100 border border-stone-300 text-[#181816] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" /> 05 · TS 825:2024 (6 Bölge) & Malzeme
              </button>
            </div>
          </section>

          {/* 2D İNTERAKTİF ORYANTASYON VE RÜZGAR GÜLÜ PUSULASI (Vektörel .SVG İndirmeli) */}
          <OrientationCompass2D
            blocks={currentBlocks}
            currentRotationDeg={generatedOrientationDeg}
            onChangeRotationDeg={setGeneratedOrientationDeg}
            guidance={hygro.orientation}
            windRose={ce.annualWindRose}
            summerHumidityPct={hygro.summerRhPct}
            latitudeDeg={city.lat}
          />

          {/* Doğrulanmış Uydu Parsel Haritası */}
          <section className="bg-white border border-stone-200 p-4 sm:p-6 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[11px] font-bold text-stone-500">
                  PARSEL KONUM TEYİDİ · UYDU GÖRÜNÜMÜ
                </span>
                <h3 className="text-sm font-bold text-[#181816]">
                  Seçili Arsa Noktası (Yeni bir noktaya tıklayıp pini hassaslaştırabilirsiniz)
                </h3>
              </div>
              <span className="font-mono text-[11px] text-stone-500">
                {city.lat.toFixed(6)}°K, {city.lng.toFixed(6)}°D
              </span>
            </div>
            <SiteMapPicker
              lat={adjustedPin ? adjustedPin.lat : city.lat}
              lng={adjustedPin ? adjustedPin.lng : city.lng}
              interactivePick={true}
              defaultLayer="satellite"
              heightClass="h-64"
              onPickCoordinate={(lat, lng) => setAdjustedPin({ lat, lng })}
            />
            {adjustedPin && (
              <div className="bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-amber-950 font-medium">
                  Haritada yeni bir tam arsa noktası seçtiniz (
                  <strong className="font-mono">
                    {adjustedPin.lat.toFixed(5)}°K, {adjustedPin.lng.toFixed(5)}°D
                  </strong>
                  ).
                </span>
                <button
                  type="button"
                  onClick={() => onRelocateExactPin(adjustedPin.lat, adjustedPin.lng)}
                  className="px-3 py-1.5 bg-[#181816] hover:bg-stone-800 text-white font-bold transition whitespace-nowrap"
                >
                  Bu Tam Noktaya Göre Analizi Yenile
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {/* ===================================================================== */}
      {/* SEKME 02: SOYUT MİMARİ KÜTLE VE 3D ETÜT STÜDYOSU                      */}
      {/* ===================================================================== */}
      {activeReportTab === 'studio3d' && (
      <section id="bolum-3d" className="scroll-mt-16 bg-white border border-stone-200">
        <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-xs font-bold text-[#C85A17]">
              SEKME 02 · SOYUT MİMARİ KÜTLE VE ORYANTASYON STÜDYOSU
            </span>
            <h3 className="text-base sm:text-lg font-bold text-[#181816] mt-0.5">
              Yalın 3D Kütle Maketi, Parametrik & AI Şemalar, Pafta Altlığı ve Serbest Çizim
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs bg-[#FAF9F6] border border-stone-300 px-3 py-1.5">
            <span className="text-stone-600 font-semibold whitespace-nowrap">Kütle Oryantasyonu:</span>
            <input
              type="range"
              min={-90}
              max={90}
              step={1}
              value={generatedOrientationDeg}
              onChange={(e) => setGeneratedOrientationDeg(Number(e.target.value))}
              className="w-24 sm:w-32"
              aria-label="Kütle grubu oryantasyon açısı"
            />
            <strong className="font-mono text-[#C85A17] whitespace-nowrap">
              {(((180 - Math.round(generatedOrientationDeg)) % 360) + 360) % 360}°
            </strong>
          </div>
        </div>

        {(show3DStudio || true) && (
          <div className="p-3.5 sm:p-6 pt-4 space-y-4 sm:space-y-5">

            {/* 3 NET ETÜT MODU SEKMESİ */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStudioMode('auto')}
                className={`p-3 text-left border transition ${
                  studioMode === 'auto'
                    ? 'bg-[#181816] text-white border-[#181816]'
                    : 'bg-[#FAF9F6] text-[#181816] border-stone-300 hover:bg-stone-100'
                }`}
              >
                <div className="font-mono text-[11px] font-bold text-[#C85A17]">MOD 01</div>
                <div className="text-xs font-bold mt-0.5">Kütlesel Şema & Komut (Prompt)</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    studioMode === 'auto' ? 'text-stone-300' : 'text-stone-500'
                  }`}
                >
                  İklimsel soyut şemalar veya Türkçe kütle tarifi
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStudioMode('upload')}
                className={`p-3 text-left border transition ${
                  studioMode === 'upload'
                    ? 'bg-[#181816] text-white border-[#181816]'
                    : 'bg-[#FAF9F6] text-[#181816] border-stone-300 hover:bg-stone-100'
                }`}
              >
                <div className="font-mono text-[11px] font-bold text-[#C85A17]">MOD 02</div>
                <div className="text-xs font-bold mt-0.5">
                  Vaziyet Paftası / CAD / 3D Kütle Yükle
                </div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    studioMode === 'upload' ? 'text-stone-300' : 'text-stone-500'
                  }`}
                >
                  .PDF, .DXF, .OBJ, .GLB, .FBX, .STL, Görsel
                </div>
              </button>

              <button
                type="button"
                onClick={() => setStudioMode('custom_build')}
                className={`p-3 text-left border transition ${
                  studioMode === 'custom_build'
                    ? 'bg-[#181816] text-white border-[#181816]'
                    : 'bg-[#FAF9F6] text-[#181816] border-stone-300 hover:bg-stone-100'
                }`}
              >
                <div className="font-mono text-[11px] font-bold text-[#C85A17]">MOD 03</div>
                <div className="text-xs font-bold mt-0.5">
                  Kareli Arsada Serbest Soyut Kütle Çiz
                </div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    studioMode === 'custom_build' ? 'text-stone-300' : 'text-stone-500'
                  }`}
                >
                  2D vaziyet üzerinde kendi kütle kurgunuzu çizin
                </div>
              </button>
            </div>

            {/* MOD 01 PANELİ: HİBRİT GÖRSEL PARAMETRİK KÜTLE STÜDYOSU + GERÇEK GEMİNİ AI PROMPTU */}
            {studioMode === 'auto' && (
              <ParametricMassingStudio
                config={parametricConfig}
                onChangeConfig={onChangeParametricConfig}
                aiPromptText={userBuildingPrompt}
                onChangeAiPromptText={setUserBuildingPrompt}
                onSubmitAiPrompt={onSubmitAiPrompt}
                aiLoading={aiLoading}
                aiProviderLabel={aiProviderLabel}
                aiWarning={aiWarning}
                activeSummaryTitle={generatedSummaryTitle}
                appliedNotes={appliedPromptNotes}
                onResetToAuto={onResetToAutoBuilding}
              />
            )}

            {/* CANLI KÜTLESEL FİZİK METRİKLERİ ŞERİDİ (S/V, EN/BOY, TABAN, AZİMUT) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-white border border-stone-200 p-3 text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-stone-500 block">
                  Kütle Sayısı
                </span>
                <strong className="font-mono text-sm text-[#181816]">
                  {currentBlocks.length} Adet Hacim
                </strong>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-stone-500 block">
                  Taban / Toplam Alan
                </span>
                <strong className="font-mono text-sm text-[#181816]">
                  {liveMetrics.footprintM2} / {liveMetrics.totalFloorAreaM2.toLocaleString('tr-TR')} m²
                </strong>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-stone-500 block">
                  Kompaktlık (S/V)
                </span>
                <strong className="font-mono text-sm text-[#181816]">
                  {liveMetrics.svRatio} m⁻¹
                </strong>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-stone-500 block">
                  Ort. En / Boy Oranı
                </span>
                <strong className="font-mono text-sm text-[#181816]">
                  1 : {liveMetrics.avgAspectRatio}
                </strong>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <span className="text-[10px] uppercase tracking-wider text-stone-500 block">
                  Ana Cephe Yönelimi
                </span>
                <strong className="font-mono text-sm text-[#C85A17]">
                  {(((180 - Math.round(generatedOrientationDeg)) % 360) + 360) % 360}° Azimut
                </strong>
              </div>
            </div>

            {/* MOD 02 PANELİ: MİMARIN PROJESİNİ SÜRÜKLE-BIRAK (PDF / DXF / 3D / GÖRSEL) */}
            {studioMode === 'upload' && (
              <div className="bg-[#FAF9F6] border border-stone-300 p-4 space-y-4 text-xs">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropHover(true);
                  }}
                  onDragLeave={() => setDropHover(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropHover(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) onDropProjectFile(f);
                  }}
                  className={`border-2 border-dashed p-5 text-center transition ${
                    dropHover
                      ? 'border-[#C85A17] bg-amber-50/60'
                      : 'border-stone-400 bg-white hover:border-[#181816]'
                  }`}
                >
                  <FileUp className="w-7 h-7 text-[#C85A17] mx-auto mb-2" />
                  <div className="text-sm font-bold text-[#181816]">
                    {importLoading
                      ? 'Proje Dosyası Çözümleniyor ve 3D Araziye Oturtuluyor...'
                      : 'Mimarın Proje Dosyasını Buraya Sürükleyip Bırakın'}
                  </div>
                  <p className="text-stone-600 mt-1 max-w-xl mx-auto leading-relaxed">
                    <strong>Desteklenen Tüm Mimari Formatlar:</strong> Vaziyet / Kat Planı Paftası (
                    <strong>.PDF</strong>), AutoCAD Çizimi (<strong>.DXF</strong>), SketchUp / Revit
                    / Rhino / ArchiCAD / Blender 3D Modeli (
                    <strong>.OBJ, .GLB, .GLTF, .FBX, .DAE, .STL, .PLY</strong>), Plan Görseli (
                    <strong>.PNG, .JPG, .SVG</strong>) veya Kayıtlı Proje (<strong>.JSON</strong>)
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#181816] hover:bg-stone-800 text-white font-bold cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" /> Bilgisayardan Proje Dosyası Seç
                      <input
                        type="file"
                        accept=".pdf,.dxf,.glb,.gltf,.obj,.fbx,.dae,.stl,.ply,.png,.jpg,.jpeg,.webp,.svg,.json"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) onDropProjectFile(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-stone-200 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                    <span className="text-stone-500">Dosyanız yanınızda değilse örneklerle deneyin:</span>
                    <button
                      type="button"
                      onClick={() => onDropProjectFile(createSampleProjectFile('pdf'))}
                      className="px-2 py-1 bg-[#FAF9F6] hover:bg-stone-200 border border-stone-300 font-semibold"
                    >
                      Örnek PDF Pafta Yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => onDropProjectFile(createSampleProjectFile('dxf'))}
                      className="px-2 py-1 bg-[#FAF9F6] hover:bg-stone-200 border border-stone-300 font-semibold"
                    >
                      Örnek AutoCAD (.DXF) Yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => onDropProjectFile(createSampleProjectFile('obj'))}
                      className="px-2 py-1 bg-[#FAF9F6] hover:bg-stone-200 border border-stone-300 font-semibold"
                    >
                      Örnek 3D Maket (.OBJ) Yükle
                    </button>
                  </div>
                </div>

                {importError && (
                  <div className="bg-red-50 border border-red-200 text-red-800 px-3 py-2">
                    {importError}
                  </div>
                )}

                {/* Yüklenen 2D Plan Altlığı (PDF / DXF / Görsel) Ayarları */}
                {planUnderlay && (
                  <div className="bg-white border border-stone-300 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-[#15803D]">
                          ✓ 3D Arazi Zeminine Serilen Plan / Pafta
                        </span>
                        <div className="font-bold text-sm text-[#181816]">
                          {planUnderlay.fileName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {planUnderlay.fileKind === 'pdf' &&
                          (planUnderlay.pdfPageCount ?? 1) > 1 && (
                            <div className="flex items-center gap-1">
                              <span>Sayfa:</span>
                              <select
                                value={planUnderlay.pdfCurrentPage ?? 1}
                                onChange={(e) => onSwitchPdfPage(Number(e.target.value))}
                                className="bg-[#FAF9F6] border border-stone-300 px-2 py-1 font-bold"
                              >
                                {Array.from(
                                  { length: planUnderlay.pdfPageCount ?? 1 },
                                  (_, idx) => idx + 1
                                ).map((pg) => (
                                  <option key={pg} value={pg}>
                                    {pg} / {planUnderlay.pdfPageCount}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                        <button
                          type="button"
                          onClick={() => setPlanUnderlay(null)}
                          className="px-2 py-1 text-red-700 border border-stone-300 hover:bg-red-50 flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Planı Kaldır
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1 text-stone-700">
                      {planUnderlay.extractedSummary.map((line, i) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Planın Arsadaki Genişliği</span>
                          <strong>{planUnderlay.widthM} m</strong>
                        </label>
                        <input
                          type="range"
                          min={18}
                          max={100}
                          value={planUnderlay.widthM}
                          onChange={(e) =>
                            setPlanUnderlay((u) =>
                              u ? { ...u, widthM: Number(e.target.value) } : u
                            )
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Plan Yön Açısı</span>
                          <strong>{planUnderlay.rotationDeg}°</strong>
                        </label>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={planUnderlay.rotationDeg}
                          onChange={(e) =>
                            setPlanUnderlay((u) =>
                              u ? { ...u, rotationDeg: Number(e.target.value) } : u
                            )
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Plan Görünürlüğü</span>
                          <strong>%{Math.round(planUnderlay.opacity * 100)}</strong>
                        </label>
                        <input
                          type="range"
                          min={0.3}
                          max={1}
                          step={0.05}
                          value={planUnderlay.opacity}
                          onChange={(e) =>
                            setPlanUnderlay((u) =>
                              u ? { ...u, opacity: Number(e.target.value) } : u
                            )
                          }
                          className="w-full"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStudioMode('custom_build')}
                        className="px-3 py-2 bg-[#C85A17] hover:bg-amber-800 text-white font-bold flex items-center gap-1.5"
                      >
                        <PenTool className="w-3.5 h-3.5" /> Bu Planın Üzerinden 3D Kütleleri Çiz /
                        Düzenle
                      </button>

                      {planUnderlay.suggestedFloors && (
                        <button
                          type="button"
                          onClick={() => {
                            setBlocks((prev) =>
                              prev.map((b) => ({
                                ...b,
                                floors: planUnderlay.suggestedFloors ?? b.floors,
                              }))
                            );
                          }}
                          className="px-3 py-2 bg-white border border-stone-300 hover:border-[#181816] font-semibold"
                        >
                          Algılanan Kat Sayısını ({planUnderlay.suggestedFloors} Kat) 3D Binaya
                          Uygula
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Yüklenen 3D Mimari Model (.OBJ, .GLB, .FBX, .DAE, .STL) Ayarları */}
                {imported3DModel && (
                  <div className="bg-white border border-stone-300 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2">
                      <div>
                        <span className="text-[11px] font-bold uppercase text-[#15803D]">
                          ✓ 3D Araziye Yerleştirilen Mimar Modeli ({imported3DModel.formatLabel})
                        </span>
                        <div className="font-bold text-sm text-[#181816]">
                          {imported3DModel.fileName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setImported3DModel(null)}
                        className="px-2 py-1 text-red-700 border border-stone-300 hover:bg-red-50 flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" /> 3D Modeli Kaldır
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block mb-1 font-semibold">Çizim Birimi</label>
                        <select
                          value={String(imported3DModel.unitScale)}
                          onChange={(e) =>
                            setImported3DModel((m) =>
                              m ? { ...m, unitScale: Number(e.target.value) } : m
                            )
                          }
                          className="w-full bg-[#FAF9F6] border border-stone-300 px-2.5 py-1.5 font-semibold"
                        >
                          <option value="1">Metre (1 birim = 1m)</option>
                          <option value="0.01">Santimetre (cm → m)</option>
                          <option value="0.001">Milimetre (mm → m)</option>
                        </select>
                      </div>

                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Ek Ölçek Çarpanı</span>
                          <strong>×{imported3DModel.customMultiplier.toFixed(2)}</strong>
                        </label>
                        <input
                          type="range"
                          min={0.2}
                          max={4}
                          step={0.05}
                          value={imported3DModel.customMultiplier}
                          onChange={(e) =>
                            setImported3DModel((m) =>
                              m ? { ...m, customMultiplier: Number(e.target.value) } : m
                            )
                          }
                          className="w-full"
                        />
                      </div>

                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Yönelim Açısı</span>
                          <strong>{imported3DModel.rotationDeg}°</strong>
                        </label>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={5}
                          value={imported3DModel.rotationDeg}
                          onChange={(e) =>
                            setImported3DModel((m) =>
                              m ? { ...m, rotationDeg: Number(e.target.value) } : m
                            )
                          }
                          className="w-full"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={imported3DModel.flipYZ}
                          onChange={(e) =>
                            setImported3DModel((m) =>
                              m ? { ...m, flipYZ: e.target.checked } : m
                            )
                          }
                        />
                        Z-Yukarı Ekseni Çevir (AutoCAD / Rhino / Revit dikey düzeltme)
                      </label>

                      <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={imported3DModel.hideGeneratedBlocks}
                          onChange={(e) =>
                            setImported3DModel((m) =>
                              m ? { ...m, hideGeneratedBlocks: e.target.checked } : m
                            )
                          }
                        />
                        Yalnızca Kendi 3D Modelimi Göster (Öneri kütleleri gizle)
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MOD 03 PANELİ: PROJESİ OLMAYANLAR İÇİN KENDİ BİNANI KENDİN YAP */}
            {studioMode === 'custom_build' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#181816]">
                    Kuşbakışı Arsa Üzerinde Kendi Binanızı Çizin veya Taşıyın (Aşağıdaki 3D Modelde
                    Canlı Yükselir)
                  </span>
                  <button
                    type="button"
                    onClick={onResetToAutoBuilding}
                    className="text-stone-600 hover:text-[#181816] underline flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Otomatik {displayProgTitle} Önerisine Geri Dön
                  </button>
                </div>

                <InteractiveBuildingDesigner
                  site={DEFAULT_SITE}
                  blocks={currentBlocks}
                  setBlocks={setBlocks}
                  selectedBlockId={activeBlock?.id ?? null}
                  onSelectBlock={setSelectedBlockId}
                  planUnderlay={planUnderlay}
                  prevailingWindLabel={ce.annualWindRose[0]?.name ?? 'KD (Poyraz)'}
                  recommendedUnitMassAvgKgM2={avgUnitMassKgM2}
                  canUndo={canUndo}
                  canRedo={canRedo}
                  onUndo={onUndo}
                  onRedo={onRedo}
                />
              </div>
            )}

            {/* Mevsim, Saat ve Dışa Aktarma Kontrolleri (Mobil & Masaüstü Ergonomik) */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 bg-[#FAF9F6] border border-stone-200 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="grid grid-cols-4 sm:flex gap-1.5 w-full sm:w-auto">
                  {SEASON_META.map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setSeason(s.key)}
                      className={`px-1.5 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-semibold border text-center whitespace-nowrap ${
                        season === s.key
                          ? 'bg-[#181816] text-white border-[#181816]'
                          : 'bg-white text-stone-700 border-stone-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto pt-1 sm:pt-0 sm:pl-2">
                  <span className="shrink-0">Saat:</span>
                  <input
                    type="range"
                    min={6}
                    max={19}
                    step={0.25}
                    value={solarHour}
                    onChange={(e) => setSolarHour(Number(e.target.value))}
                    className="flex-1 sm:w-28"
                  />
                  <strong className="font-mono w-11 text-right shrink-0">
                    {Math.floor(solarHour)}:00
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  title="Son işlemi geri al (Ctrl+Z)"
                  className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 whitespace-nowrap ${
                    canUndo
                      ? 'bg-white text-[#181816] border-stone-300 hover:border-[#181816]'
                      : 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                  }`}
                >
                  <Undo2 className="w-3.5 h-3.5" /> Geri Al
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  title="Geri alınan işlemi ileri al (Ctrl+Y)"
                  className={`px-2.5 py-1.5 border font-semibold flex items-center gap-1 whitespace-nowrap ${
                    canRedo
                      ? 'bg-white text-[#181816] border-stone-300 hover:border-[#181816]'
                      : 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                  }`}
                >
                  <Redo2 className="w-3.5 h-3.5" /> İleri Al
                </button>
                <button
                  onClick={() => {
                    const baseTemplate: MassBlock = activeBlock ?? {
                      id: 'init',
                      label: 'Yeni Soyut Kütle',
                      role: 'primary_living',
                      x: 0,
                      z: 0,
                      yOffsetM: 0,
                      width: 18,
                      depth: 10.5,
                      floors: 3,
                      basementFloors: 0,
                      floorHeight: 3.4,
                      rotationDeg: 0,
                      roofType: 'flat_abstract',
                      roofPitchDeg: 0,
                      secondaryPitchDeg: 85,
                      overhangSouthM: 0,
                      sawtoothCount: 3,
                      skylightRatio: 0,
                      ridgeDirection: 'EW',
                      hasPvPanels: false,
                      glazingStyle: 'abstract_solid',
                      customWallHex: '#F2EFE9',
                      customRoofHex: '#E4E0D6',
                    };
                    const nextBlk: MassBlock = {
                      ...baseTemplate,
                      id: `ek_${Date.now().toString().slice(-4)}`,
                      label: `Soyut Kütle #${currentBlocks.length + 1}`,
                      x: (currentBlocks.length % 3) * 6 - 6,
                      z: (currentBlocks.length % 2) * 8,
                      yOffsetM: 0,
                      specialFeature: undefined,
                    };
                    setBlocks([...currentBlocks, nextBlk]);
                    setSelectedBlockId(nextBlk.id);
                  }}
                  className="px-3 py-1.5 bg-[#181816] text-white font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Yeni Kütle Ekle
                </button>
                <button
                  onClick={() => setExportTrigger((n) => n + 1)}
                  className="px-3 py-1.5 bg-white border border-stone-300 font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <Box className="w-3.5 h-3.5 text-[#C85A17]" /> 3D .OBJ İndir
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8">
                <Viewport3D
                  city={city}
                  season={season}
                  dayOfYear={SEASON_REPRESENTATIVE_DOY[season].doy}
                  solarHour={solarHour}
                  onChangeSolarHour={setSolarHour}
                  site={DEFAULT_SITE}
                  blocks={currentBlocks}
                  neighbors={EMPTY_NEIGHBORS}
                  osmBuildings={osmBuildings}
                  osmLoading={osmLoading}
                  selectedBlockId={activeBlock?.id ?? null}
                  onSelectBlock={(id) => {
                    if (id) setSelectedBlockId(id);
                  }}
                  globalOrientationDeg={generatedOrientationDeg}
                  recommendedOrientationDeg={hygro.orientation.recommendedRotationDeg}
                  courtyardAreaM2={generatedCourtyardM2}
                  activeMaterialWallColor={activeWallColor}
                  activeMaterialRoofColor={activeRoofColor}
                  exportTrigger={exportTrigger}
                  terrainGrid3x3M={tp.grid3x3M}
                  nativeSlopePct={tp.slopePct}
                  effectiveSlopePct={effectiveSlopePct}
                  soilClass={effectiveSoilClass}
                  planUnderlay={planUnderlay}
                  imported3DModel={imported3DModel}
                  onDropProjectFile={onDropProjectFile}
                />
              </div>

              {/* SAĞ PANEL: TAM KÜTLE, BOYUT, CEPHE, BALKON VE ÇATI DÜZENLEYİCİ */}
              <div className="lg:col-span-4 bg-[#FAF9F6] border border-stone-200 p-4 space-y-3 text-xs">
                {activeBlock ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm text-[#181816]">Seçili Bölüm & Bina Ayarı</strong>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onUndo}
                          disabled={!canUndo}
                          className={`flex items-center gap-1 ${
                            canUndo
                              ? 'text-[#181816] font-semibold hover:text-[#C85A17]'
                              : 'text-stone-400 cursor-not-allowed'
                          }`}
                          title="Son işlemi veya silinen kütleyi geri al (Ctrl+Z)"
                        >
                          <Undo2 className="w-3.5 h-3.5" /> Geri Al
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const dup: MassBlock = {
                              ...activeBlock,
                              id: `dup_${Date.now().toString().slice(-4)}`,
                              label: `${activeBlock.label} (Kopya)`,
                              x: Math.min(28, activeBlock.x + 6),
                              z: Math.min(24, activeBlock.z + 4),
                            };
                            setBlocks([...currentBlocks, dup]);
                            setSelectedBlockId(dup.id);
                          }}
                          className="text-stone-700 hover:text-[#181816] flex items-center gap-1"
                          title="Seçili bloğu çoğalt"
                        >
                          <Copy className="w-3.5 h-3.5" /> Çoğalt
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rem = currentBlocks.filter((b) => b.id !== activeBlock.id);
                            setBlocks(rem);
                            setSelectedBlockId(rem[0]?.id ?? null);
                          }}
                          className="text-red-600 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Sil
                        </button>
                      </div>
                    </div>

                    <select
                      value={activeBlock.id}
                      onChange={(e) => setSelectedBlockId(e.target.value)}
                      className="w-full bg-white border border-stone-300 px-2.5 py-2 font-semibold"
                    >
                      {currentBlocks.map((b, i) => (
                        <option key={b.id} value={b.id}>
                          {i + 1}. {b.label} ({b.width}×{b.depth}m · {b.floors} Kat
                          {(b.basementFloors ?? 0) > 0 ? ` + ${b.basementFloors} Bodrum` : ''})
                        </option>
                      ))}
                    </select>

                    <div>
                      <label className="block text-stone-600 mb-1">Bölüm / Blok Adı</label>
                      <input
                        type="text"
                        value={activeBlock.label}
                        onChange={(e) => updateActiveBlock({ label: e.target.value })}
                        className="w-full bg-white border border-stone-300 px-2.5 py-1.5 font-medium"
                      />
                    </div>

                    {/* Genişlik & Derinlik */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Genişlik</span>
                          <strong>{activeBlock.width}m</strong>
                        </label>
                        <input
                          type="range"
                          min={3}
                          max={48}
                          step={0.5}
                          value={activeBlock.width}
                          onChange={(e) => {
                            const w = Number(e.target.value);
                            updateActiveBlock({
                              width: w,
                              ridgeDirection: w >= activeBlock.depth ? 'EW' : 'NS',
                            });
                          }}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Derinlik</span>
                          <strong>{activeBlock.depth}m</strong>
                        </label>
                        <input
                          type="range"
                          min={3}
                          max={42}
                          step={0.5}
                          value={activeBlock.depth}
                          onChange={(e) => {
                            const d = Number(e.target.value);
                            updateActiveBlock({
                              depth: d,
                              ridgeDirection: activeBlock.width >= d ? 'EW' : 'NS',
                            });
                          }}
                          className="w-full"
                        />
                      </div>
                    </div>

                    {/* Kat Adedi, Bodrum Kat (Zemin Altı) & Kat Yüksekliği */}
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Kat Adedi</span>
                          <strong>{activeBlock.floors}</strong>
                        </label>
                        <input
                          type="range"
                          min={1}
                          max={12}
                          value={activeBlock.floors}
                          onChange={(e) => updateActiveBlock({ floors: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Bodrum Kat</span>
                          <strong className="text-[#C85A17]">
                            {activeBlock.basementFloors ?? 0}
                          </strong>
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={4}
                          step={1}
                          value={activeBlock.basementFloors ?? 0}
                          onChange={(e) =>
                            updateActiveBlock({ basementFloors: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Kat Yüks.</span>
                          <strong>{activeBlock.floorHeight.toFixed(1)}m</strong>
                        </label>
                        <input
                          type="range"
                          min={2.8}
                          max={14}
                          step={0.2}
                          value={activeBlock.floorHeight}
                          onChange={(e) =>
                            updateActiveBlock({ floorHeight: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                    </div>

                    {/* Konum X, Z, Y Kotu (Aşağı / Yukarı) ve Dönüş Açısı */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Konum X (Doğu/Batı)</span>
                          <strong>{activeBlock.x}m</strong>
                        </label>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={0.5}
                          value={activeBlock.x}
                          onChange={(e) => updateActiveBlock({ x: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Konum Z (Kuzey/Güney)</span>
                          <strong>{activeBlock.z}m</strong>
                        </label>
                        <input
                          type="range"
                          min={-26}
                          max={26}
                          step={0.5}
                          value={activeBlock.z}
                          onChange={(e) => updateActiveBlock({ z: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between items-center mb-1">
                          <span>Y Kotu (Aşağı/Yukarı)</span>
                          <span className="flex items-center gap-1">
                            {(activeBlock.yOffsetM ?? 0) !== 0 && (
                              <button
                                type="button"
                                onClick={() => updateActiveBlock({ yOffsetM: 0 })}
                                className="text-[10px] underline text-stone-500 hover:text-[#181816]"
                              >
                                Sıfırla
                              </button>
                            )}
                            <strong
                              className={
                                (activeBlock.yOffsetM ?? 0) < 0
                                  ? 'text-[#C85A17]'
                                  : (activeBlock.yOffsetM ?? 0) > 0
                                    ? 'text-sky-700'
                                    : ''
                              }
                            >
                              {(activeBlock.yOffsetM ?? 0) > 0
                                ? `+${activeBlock.yOffsetM}m`
                                : `${activeBlock.yOffsetM ?? 0}m`}
                            </strong>
                          </span>
                        </label>
                        <input
                          type="range"
                          min={-12}
                          max={18}
                          step={0.5}
                          value={activeBlock.yOffsetM ?? 0}
                          onChange={(e) => updateActiveBlock({ yOffsetM: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                      <div>
                        <label className="flex justify-between mb-1">
                          <span>Dönüş Açısı</span>
                          <strong>{activeBlock.rotationDeg}°</strong>
                        </label>
                        <input
                          type="range"
                          min={-90}
                          max={90}
                          step={5}
                          value={activeBlock.rotationDeg}
                          onChange={(e) =>
                            updateActiveBlock({ rotationDeg: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>
                    </div>

                    {((activeBlock.yOffsetM ?? 0) < 0 || (activeBlock.basementFloors ?? 0) > 0) && (
                      <div className="bg-amber-50/80 border border-amber-300 px-2.5 py-1.5 text-[11px] text-stone-800">
                        ✓ <strong>Zemin Altı Kesit Görünümü Aktif:</strong> Arazi yüzeyi yarı-saydam
                        açılarak zemin altı / bodrum katlar gösteriliyor.
                      </div>
                    )}

                    {/* Dış Cephe Malzemesi & Özel Eleman */}
                    <div className="grid grid-cols-1 gap-2 pt-1 border-t border-stone-200">
                      <div>
                        <label className="block text-stone-600 mb-1">Dış Cephe Görünümü</label>
                        <select
                          value={activeBlock.customWallHex ?? '#EAE3D2'}
                          onChange={(e) => {
                            const sw = FACADE_SWATCHES.find((s) => s.hex === e.target.value);
                            updateActiveBlock({
                              customWallHex: e.target.value,
                              glazingStyle: sw?.glazing ?? activeBlock.glazingStyle,
                            });
                          }}
                          className="w-full bg-white border border-stone-300 px-2.5 py-1.5 font-semibold"
                        >
                          {FACADE_SWATCHES.map((sw) => (
                            <option key={sw.hex} value={sw.hex}>
                              {sw.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-stone-600 mb-1">Özel Mimari Eleman</label>
                        <select
                          value={activeBlock.specialFeature ?? 'none'}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateActiveBlock({
                              specialFeature:
                                val === 'none'
                                  ? undefined
                                  : (val as MassBlock['specialFeature']),
                            });
                          }}
                          className="w-full bg-white border border-stone-300 px-2.5 py-1.5 font-semibold"
                        >
                          <option value="none">Standart Cephe</option>
                          <option value="pergola">Açık Kolonlu Ahşap Pergola Veranda</option>
                          <option value="balconies">Çıkma Balkonlar (Konut / Otel)</option>
                          <option value="entrance_canopy">Zemin Giriş Saçağı</option>
                          <option value="arcade">Kemerli Revak / Kolonad</option>
                          <option value="outdoor_pool">Açık Yüzme Havuzu</option>
                          <option value="sadirvan">Şadırvan (Avlu Pavyonu)</option>
                          <option value="minaret">Minare</option>
                        </select>
                      </div>
                    </div>

                    {/* Çatı / Üst Örtü Ayarları */}
                    <div className="pt-1 border-t border-stone-200 space-y-2">
                      <div>
                        <label className="block text-stone-600 mb-1">Çatı / Üst Örtü Tipi</label>
                        <select
                          value={activeBlock.roofType}
                          onChange={(e) =>
                            updateActiveBlock({ roofType: e.target.value as RoofTypeKey })
                          }
                          className="w-full bg-white border border-stone-300 px-2.5 py-1.5 font-semibold"
                        >
                          {ROOF_OPTIONS.map((ro) => (
                            <option key={ro.key} value={ro.key}>
                              {ro.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="flex justify-between mb-1">
                            <span>Çatı Açısı</span>
                            <strong>{activeBlock.roofPitchDeg}°</strong>
                          </label>
                          <input
                            type="range"
                            min={5}
                            max={45}
                            value={activeBlock.roofPitchDeg}
                            onChange={(e) =>
                              updateActiveBlock({ roofPitchDeg: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <label className="flex justify-between mb-1">
                            <span>Güney Saçak</span>
                            <strong>{activeBlock.overhangSouthM}m</strong>
                          </label>
                          <input
                            type="range"
                            min={0}
                            max={2.5}
                            step={0.1}
                            value={activeBlock.overhangSouthM}
                            onChange={(e) =>
                              updateActiveBlock({ overhangSouthM: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 pt-1 cursor-pointer font-medium text-stone-700">
                        <input
                          type="checkbox"
                          checked={activeBlock.hasPvPanels}
                          onChange={(e) => updateActiveBlock({ hasPvPanels: e.target.checked })}
                        />
                        Çatıya Güneş Enerjisi Paneli (PV) Yerleştir
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="py-8 text-center space-y-3 text-stone-600">
                    <div className="font-bold text-sm text-[#181816]">
                      Arsada Seçili Kütle Bulunmuyor
                    </div>
                    <p className="leading-relaxed">
                      Üstteki kareli arsa üzerinde fareyle sürükleyerek kendi binanızı çizebilir,
                      proje dosyası sürükleyebilir veya aşağıdaki butonla ilk bloğunuzu
                      ekleyebilirsiniz.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {canUndo && (
                        <button
                          type="button"
                          onClick={onUndo}
                          className="px-4 py-2 bg-white border-2 border-[#181816] text-[#181816] font-bold inline-flex items-center gap-1.5"
                        >
                          <Undo2 className="w-3.5 h-3.5" /> Silineni Geri Al (Ctrl+Z)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const first: MassBlock = {
                            id: `blk_${Date.now().toString().slice(-4)}`,
                            label: 'Ana Bina Bloğu',
                            role: 'primary_living',
                            x: 0,
                            z: 0,
                            yOffsetM: 0,
                            width: 18,
                            depth: 11,
                            floors: 3,
                            basementFloors: 0,
                            floorHeight: 3.3,
                            rotationDeg: 0,
                            roofType: 'gable',
                            roofPitchDeg: 22,
                            secondaryPitchDeg: 85,
                            overhangSouthM: 1.0,
                            sawtoothCount: 3,
                            skylightRatio: 0.25,
                            ridgeDirection: 'EW',
                            hasPvPanels: false,
                            glazingStyle: 'punched',
                            customWallHex: '#EAE3D2',
                            customRoofHex: '#475569',
                          };
                          setBlocks([first]);
                          setSelectedBlockId(first.id);
                        }}
                        className="px-4 py-2 bg-[#181816] text-white font-bold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" /> İlk Bina Bloğunu Ekle
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
      )}

      {/* ===================================================================== */}
      {/* SEKME 03: İKLİM, ONEBUILDING (TMYx/EPW), GİVONİ, UTCI & NEM-KÜTLE    */}
      {/* ===================================================================== */}
      {activeReportTab === 'climate' && (
      <section
        id="bolum-iklim"
        className="scroll-mt-16 bg-white border border-stone-200 p-4 sm:p-8 space-y-5 sm:space-y-6"
      >
        <div className="border-b border-stone-200 pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="font-mono text-xs font-bold text-[#C85A17]">
              SEKME 03 · İKLİM, GİVONİ PSİKROMETRİK DİYAGRAMI, UTCI & NEM-KÜTLE
            </span>
            <h3 className="text-lg font-bold text-[#181816] mt-0.5">
              Rüzgar Yönü, Bağıl Nem, Givoni Pasif Stratejileri ve Dış Mekan UTCI Konforu
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              Kaynak: {ce.sourceName} — {ce.periodLabel} ({ce.daysAnalyzed} gün)
            </p>
          </div>
          {activeEpwBadge && (
            <span className="px-2.5 py-1 bg-[#F2FBF5] border border-[#BBF7D0] text-[#166534] text-xs font-bold">
              ✓ {activeEpwBadge}
            </span>
          )}
        </div>

        {/* ETKİLEŞİMLİ GİVONİ PSİKROMETRİK SVG DİYAGRAMI + 4 MEVSİM DIŞ MEKAN UTCI & ASHRAE 55 */}
        <GivoniPsychrometricChart city={city} />

        {/* RESMİ CLIMATE.ONEBUILDING.ORG TÜRKİYE (TUR_TURKIYE) İSTASYON EŞLEŞMESİ */}
        <div className="bg-[#FAF9F6] border border-stone-300 p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[#181816] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#C85A17]" />
              <span>
                Resmi Climate.OneBuilding.Org (WMO Bölge 6 — Türkiye) En Yakın TMYx / EPW İstasyonları
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={ONEBUILDING_TURKIYE_INDEX_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[#C85A17] font-semibold underline inline-flex items-center gap-1"
              >
                climate.onebuilding.org/WMO_Region_6_Europe/TUR_Turkiye <ExternalLink className="w-3 h-3" />
              </a>
              <label className="px-2.5 py-1 bg-[#181816] hover:bg-stone-800 text-white font-semibold cursor-pointer inline-flex items-center gap-1">
                <FileUp className="w-3 h-3" />
                {epwLoading ? 'Okunuyor...' : '.EPW / .ZIP Yükle'}
                <input
                  type="file"
                  accept=".epw,.zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadEpwFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {nearestObStations.map((item, idx) => (
              <div
                key={item.station.wmo}
                className="bg-white border border-stone-200 p-3 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <strong className="text-[#181816] truncate">
                      {idx + 1}. {item.station.name}
                    </strong>
                    <span className="font-mono text-[11px] text-stone-500 shrink-0">
                      {item.distanceKm} km
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-stone-600 mt-0.5">
                    WMO #{item.station.wmo} · Rakım {item.station.elevationM}m · {item.station.period}
                  </div>
                  <div className="text-[11px] text-stone-600 mt-1">
                    ASHRAE 2025: <strong>{item.station.ashraeZone}</strong>
                  </div>
                  <div className="font-mono text-[11px] text-stone-500 mt-0.5">
                    %99 Isıtma: {item.station.heating99DbC}°C · %1 Soğutma: {item.station.cooling1DbC}°C
                  </div>
                </div>
                <a
                  href={item.station.zipUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 bg-[#FAF9F6] hover:bg-stone-200 border border-stone-300 font-semibold text-[#181816] inline-flex items-center justify-between"
                >
                  <span>TMYx (EPW/STAT/CLM) İndir</span>
                  <ExternalLink className="w-3 h-3 text-[#C85A17]" />
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* PSİKROMETRİK NEM, ÇİĞ NOKTASI VE NEM × TERMAL KÜTLE ANALİZİ */}
        <div className="border border-stone-200 bg-[#FAF9F6] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
            <div>
              <div className="font-bold text-sm text-[#181816] flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-sky-700" />
                {hygro.humidityRegimeTitle}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">
                Givoni Biyoklimatik Stratejisi: <strong>{hygro.thermalMassStrategyTitle}</strong>
              </div>
            </div>
            <span className="font-mono text-xs px-2.5 py-1 bg-white border border-stone-300 font-semibold">
              Faz Gecikmesi Hedefi: {hygro.recommendedTimeLagHours.min}–
              {hygro.recommendedTimeLagHours.max} saat
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-white border border-stone-200 p-3">
              <span className="text-stone-500 block">Yaz Bağıl Nemi & Çiğ Noktası</span>
              <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                %{hygro.summerRhPct} RH · {hygro.summerDewPointC}°C
              </strong>
              <span className="text-[11px] text-stone-500 block mt-0.5">
                Mutlak Nem: {hygro.summerHumidityRatioGKg} g/kg ({hygro.summerVaporPressureHpa} hPa)
              </span>
            </div>

            <div className="bg-white border border-stone-200 p-3">
              <span className="text-stone-500 block">Kış Bağıl Nemi & Çiğ Noktası</span>
              <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                %{hygro.winterRhPct} RH · {hygro.winterDewPointC}°C
              </strong>
              <span className="text-[11px] text-stone-500 block mt-0.5">
                Mutlak Nem: {hygro.winterHumidityRatioGKg} g/kg ({hygro.winterVaporPressureHpa} hPa)
              </span>
            </div>

            <div className="bg-white border border-stone-200 p-3">
              <span className="text-stone-500 block">Gece-Gündüz Sıcaklık Farkı</span>
              <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                Yaz ΔT: {hygro.summerDiurnalRangeC}°C
              </strong>
              <span className="text-[11px] text-stone-500 block mt-0.5">
                Kış ΔT: {hygro.winterDiurnalRangeC}°C
              </span>
            </div>

            <div className="bg-white border border-stone-200 p-3">
              <span className="text-stone-500 block">Yoğuşma & Kütle Geçirgenliği</span>
              <strong className="text-xs text-[#C85A17] block mt-0.5">
                {hygro.condensationRiskLabel}
              </strong>
              <span className="text-[11px] text-stone-600 block mt-0.5">
                {hygro.recommendedPorosityLabel}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-stone-700 leading-relaxed">
            {hygro.hygroMassRules.map((rule, idx) => (
              <div key={idx}>• {rule}</div>
            ))}
            <div className="text-stone-600 pt-1 border-t border-stone-200">
              <strong>Buhar Difüzyonu ve Yoğuşma Notu:</strong> {hygro.condensationNote}
            </div>
          </div>
        </div>

        {ce.liveNow && (
          <div className="bg-[#FAF9F5] border border-stone-300 px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-bold text-[#15803D] uppercase tracking-wider mr-2">
                ● Canlı Saha Gözlemi ({ce.liveNow.observedAt}):
              </span>
              <span>
                Şu an Rüzgar: <strong>{ce.liveNow.windDirectionName}</strong> (
                {ce.liveNow.windSpeedMs} m/s) · Hava: <strong>{ce.liveNow.tempC}°C</strong> (Nem %
                {ce.liveNow.humidityPct})
              </span>
            </div>
            {ce.liveNow.soilMoistureSurfaceM3M3 != null && (
              <div className="text-stone-600 font-mono">
                Canlı Toprak Nemi: <strong>{ce.liveNow.soilMoistureSurfaceM3M3.toFixed(3)} m³/m³</strong>
                {ce.liveNow.soilTempSurfaceC != null
                  ? ` · Toprak Sıcaklığı: ${ce.liveNow.soilTempSurfaceC}°C`
                  : ''}
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          <div className="text-sm font-bold text-[#181816] flex items-center gap-2">
            <Wind className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              Yıllık Gerçek Rüzgar Esme Yönleri ve Yüzdeleri (Maks. Hamle: {ce.maxWindGustKmh} km/sa)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ce.annualWindRose.slice(0, 6).map((w) => (
              <div
                key={w.code}
                className="bg-[#FAF9F6] border border-stone-200 px-3 py-2.5 flex items-center justify-between gap-2.5 text-xs"
              >
                <span className="font-semibold text-[#181816] w-32 sm:w-40 truncate shrink-0">
                  {w.name}
                </span>
                <div className="flex-1 h-2 bg-stone-200 overflow-hidden">
                  <div
                    className="h-full bg-sky-700"
                    style={{ width: `${Math.min(100, w.frequencyPct * 1.6)}%` }}
                  />
                </div>
                <span className="font-mono font-bold text-[#181816] w-9 text-right shrink-0">
                  %{w.frequencyPct}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Mobil Ekranlar İçin Kaydırmasız 4 Mevsim Kartları */}
        <div className="grid grid-cols-1 gap-2.5 sm:hidden text-xs">
          {SEASON_META.map((smItem) => {
            const st = city.seasons[smItem.key];
            const topW = ce.seasonalWindTop[smItem.key];
            return (
              <div key={smItem.key} className="border border-stone-200 bg-[#FAF9F6] p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-[#181816]">{smItem.label}</strong>
                  <span className="font-mono font-semibold text-[#181816]">
                    Ort. {st.avgTempC}°C ({st.minTempC}° / {st.maxTempC}°C)
                  </span>
                </div>
                <div className="text-stone-700">
                  Hakim Rüzgar: <strong>{topW[0]?.name} (%{topW[0]?.frequencyPct})</strong> ·{' '}
                  {st.windSpeedMs} m/s
                </div>
                <div className="text-stone-500">
                  Nem: %{st.humidityPct} · Yağış: {st.precipitationMm} mm
                </div>
              </div>
            );
          })}
        </div>

        {/* Tablet ve Masaüstü İçin 4 Mevsim Psikrometrik & Rüzgar Tablosu */}
        <div className="hidden sm:block overflow-x-auto border border-stone-200">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#FAF9F6] border-b border-stone-200 text-xs text-stone-600">
              <tr>
                <th className="py-2.5 px-3.5">Mevsim</th>
                <th className="py-2.5 px-3.5">Ort. Sıcaklık (Gece/Gündüz · ΔT)</th>
                <th className="py-2.5 px-3.5">Bağıl Nem · Çiğ Noktası · Mutlak Nem</th>
                <th className="py-2.5 px-3.5">Hakim Rüzgar Yönü & Hızı</th>
                <th className="py-2.5 px-3.5">Yağış</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {SEASON_META.map((smItem, sIdx) => {
                const st = city.seasons[smItem.key];
                const topW = ce.seasonalWindTop[smItem.key];
                const psy = hygro.seasonalPsychrometrics[sIdx];
                return (
                  <tr key={smItem.key}>
                    <td className="py-2.5 px-3.5 font-bold text-[#181816]">{smItem.label}</td>
                    <td className="py-2.5 px-3.5">
                      <strong>{st.avgTempC}°C</strong>{' '}
                      <span className="text-stone-500 text-xs">
                        ({st.minTempC}° / {st.maxTempC}°C · ΔT {psy?.diurnalRangeC}°C)
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-xs">
                      <strong>%{st.humidityPct}</strong> · Çiğ {psy?.dewPointC}°C ·{' '}
                      {psy?.humidityRatioGKg} g/kg
                    </td>
                    <td className="py-2.5 px-3.5">
                      <strong>
                        {topW[0]?.name} (%{topW[0]?.frequencyPct})
                      </strong>{' '}
                      <span className="text-stone-500 text-xs">· {st.windSpeedMs} m/s</span>
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-xs">{st.precipitationMm} mm</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FAF9F6] border border-stone-200 p-4 text-xs">
          <div>
            <span className="text-stone-500 block">Yaz Öğle Güneşi (21 Haziran)</span>
            <strong className="text-sm text-[#181816] flex items-center gap-1 mt-0.5">
              <Sun className="w-4 h-4 text-amber-600" /> {solarSum.summerNoonAltDeg}° Dik Açı
            </strong>
            <span className="text-stone-600 block mt-1">
              Gölge boyu bina yüksekliğinin <strong>{summerShadow.toFixed(2)} katıdır</strong>.
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Kış Öğle Güneşi (21 Aralık)</span>
            <strong className="text-sm text-[#181816] flex items-center gap-1 mt-0.5">
              <Sun className="w-4 h-4 text-[#C85A17]" /> {solarSum.winterNoonAltDeg}° Eğik Açı
            </strong>
            <span className="text-stone-600 block mt-1">
              Kışın gölge bina boyunun <strong>{winterShadow.toFixed(1)} katına</strong> uzar.
            </span>
          </div>
          <div>
            <span className="text-stone-500 block">Uç Değerler, Güneş & Çatı Rüzgar Yükü</span>
            <strong className="text-sm text-[#181816] block mt-0.5">
              {ce.recordMinTempC}°C / +{ce.recordMaxTempC}°C
            </strong>
            <span className="text-stone-600 block mt-1">
              Güneş: <strong>{ce.annualSolarKwhM2} kWh/m²</strong>
              {ce.nasaSolarKwhM2 ? ` (NASA Teyit: ${ce.nasaSolarKwhM2})` : ''}
              {ce.roofWindPressureKnM2 != null
                ? ` · Çatı Rüzgar Basıncı: ${ce.roofWindPressureKnM2} kN/m²`
                : ''}
            </span>
          </div>
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* SEKME 04: TOPOĞRAFYA, ZEMİN VE YAPISAL KÜTLE SINIRI                   */}
      {/* ===================================================================== */}
      {activeReportTab === 'soil' && (
      <section
        id="bolum-zemin"
        className="scroll-mt-16 bg-white border border-stone-200 p-4 sm:p-8 space-y-5 sm:space-y-6"
      >
        <div className="border-b border-stone-200 pb-3">
          <span className="font-mono text-xs font-bold text-[#C85A17]">
            SEKME 04 · TOPOĞRAFYA, TOPRAK YAPISI VE YAPISAL KÜTLE SINIRI
          </span>
          <h3 className="text-lg font-bold text-[#181816] mt-0.5">
            Arazi Düz mü, Eğimli mi? Toprak Yapısına Göre Nasıl Bina Yapılmalı?
          </h3>
          <p className="text-xs text-stone-500 mt-1">
            Kaynaklar: {tp.sourceName} · {sm.sources.slice(0, 3).join(' · ')}
          </p>
        </div>

        <TerrainSoil3DBlock
          topography={tp}
          effectiveSlopePct={effectiveSlopePct}
          soilClass={effectiveSoilClass}
          soilTitle={sm.soilTypeTitle}
          minFrostDepthCm={sm.minFrostDepthCm}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
          <div className="bg-[#FAF9F6] border border-stone-200 p-4 space-y-2.5">
            <div className="font-bold text-[#181816] flex items-center gap-2">
              <Mountain className="w-4 h-4 text-[#C85A17]" />
              13 Noktalı Uydu Topoğrafya, Eğim ve Drenaj Konumu
            </div>
            <div className="text-xs space-y-1 text-stone-700">
              <div>
                <strong>Merkez Rakım:</strong> {tp.elevationM} m (90m çevrede K:{' '}
                {tp.neighbors100m.northM}m, G: {tp.neighbors100m.southM}m, D:{' '}
                {tp.neighbors100m.eastM}m, B: {tp.neighbors100m.westM}m)
              </div>
              <div>
                <strong>Hesaplanan Eğim (Horn 3x3 CBS):</strong> %{effectiveSlopePct} (Uydu: %
                {tp.slopePct}, {tp.slopeDeg}°) — <strong>{tp.landformType}</strong>
              </div>
              <div>
                <strong>Yamaç Yönü (Bakı):</strong> {tp.aspectLabel}
              </div>
              <div>
                <strong>Su Drenaj Konumu (TPI {tp.tpiM > 0 ? `+${tp.tpiM}` : tp.tpiM}m):</strong>{' '}
                {tp.drainagePositionLabel}
              </div>
            </div>
            <p className="text-xs text-stone-600 pt-1 border-t border-stone-200 leading-relaxed">
              {tp.architecturalGuidance.join(' ')}
            </p>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200 p-4 space-y-2.5">
            <div className="font-bold text-[#181816] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#181816]" />
              Toprak / Derin Temel Nemi, Don Derinliği ve Sismik Kayıt
            </div>
            <div className="text-xs space-y-1 text-stone-700">
              <div>
                <strong>Jeolojik Birim:</strong> {sm.geologicAgeTr} ({sm.geologicUnitRaw})
              </div>
              <div>
                <strong>Zemin Karakteri:</strong> {sm.soilTypeTitle} (Aktif Sınıf:{' '}
                <strong>TBDY 2018 {effectiveSoilClass}</strong>)
              </div>
              <div>
                <strong>120 km Çevrede Gerçek Deprem & Yer İvmesi:</strong> M≥4.5 olan{' '}
                <strong>{sm.seismicCount100km} deprem</strong> (En büyük:{' '}
                <strong>M {sm.maxHistoricalMag || '<4.5'}</strong>
                {sm.nearestQuakeKm != null ? `, En yakın: ${sm.nearestQuakeKm} km` : ''} · Tahmini
                Kaya İvmesi: <strong>~{sm.estimatedPgaG}g</strong>)
              </div>
              <div>
                <strong>Temel Kotu (1.0–2.5m) Zemin & Don Verisi:</strong> Min. Don Derinliği{' '}
                <strong>{sm.minFrostDepthCm} cm</strong>
                {sm.annualFrostDays != null ? ` (${sm.annualFrostDays} donlu gün/yıl)` : ''}
                {sm.deepFoundationMoistureM3M3 != null
                  ? ` · Temel Nemi: ${sm.deepFoundationMoistureM3M3} m³/m³`
                  : ''}
                {sm.nasaRootWetnessPct != null
                  ? ` · NASA Zemin Doygunluğu: %${sm.nasaRootWetnessPct}`
                  : ''}
              </div>
            </div>
            <p className="text-xs text-stone-600 pt-1 border-t border-stone-200 leading-relaxed">
              {sm.soilDescription}
            </p>
          </div>
        </div>

        <div className="border border-stone-200 bg-white">
          <button
            type="button"
            onClick={() => setShowFieldOverride(!showFieldOverride)}
            className="w-full px-4 py-2.5 text-left text-xs font-semibold text-stone-700 hover:bg-stone-50 flex items-center justify-between"
          >
            <span>
              Elinizde parselin güncel Zemin Etüdü Raporu veya Belediye Plankote Eğimi var mı?
              (Saha Verisiyle Güncelle)
            </span>
            {showFieldOverride ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </button>

          {showFieldOverride && (
            <div className="p-4 border-t border-stone-200 bg-[#FAF9F6] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Sondajlı Zemin Etüdü Sınıfı (TBDY 2018)
                </label>
                <select
                  value={overrideSoilClass}
                  onChange={(e) =>
                    setOverrideSoilClass(e.target.value as 'AUTO' | 'ZB' | 'ZC' | 'ZD' | 'ZE')
                  }
                  className="w-full bg-white border border-stone-300 px-3 py-2 font-semibold"
                >
                  <option value="AUTO">
                    Otomatik Uydu/Jeoloji Tahmini ({sm.estimatedTbdyClass})
                  </option>
                  <option value="ZB">ZB — Az Ayrışmış Sağlam Kaya</option>
                  <option value="ZC">ZC — Çok Sıkı Kum/Çakıl veya Yumuşak Kaya</option>
                  <option value="ZD">ZD — Orta Sıkı Kum/Kil Tabakası</option>
                  <option value="ZE">ZE — Gevşek Kum / Yumuşak Alüvyon Kil</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Plankote Arazi Eğimi (% Olarak — Boşsa Uydu Verisi: %{tp.slopePct})
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step={0.5}
                  value={overrideSlopePct}
                  onChange={(e) => setOverrideSlopePct(e.target.value)}
                  placeholder={`Uydu ölçümü: %${tp.slopePct}`}
                  className="w-full bg-white border border-stone-300 px-3 py-2"
                />
              </div>
            </div>
          )}
        </div>

        <div className="bg-[#FAF9F5] border-l-4 border-[#181816] p-4 sm:p-5 space-y-3 text-xs sm:text-sm">
          <div className="font-bold text-[#181816]">
            Toprak ve Deprem Verisine Göre Önerilen Bina Kütlesi (Ağırlığı) ve Temel Sistemi
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-stone-200 p-3.5 text-xs">
            <div>
              <span className="text-stone-500 block">Önerilen Birim Bina Kütlesi</span>
              <strong className="text-base text-[#15803D]">
                {effectiveMassCalc.recommendedUnitMassKgM2.min} –{' '}
                {effectiveMassCalc.recommendedUnitMassKgM2.max} kg/m²
              </strong>
              <span className="text-stone-500 block mt-0.5">
                (Klasik ağır betonarme: ~{sm.conventionalConcreteMassKgM2} kg/m²)
              </span>
            </div>
            <div>
              <span className="text-stone-500 block">
                {targetAreaM2.toLocaleString('tr-TR')} m² Bina Toplam Kütlesi
              </span>
              <strong className="text-base text-[#181816]">
                {minBuildingTons.toLocaleString('tr-TR')} – {maxBuildingTons.toLocaleString('tr-TR')}{' '}
                ton
              </strong>
              <span className="text-stone-500 block mt-0.5">
                (Klasik ağır sistemde: ~{heavyBuildingTons.toLocaleString('tr-TR')} ton)
              </span>
            </div>
            <div>
              <span className="text-stone-500 block">Önerilen Temel Tipi</span>
              <strong className="text-xs text-[#181816] block mt-0.5 leading-snug">
                {effectiveMassCalc.recommendedFoundation}
              </strong>
            </div>
          </div>

          <div className="text-xs text-stone-700 space-y-1.5 leading-relaxed">
            <div>
              <strong>Önerilen Taşıyıcı Sistem:</strong> {effectiveMassCalc.recommendedStructure}
            </div>
            {effectiveMassCalc.buildingSoilRules.map((rule, idx) => (
              <div key={idx}>• {rule}</div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* SEKME 02 ALT: İKLİMSEL AVLU VE MEKAN PROGRAMI DAĞILIMI                */}
      {/* ===================================================================== */}
      {activeReportTab === 'studio3d' && (
      <section className="bg-white border border-stone-200 p-4 sm:p-8 space-y-5 sm:space-y-6">
        <div className="border-b border-stone-200 pb-3">
          <span className="font-mono text-xs font-bold text-[#C85A17]">
            BÖLÜM 03 · KÜTLE, AVLU VE MEKAN DAĞILIMI
          </span>
          <h3 className="text-lg font-bold text-[#181816] mt-0.5">
            {displayProgTitle} ({targetAreaM2.toLocaleString('tr-TR')} m²) İçin İklimsel Avlu ve
            Mekan Programı
          </h3>
        </div>

        <div className="bg-[#FAF9F6] border border-stone-300 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-[#15803D]">İKLİMSEL YERLEŞİM PRENSİBİ</span>
              <h4 className="text-lg font-bold text-[#181816]">{activeRec.name}</h4>
            </div>
            <div className="text-sm font-bold text-[#181816]">
              İklim Uyum Skoru: %{activeRec.totalScore} · Avlu/Açık Alan: {generatedCourtyardM2} m²
            </div>
          </div>

          <div className="space-y-1 text-xs sm:text-sm text-stone-700 leading-relaxed">
            {activeRec.rationale.map((r, i) => (
              <p key={i}>• {r}</p>
            ))}
          </div>

          <div className="pt-2 flex flex-wrap gap-1.5">
            {recommendations.slice(0, 4).map((r, idx) => (
              <button
                key={r.key}
                onClick={() => onSelectTypology(r.key)}
                className={`px-3 py-1.5 text-xs font-semibold border transition ${
                  r.key === activeTypologyKey
                    ? 'bg-[#181816] text-white border-[#181816]'
                    : 'bg-white text-stone-700 border-stone-300 hover:border-[#181816]'
                }`}
              >
                {idx + 1}. {r.name} (%{r.totalScore})
              </button>
            ))}
          </div>
        </div>

        {/* Mobil Ekranlar İçin Kaydırmasız Oda/Mekan Kartları */}
        <div className="grid grid-cols-1 gap-2.5 sm:hidden text-xs">
          {prog.spaces.map((sp) => (
            <div key={sp.id} className="border border-stone-200 bg-[#FAF9F6] p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[#181816]">{sp.name}</strong>
                <span className="font-mono font-bold text-[#181816] shrink-0">
                  {Math.round((targetAreaM2 * sp.ratioPct) / 100).toLocaleString('tr-TR')} m²
                </span>
              </div>
              <div className="font-semibold text-[#C85A17]">Yön: {sp.preferredOrientation}</div>
              <p className="text-stone-600 leading-relaxed">{sp.notes}</p>
            </div>
          ))}
        </div>

        {/* Tablet ve Masaüstü İçin Mekan Tablosu */}
        <div className="hidden sm:block overflow-x-auto border border-stone-200">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#FAF9F6] border-b border-stone-200 text-xs text-stone-600">
              <tr>
                <th className="py-2.5 px-3.5">Mekan / Oda Grubu</th>
                <th className="py-2.5 px-3.5">Alan (m²)</th>
                <th className="py-2.5 px-3.5">Bakması Gereken Yön</th>
                <th className="py-2.5 px-3.5">Gerekçe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {prog.spaces.map((sp) => (
                <tr key={sp.id}>
                  <td className="py-2.5 px-3.5 font-semibold text-[#181816]">{sp.name}</td>
                  <td className="py-2.5 px-3.5 font-mono font-semibold whitespace-nowrap">
                    {Math.round((targetAreaM2 * sp.ratioPct) / 100).toLocaleString('tr-TR')} m²
                  </td>
                  <td className="py-2.5 px-3.5 font-semibold text-[#C85A17] whitespace-nowrap">
                    {sp.preferredOrientation}
                  </td>
                  <td className="py-2.5 px-3.5 text-xs text-stone-600">{sp.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* SEKME 05: TS 825:2024 (6 BÖLGE) + nSEB + ÇATI & YEREL MALZEMELER      */}
      {/* ===================================================================== */}
      {activeReportTab === 'ts825' && (
      <section className="bg-white border border-stone-200 p-4 sm:p-8 space-y-6">
        <div className="border-b border-stone-200 pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="font-mono text-xs font-bold text-[#C85A17]">
              SEKME 05 · TS 825:2024 (6 İKLİM BÖLGESİ), nSEB VE YEREL MALZEME MATRİSİ
            </span>
            <h3 className="text-lg font-bold text-[#181816] mt-0.5">
              Güncel TS 825:2024 Kabuk Sınır Değerleri, Üst Örtü Açısı ve Düşük Karbonlu Yerel Malzemeler
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              Yürürlük: 1 Nisan 2025 (TS 825:2024 — 6 İklim Bölgesi & Zorunlu Soğutma Hesabı TS EN ISO 52016-1) · Aktif Parsel:{' '}
              <strong>{assemblySummary.ts825Spec.label}</strong> ({city.heatingDegreeDays} HDD)
            </p>
          </div>
          <span
            className={`font-mono text-xs px-2.5 py-1 border font-bold ${
              assemblySummary.passesTs825 && assemblySummary.passesTs825Roof
                ? 'bg-[#F2FBF5] border-[#BBF7D0] text-[#166534]'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            {assemblySummary.passesTs825 && assemblySummary.passesTs825Roof
              ? `✓ TS 825:2024 Bölge ${city.ts825Zone} Uyumlu`
              : `⚠ Bölge ${city.ts825Zone} Ek Yalıtım Gerekli`}
          </span>
        </div>

        {/* TS 825:2024 4 ANA KABUK SINIRI + ÖNERİLEN YALITIM KALINLIĞI */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-[#FAF9F6] border border-stone-200 p-3.5 space-y-1">
            <span className="font-mono text-[10px] uppercase text-stone-500 block">
              01 · Dış Duvar Sınırı (U_D)
            </span>
            <strong className="font-mono text-base text-[#181816] block">
              ≤ {assemblySummary.ts825Spec.uWallMax.toFixed(2)} W/m²K
            </strong>
            <div className="text-[11px] text-stone-600">
              Hesaplanan Kesit: <strong className="font-mono">{assemblySummary.wallUValueWm2K} W/m²K</strong>
            </div>
            <div className="text-[11px] font-semibold text-[#15803D]">
              Min. Yalıtım: ~{assemblySummary.recommendedInsulationThicknessCm} cm
            </div>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200 p-3.5 space-y-1">
            <span className="font-mono text-[10px] uppercase text-stone-500 block">
              02 · Çatı / Tavan Sınırı (U_T)
            </span>
            <strong className="font-mono text-base text-[#181816] block">
              ≤ {assemblySummary.ts825Spec.uRoofMax.toFixed(2)} W/m²K
            </strong>
            <div className="text-[11px] text-stone-600">
              Hesaplanan Çatı: <strong className="font-mono">{assemblySummary.roofUValueWm2K} W/m²K</strong>
            </div>
            <div className="text-[11px] font-semibold text-[#15803D]">
              Min. Çatı Yalıtımı: ~{assemblySummary.recommendedRoofInsulationCm} cm
            </div>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200 p-3.5 space-y-1">
            <span className="font-mono text-[10px] uppercase text-stone-500 block">
              03 · Taban & Pencere (U_t / U_p)
            </span>
            <strong className="font-mono text-base text-[#181816] block">
              U_t ≤ {assemblySummary.ts825Spec.uFloorMax.toFixed(2)} · U_p ≤{' '}
              {assemblySummary.ts825Spec.uWindowMax.toFixed(2)}
            </strong>
            <div className="text-[11px] text-stone-600">
              ≥%60 Camlı Cephede: <strong className="font-mono">U_p ≤ {assemblySummary.ts825Spec.highGlazingUWindowMax.toFixed(2)}</strong>
            </div>
            <div className="text-[11px] text-[#C85A17] font-semibold">
              {assemblySummary.ts825Spec.solarFactorGLabel}
            </div>
          </div>

          <div className="bg-[#FAF9F6] border border-stone-200 p-3.5 space-y-1">
            <span className="font-mono text-[10px] uppercase text-stone-500 block">
              04 · nSEB & Gömülü Karbon
            </span>
            <strong
              className={`font-mono text-sm block ${
                assemblySummary.nsebMandatory ? 'text-[#C85A17]' : 'text-[#15803D]'
              }`}
            >
              {assemblySummary.nsebMandatory
                ? 'nSEB ZORUNLU (≥2.000 m²)'
                : 'nSEB İsteğe Bağlı (<2.000 m²)'}
            </strong>
            <div className="text-[11px] text-stone-600">
              {assemblySummary.nsebMandatory
                ? 'Min. Enerji Sınıfı B + ≥%10 Yenilenebilir (PV / Isı Pompası)'
                : 'B sınıfı & yenilenebilir entegrasyon tavsiye edilir'}
            </div>
            <div className="text-[11px] font-semibold text-[#181816]">
              Yerel Malzeme Karbon Tasarrufu: %{Math.max(0, assemblySummary.carbonSavedPct)} (
              {assemblySummary.totalProjectCarbonTons.toLocaleString('tr-TR')} tCO₂e)
            </div>
          </div>
        </div>

        {/* TS 825:2024 RESMİ 6 BÖLGE KARŞILAŞTIRMA TABLOSU */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#181816]">
            TS 825:2024 Resmi 6 İklim Bölgesi Sınır Değer Tablosu (Aktif Parsel Vurgulanmıştır)
          </div>
          <div className="overflow-x-auto border border-stone-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] border-b border-stone-200 text-stone-600 font-mono">
                <tr>
                  <th className="py-2 px-3">Bölge</th>
                  <th className="py-2 px-3">HDD Aralığı</th>
                  <th className="py-2 px-3">Duvar U_D</th>
                  <th className="py-2 px-3">Çatı U_T</th>
                  <th className="py-2 px-3">Taban U_t</th>
                  <th className="py-2 px-3">Pencere U_p</th>
                  <th className="py-2 px-3">Cam Güneş Faktörü (g)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {([1, 2, 3, 4, 5, 6] as Ts825Zone2024[]).map((z) => {
                  const spec = TS825_2024_LIMITS[z];
                  const isCurrent = city.ts825Zone === z;
                  return (
                    <tr
                      key={z}
                      className={
                        isCurrent ? 'bg-[#181816] text-white font-semibold' : 'bg-white text-stone-700'
                      }
                    >
                      <td className="py-2 px-3 whitespace-nowrap font-mono">
                        {isCurrent ? `▶ Bölge ${z}` : `Bölge ${z}`}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-mono">{spec.hddRangeLabel}</td>
                      <td className="py-2 px-3 font-mono">{spec.uWallMax.toFixed(2)}</td>
                      <td className="py-2 px-3 font-mono">{spec.uRoofMax.toFixed(2)}</td>
                      <td className="py-2 px-3 font-mono">{spec.uFloorMax.toFixed(2)}</td>
                      <td className="py-2 px-3 font-mono">{spec.uWindowMax.toFixed(2)}</td>
                      <td className="py-2 px-3">{spec.solarFactorGLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-stone-500">
            Not: TS 825:2024 ile 6 bölgenin tamamında Low-E kaplamalı cam ve TS EN ISO 52016-1
            yöntemiyle ısıtma + soğutma enerji hesabı zorunlu hale getirilmiştir. Cephe cam oranı
            %60 ve üzeri olduğunda pencere sınırı U_p ≤ 1.60 W/m²K, opak duvar/çatı sınırları %25
            daha sıkı uygulanır.
          </p>
        </div>

        <div className="bg-[#FAF9F6] border border-stone-200 p-4 space-y-1.5 text-xs sm:text-sm">
          <div className="font-bold text-[#181816] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#C85A17]" />
            Önerilen Üst Örtü / Çatı Tasarımı: {ROOF_TYPES_META[optRoof.roofType].name}
          </div>
          <p className="text-stone-700 leading-relaxed">{optRoof.reasoning}</p>
          <div className="flex flex-wrap gap-4 pt-1 font-mono text-xs text-stone-700">
            <span>
              Önerilen Çatı Açısı: <strong>{optRoof.roofPitchDeg}°</strong>
            </span>
            <span>
              Güney Saçak Uzantısı: <strong>{optRoof.overhangSouthM} m</strong>
            </span>
            <span>
              Kış Güneşi Odaya Giriş Derinliği: <strong>{roofPerf.winterSunPenetrationM} m</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategoryKey[]).map((cat) => {
            const ev = evaluatedMaterials.find(
              (m) => m.material.id === recommendedMaterialsMap[cat]
            );
            if (!ev) return null;
            return (
              <div key={cat} className="border border-stone-200 p-4 space-y-2 bg-white">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  {MATERIAL_CATEGORY_LABELS[cat]}
                </div>
                <div className="text-sm font-bold text-[#181816]">{ev.material.name}</div>
                <p className="text-stone-600 leading-relaxed">{ev.material.architecturalNote}</p>
                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-stone-600">
                  <span className="flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-[#C85A17]" />
                    <strong>{ev.material.originCity}</strong> (~{ev.distanceKm} km)
                  </span>
                  <span>Uygulama: {ev.material.localCraftAvailability}</span>
                  <span className="text-[#15803D] font-semibold">
                    %{ev.material.recyclabilityPct} geri dönüşüm
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* ===================================================================== */}
      {/* BÖLÜM 5: AÇIK VE DOĞRULANABİLİR BİLİMSEL VERİ KAYNAKLARI              */}
      {/* ===================================================================== */}
      {(activeReportTab === 'overview' || activeReportTab === 'ts825') && (
      <section className="bg-white border border-stone-200 p-6 space-y-3 text-xs text-stone-600">
        <div className="font-bold text-sm text-[#181816]">
          Veri Doğrulama ve Bilimsel Kaynakça (Bu Tam Konum İçin Teyit Linkleri)
        </div>
        <p>
          Bu rapordaki hiçbir iklim, rüzgar, rakım, eğim veya deprem verisi rastgele üretilmemiştir;
          aşağıdaki uluslararası ve ulusal mühendislik kaynaklarından{' '}
          <strong>
            ({city.lat.toFixed(5)}°K, {city.lng.toFixed(5)}°D)
          </strong>{' '}
          koordinatı için canlı hesaplanmıştır:
        </p>
        <ul className="space-y-1.5">
          <li>
            0. <strong>Resmi Tipik Meteorolojik Yıl (TMYx / EPW) İstasyon Arşivi:</strong>{' '}
            Climate.OneBuilding.Org — WMO Region 6 (Europe) / Türkiye —{' '}
            <a
              href={ONEBUILDING_TURKIYE_INDEX_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              climate.onebuilding.org/WMO_Region_6_Europe/TUR_Turkiye/index.html{' '}
              <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            1. <strong>Meteoroloji ve Rüzgar Yönü Serisi:</strong> ECMWF ERA5 Sürekli Güncellenen
            Yeniden Analiz Veri Seti ({ce.periodLabel}, {ce.daysAnalyzed} gün) —{' '}
            <a
              href={`https://archive-api.open-meteo.com/v1/archive?latitude=${city.lat.toFixed(
                5
              )}&longitude=${city.lng.toFixed(5)}&start_date=${ce.startDateIso}&end_date=${
                ce.endDateIso
              }&daily=temperature_2m_mean,wind_direction_10m_dominant,wind_speed_10m_mean`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              Ham ERA5 Güncel Verisini Görüntüle <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            2. <strong>Topoğrafya, Rakım ve Eğim:</strong> Copernicus DEM GLO-90 Uydu Sayısal
            Yükselti Modeli —{' '}
            <a
              href={`https://www.openstreetmap.org/?mlat=${city.lat.toFixed(
                6
              )}&mlon=${city.lng.toFixed(6)}#map=17/${city.lat.toFixed(6)}/${city.lng.toFixed(6)}`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              OpenStreetMap Tam Parsel Konumunu Aç <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            3. <strong>Jeolojik Birim ve Zemin Karakteri:</strong> Macrostrat Jeolojik Harita API
            (MTA 1/500.000 Türkiye Jeoloji Haritası Birimleriyle Uyumlu) —{' '}
            <a
              href={`https://macrostrat.org/api/v2/geologic_units/map?lat=${city.lat.toFixed(
                5
              )}&lng=${city.lng.toFixed(5)}&response=long`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              Ham Jeoloji Verisini Aç <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            4. <strong>Bölgesel Deprem Kayıtları ve Yer İvmesi (PGA):</strong> USGS Earthquake
            Hazards Program Güncel Kataloğu (120 km yarıçap) & AFAD TBDY 2018 Kütle İlkeleri —{' '}
            <a
              href={`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${city.lat.toFixed(
                5
              )}&longitude=${city.lng.toFixed(5)}&maxradiuskm=120&minmagnitude=4.5&starttime=1970-01-01`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              Ham USGS Sismik Kayıtlarını Aç <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            5. <strong>NASA Uydu Bina Klimatolojisi, Zemin Doygunluğu ve Don Günü:</strong> NASA
            Langley Research Center POWER Sustainable Buildings (community=SB) —{' '}
            <a
              href={`https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN,WS50M,GWETPROF,FROST_DAYS&community=SB&longitude=${city.lng.toFixed(
                5
              )}&latitude=${city.lat.toFixed(5)}&format=JSON`}
              target="_blank"
              rel="noreferrer"
              className="text-[#C85A17] underline inline-flex items-center gap-0.5"
            >
              Ham NASA POWER Verisini Aç <ExternalLink className="w-3 h-3" />
            </a>
          </li>
          <li>
            6. <strong>Isı Yalıtımı, Konfor ve Kentsel Bağlam Standartları:</strong> TS 825:2024 (1
            Nisan 2025, 6 İklim Bölgesi &amp; TS EN ISO 52016-1), Binalarda Enerji Performansı nSEB
            Yönetmeliği, Avrupa Komisyonu JRC PVGIS v5.3 (Yedek TMY), OpenStreetMap API v0.6 (3D
            Çevre Yapı Bağlamı), Givoni-Milne Psikrometrik Diyagramı, Bröde UTCI / ASHRAE 55-2023,
            NOAA Güneş Denklemleri ve ICE v3 Yapı Malzemeleri LCA Veritabanı.
          </li>
        </ul>
      </section>
      )}
    </div>
  );
};

export default App;
