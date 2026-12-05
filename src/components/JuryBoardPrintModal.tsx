import React, { useEffect, useMemo, useState } from 'react';
import {
  EvaluatedMaterial,
  MassBlock,
  MaterialCategoryKey,
  SeasonKey,
} from '../types/architecture';
import { VerifiedSiteBundle } from '../engine/realSiteAnalyzer';
import {
  calcBarometricPressureHpa,
  calcPsychrometricState,
  computeHygroThermalAndOrientation,
  computeLiveMassingMetrics,
  computeSeasonalUtciAndAshrae55,
} from '../engine/hygroThermalEngine';
import { AssemblySummary, MATERIAL_CATEGORY_LABELS } from '../engine/materialEngine';
import { findNearestOneBuildingStations } from '../engine/epwAndOneBuildingEngine';
import { Printer, X } from 'lucide-react';

interface JuryBoardPrintModalProps {
  bundle: VerifiedSiteBundle;
  programTitle: string;
  targetAreaM2: number;
  blocks: MassBlock[];
  orientationDeg: number;
  summaryTitle: string;
  activeEpwBadge: string | null;
  osmBuildingCount: number;
  assemblySummary: AssemblySummary;
  evaluatedMaterials: EvaluatedMaterial[];
  recommendedMaterialsMap: Record<MaterialCategoryKey, string>;
  snapshot3DDataUrl: string | null;
  effectiveSoilClass?: 'ZB' | 'ZC' | 'ZD' | 'ZE';
  effectiveSlopePct?: number;
  unitMassRangeKgM2?: { min: number; max: number };
  recommendedFoundation?: string;
  recommendedStructure?: string;
  onClose: () => void;
}

function polarToXY(cx: number, cy: number, radius: number, azDeg: number) {
  const rad = ((azDeg - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

function satW(tempC: number, rhPct: number, pressureHpa: number): number {
  const es = 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5));
  const e = (es * rhPct) / 100;
  return ((0.62198 * e) / Math.max(50, pressureHpa - e)) * 1000;
}

export const JuryBoardPrintModal: React.FC<JuryBoardPrintModalProps> = ({
  bundle,
  programTitle,
  targetAreaM2,
  blocks,
  orientationDeg,
  summaryTitle,
  activeEpwBadge,
  osmBuildingCount,
  assemblySummary,
  evaluatedMaterials,
  recommendedMaterialsMap,
  snapshot3DDataUrl,
  effectiveSoilClass,
  effectiveSlopePct,
  unitMassRangeKgM2,
  recommendedFoundation,
  recommendedStructure,
  onClose,
}) => {
  const [paperSize, setPaperSize] = useState<'A3' | 'A4'>('A3');

  useEffect(() => {
    document.body.classList.add('printing-jury-board');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('printing-jury-board');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const city = bundle.cityProfile;
  const tp = bundle.topography;
  const sm = bundle.soilAndMass;
  const ce = bundle.climateEvidence;

  const hygro = useMemo(
    () => computeHygroThermalAndOrientation(city, ce.annualWindRose),
    [city, ce.annualWindRose]
  );
  const utciRows = useMemo(() => computeSeasonalUtciAndAshrae55(city), [city]);
  const liveMetrics = useMemo(() => computeLiveMassingMetrics(blocks), [blocks]);
  const nearestStation = useMemo(
    () => findNearestOneBuildingStations(city.lat, city.lng, 1)[0] ?? null,
    [city.lat, city.lng]
  );
  const pressureHpa = useMemo(() => calcBarometricPressureHpa(city.elevationM), [city.elevationM]);

  const activeFacadeAzimuth = (((180 - Math.round(orientationDeg)) % 360) + 360) % 360;
  const effSoil = effectiveSoilClass ?? sm.estimatedTbdyClass;
  const effSlope = effectiveSlopePct ?? tp.slopePct;
  const effMass = unitMassRangeKgM2 ?? sm.recommendedUnitMassKgM2;
  const effFound = recommendedFoundation ?? sm.recommendedFoundation;
  const effStruct = recommendedStructure ?? sm.recommendedStructure;
  const minTons = Math.round((effMass.min * targetAreaM2) / 1000);
  const maxTons = Math.round((effMass.max * targetAreaM2) / 1000);
  const todayStr = new Date().toLocaleDateString('tr-TR');

  // Mini Givoni SVG geometri yardımcıları (tam genişlik oranlı)
  const gw = 540;
  const gh = 152;
  const gx = (t: number) => 24 + ((Math.max(-10, Math.min(45, t)) + 10) / 55) * (gw - 52);
  const gy = (w: number) => 12 + (gh - 32) - (Math.max(0, Math.min(24, w)) / 24) * (gh - 32);

  const satCurve = useMemo(() => {
    const pts: string[] = [];
    for (let t = -10; t <= 45; t += 1.5) {
      const w = Math.min(24, satW(t, 100, pressureHpa));
      pts.push(`${pts.length === 0 ? 'M' : 'L'} ${gx(t).toFixed(1)} ${gy(w).toFixed(1)}`);
    }
    return pts.join(' ');
  }, [pressureHpa]);

  const seasonVectors = useMemo(() => {
    const list: Array<{ key: SeasonKey; color: string; short: string }> = [
      { key: 'winter', color: '#1D4ED8', short: 'KIŞ' },
      { key: 'spring', color: '#15803D', short: 'İLK' },
      { key: 'autumn', color: '#B45309', short: 'SON' },
      { key: 'summer', color: '#C85A17', short: 'YAZ' },
    ];
    return list.map((s) => {
      const st = city.seasons[s.key];
      const psy = calcPsychrometricState(st.avgTempC, st.humidityPct, pressureHpa);
      const w = Math.min(24, psy.humidityRatioGKg);
      const wNight = Math.min(w, satW(st.minTempC, 98, pressureHpa));
      return {
        ...s,
        minT: st.minTempC,
        maxT: st.maxTempC,
        wNight,
        wDay: w,
      };
    });
  }, [city, pressureHpa]);

  // Mini Pusula SVG
  const cSize = 180;
  const cc = cSize / 2;
  const cR = 66;
  const maxWind = Math.max(20, ...ce.annualWindRose.map((w) => w.frequencyPct));
  const facadeTip = polarToXY(cc, cc, 40, activeFacadeAzimuth);

  return (
    <div className="jury-print-root fixed inset-0 z-50 bg-black/75 overflow-y-auto p-3 sm:p-6">
      {/* ÜST YAZDIRMA ARAÇ ÇUBUĞU (YAZDIRIRKEN OTOMATİK GİZLENİR) */}
      <div className="no-print max-w-[1280px] mx-auto mb-3 bg-[#181816] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="font-mono text-[11px] text-[#F59E0B] font-bold">
            JÜRİ SUNUM PAFTASI ÖNİZLEME · VEKTÖREL SVG & CANLI 3D MAKET
          </div>
          <div className="text-xs text-stone-300">
            Tarayıcı yazdırma penceresinde <strong>&ldquo;PDF olarak kaydet&rdquo;</strong> ve{' '}
            <strong>&ldquo;Arka plan grafikleri: Açık&rdquo;</strong> seçerek yüksek çözünürlüklü
            pafta alabilirsiniz.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border border-stone-600 text-xs">
            <button
              type="button"
              onClick={() => setPaperSize('A3')}
              className={`px-2.5 py-1.5 font-semibold ${
                paperSize === 'A3' ? 'bg-white text-[#181816]' : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              A3 Yatay
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('A4')}
              className={`px-2.5 py-1.5 font-semibold ${
                paperSize === 'A4' ? 'bg-white text-[#181816]' : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              A4 Yatay
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-1.5 bg-[#C85A17] hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> Yazdır / PDF Kaydet
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-white text-xs font-semibold inline-flex items-center gap-1"
          >
            <X className="w-4 h-4" /> Kapat
          </button>
        </div>
      </div>

      {/* MİMARİ PAFTA KAĞIDI (SWISS ARCHITECTURAL BOARD) */}
      <article
        id="jury-board-sheet"
        className={`mx-auto bg-white border-2 border-[#181816] text-[#181816] p-5 sm:p-6 space-y-4 shadow-2xl ${
          paperSize === 'A3' ? 'max-w-[1280px]' : 'max-w-[1040px]'
        }`}
      >
        {/* PAFTA ANTETİ */}
        <header className="border-b-2 border-[#181816] pb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#C85A17]">
              İKLİMFORM · ERKEN EVRE ÇEVRE KONTROLÜ, NEM-KÜTLE &amp; ORYANTASYON JÜRİ ANALİZ PAFTASI
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#181816] mt-0.5">
              {bundle.shortTitle}{' '}
              <span className="font-normal text-stone-500 text-base">
                — {programTitle} ({targetAreaM2.toLocaleString('tr-TR')} m²)
              </span>
            </h1>
            <div className="text-[11px] text-stone-600 mt-0.5">{bundle.displayAddress}</div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[10px] bg-[#FAF9F6] border border-stone-300 px-3 py-2">
            <div>
              <span className="text-stone-500 block">KOORDİNAT</span>
              <strong>
                {city.lat.toFixed(4)}°K, {city.lng.toFixed(4)}°D
              </strong>
            </div>
            <div>
              <span className="text-stone-500 block">RAKIM / EĞİM</span>
              <strong>
                {tp.elevationM} m · %{effSlope}
              </strong>
            </div>
            <div>
              <span className="text-stone-500 block">TS 825:2024</span>
              <strong>
                Bölge {city.ts825Zone}/6 ({city.heatingDegreeDays} HDD)
              </strong>
            </div>
            <div>
              <span className="text-stone-500 block">PAFTA TARİHİ</span>
              <strong>
                {todayStr} · {paperSize}
              </strong>
            </div>
          </div>
        </header>

        {/* SATIR 1: 3D MAKET GÖRÜNTÜSÜ + 2D ORYANTASYON PUSULASI + 4 BAŞLANGIÇ KARARI */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* 3D Maket & Kentsel Bağlam */}
          <div className="md:col-span-5 border border-stone-300 bg-[#FAF9F6] p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <strong className="text-[#181816]">01 · 3D SOYUT KÜTLE &amp; ÇEVRE BAĞLAMI</strong>
              <span className="text-stone-500">
                {osmBuildingCount > 0 ? `OSM: ${osmBuildingCount} Komşu Bina` : 'Konsept Maket'}
              </span>
            </div>

            {snapshot3DDataUrl ? (
              <img
                src={snapshot3DDataUrl}
                alt="3D Soyut Kütle ve Güneş/Gölge Maket Görüntüsü"
                className="w-full h-48 object-cover border border-stone-200 bg-[#EAE7DF]"
              />
            ) : (
              <div className="w-full h-48 border border-stone-200 bg-white flex flex-col items-center justify-center p-3 text-center">
                <svg viewBox="0 0 220 130" className="w-48 h-28">
                  <rect x="20" y="15" width="180" height="100" fill="#FAF9F6" stroke="#A8A29E" strokeDasharray="3 3" />
                  <g transform={`translate(110,65) rotate(${-orientationDeg})`}>
                    {blocks.map((b) => (
                      <rect
                        key={b.id}
                        x={b.x * 1.4 - (b.width * 1.4) / 2}
                        y={b.z * 1.4 - (b.depth * 1.4) / 2}
                        width={Math.max(6, b.width * 1.4)}
                        height={Math.max(5, b.depth * 1.4)}
                        fill="#E7E2D8"
                        stroke="#181816"
                        strokeWidth={1.2}
                        transform={`rotate(${b.rotationDeg}, ${b.x * 1.4}, ${b.z * 1.4})`}
                      />
                    ))}
                  </g>
                </svg>
                <span className="text-[10px] text-stone-500">
                  Şematik Vaziyet Kütle İzi (3D görsel için önce Sekme 02&apos;yi açın)
                </span>
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5 text-[10px] font-mono bg-white border border-stone-200 p-2">
              <div>
                <span className="text-stone-500 block">KÜTLE</span>
                <strong>{blocks.length} Blok</strong>
              </div>
              <div>
                <span className="text-stone-500 block">TABAN</span>
                <strong>{liveMetrics.footprintM2} m²</strong>
              </div>
              <div>
                <span className="text-stone-500 block">S/V ORAN</span>
                <strong>{liveMetrics.svRatio} m⁻¹</strong>
              </div>
              <div>
                <span className="text-stone-500 block">CEPHE</span>
                <strong className="text-[#C85A17]">{activeFacadeAzimuth}°</strong>
              </div>
            </div>
          </div>

          {/* 2D Oryantasyon Pusulası & Rüzgar Gülü */}
          <div className="md:col-span-3 border border-stone-300 bg-white p-3 flex flex-col items-center justify-between">
            <div className="w-full text-[10px] font-mono font-bold text-[#181816] border-b border-stone-200 pb-1">
              02 · ORYANTASYON &amp; RÜZGAR GÜLÜ
            </div>

            <svg viewBox={`0 0 ${cSize} ${cSize}`} className="w-40 h-40 my-1">
              <circle cx={cc} cy={cc} r={cR} fill="#FAF9F6" stroke="#D6D3CD" strokeWidth={1} />
              <circle cx={cc} cy={cc} r={cR - 14} fill="#FFFFFF" stroke="#E7E5E0" strokeWidth={0.8} />
              <line x1={cc} y1={cc - cR} x2={cc} y2={cc + cR} stroke="#E5E4DF" strokeWidth={0.8} />
              <line x1={cc - cR} y1={cc} x2={cc + cR} y2={cc} stroke="#E5E4DF" strokeWidth={0.8} />

              {ce.annualWindRose.map((w) => {
                if (w.frequencyPct <= 1) return null;
                const rLen = 12 + (w.frequencyPct / maxWind) * 44;
                const pA = polarToXY(cc, cc, rLen, w.azimuthDeg - 11);
                const pB = polarToXY(cc, cc, rLen, w.azimuthDeg + 11);
                return (
                  <polygon
                    key={w.code}
                    points={`${cc},${cc} ${pA.x.toFixed(1)},${pA.y.toFixed(1)} ${pB.x.toFixed(1)},${pB.y.toFixed(1)}`}
                    fill="#0284C7"
                    fillOpacity={0.25}
                    stroke="#0369A1"
                    strokeWidth={0.8}
                  />
                );
              })}

              <g transform={`translate(${cc}, ${cc}) rotate(${-orientationDeg})`}>
                {blocks.map((b) => (
                  <rect
                    key={b.id}
                    x={b.x * 0.85 - (b.width * 0.85) / 2}
                    y={b.z * 0.85 - (b.depth * 0.85) / 2}
                    width={Math.max(4, b.width * 0.85)}
                    height={Math.max(3, b.depth * 0.85)}
                    fill="#E7E2D8"
                    stroke="#181816"
                    strokeWidth={1.1}
                    transform={`rotate(${b.rotationDeg}, ${b.x * 0.85}, ${b.z * 0.85})`}
                  />
                ))}
              </g>

              <line x1={cc} y1={cc} x2={facadeTip.x} y2={facadeTip.y} stroke="#C85A17" strokeWidth={1.8} />
              <circle cx={facadeTip.x} cy={facadeTip.y} r={2.5} fill="#C85A17" />

              {[
                { lbl: 'K', deg: 0 },
                { lbl: 'D', deg: 90 },
                { lbl: 'G', deg: 180 },
                { lbl: 'B', deg: 270 },
              ].map((d) => {
                const p = polarToXY(cc, cc, cR + 10, d.deg);
                return (
                  <text
                    key={d.lbl}
                    x={p.x}
                    y={p.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={8.5}
                    fontWeight={700}
                    fill={d.deg === 180 ? '#C85A17' : '#181816'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {d.lbl}
                  </text>
                );
              })}
            </svg>

            <div className="w-full text-[10px] text-center bg-[#FAF9F6] border border-stone-200 px-2 py-1.5">
              <strong className="block text-[#181816]">{hygro.orientation.longAxisBearingLabel}</strong>
              <span className="text-stone-600">{hygro.orientation.humanSummary}</span>
            </div>
          </div>

          {/* 4 Kütlesel Başlangıç Kararı */}
          <div className="md:col-span-4 border border-stone-300 bg-[#FAF9F6] p-3 space-y-2 text-[11px]">
            <div className="text-[10px] font-mono font-bold text-[#181816] border-b border-stone-200 pb-1">
              03 · ERKEN EVRE KÜTLESEL BAŞLANGIÇ KARARLARI
            </div>
            <div>
              <strong className="text-[#181816]">Şema &amp; En/Boy:</strong> {summaryTitle} · Öneri{' '}
              <strong>{hygro.orientation.recommendedAspectRatioLabel}</strong> (
              {hygro.orientation.targetSvRatioLabel})
            </div>
            <div>
              <strong className="text-[#181816]">Nem × Termal Kütle:</strong> Yaz RH{' '}
              <strong>%{hygro.summerRhPct}</strong> (Çiğ {hygro.summerDewPointC}°C, ΔT{' '}
              {hygro.summerDiurnalRangeC}°C) · <strong>{hygro.thermalMassStrategyTitle}</strong> (Faz:{' '}
              {hygro.recommendedTimeLagHours.min}–{hygro.recommendedTimeLagHours.max} sa)
            </div>
            <div>
              <strong className="text-[#181816]">Hakim Rüzgar &amp; Geçirgenlik:</strong>{' '}
              {ce.annualWindRose[0]?.name} (%{ce.annualWindRose[0]?.frequencyPct}) ·{' '}
              {hygro.recommendedPorosityLabel}
            </div>
            <div>
              <strong className="text-[#181816]">Zemin &amp; Yapısal Kütle (TBDY 2018):</strong>{' '}
              {sm.soilTypeTitle} ({effSoil}) · Birim kütle{' '}
              <strong>
                {effMass.min}–{effMass.max} kg/m²
              </strong>{' '}
              (Toplam {minTons.toLocaleString('tr-TR')}–{maxTons.toLocaleString('tr-TR')} ton)
            </div>
            <div className="pt-1 border-t border-stone-200 text-[10px] text-stone-600">
              <strong>Temel / Strüktür:</strong> {effFound} / {effStruct}
            </div>
          </div>
        </div>

        {/* SATIR 2: GİVONİ + UTCI VE TS 825:2024 + YEREL MALZEMELER */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
          {/* Sol: Givoni Diyagramı + UTCI Tablosu */}
          <div className="md:col-span-6 border border-stone-300 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-mono border-b border-stone-200 pb-1">
              <strong className="text-[#181816]">04 · GİVONİ PSİKROMETRİK &amp; DIŞ MEKAN UTCI</strong>
              <span className="text-stone-500">P = {pressureHpa} hPa · ASHRAE 55</span>
            </div>

            <svg viewBox={`0 0 ${gw} ${gh}`} className="w-full h-36 bg-[#FAF9F6] border border-stone-200">
              <rect x={24} y={12} width={gw - 52} height={gh - 32} fill="#FFFFFF" stroke="#E5E4DF" />
              {/* Konfor ve Termal Kütle Bölgeleri */}
              <rect
                x={gx(20)}
                y={gy(12)}
                width={gx(26.5) - gx(20)}
                height={gy(3) - gy(12)}
                fill="#15803D"
                fillOpacity={0.18}
                stroke="#15803D"
                strokeWidth={0.9}
              />
              <rect
                x={gx(26.5)}
                y={gy(11.5)}
                width={gx(37.5) - gx(26.5)}
                height={gy(2) - gy(11.5)}
                fill="#D97706"
                fillOpacity={0.12}
                stroke="#B45309"
                strokeWidth={0.9}
              />
              <path d={satCurve} fill="none" stroke="#181816" strokeWidth={1.4} />
              {seasonVectors.map((sv) => {
                const placeLeft = sv.key === 'winter' || sv.key === 'spring';
                return (
                  <g key={sv.key}>
                    <line
                      x1={gx(sv.minT)}
                      y1={gy(sv.wNight)}
                      x2={gx(sv.maxT)}
                      y2={gy(sv.wDay)}
                      stroke={sv.color}
                      strokeWidth={2.6}
                      strokeLinecap="round"
                    />
                    <circle cx={gx(sv.maxT)} cy={gy(sv.wDay)} r={3.2} fill={sv.color} />
                    <text
                      x={placeLeft ? gx(sv.minT) - 5 : gx(sv.maxT) + 6}
                      y={
                        gy(placeLeft ? sv.wNight : sv.wDay) +
                        (sv.key === 'spring' ? -6 : sv.key === 'winter' ? 4 : sv.key === 'autumn' ? -5 : 3)
                      }
                      textAnchor={placeLeft ? 'end' : 'start'}
                      fontSize={8.5}
                      fontWeight={800}
                      fill={sv.color}
                      paintOrder="stroke"
                      stroke="#FFFFFF"
                      strokeWidth={2.8}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {sv.short} {sv.maxT}°
                    </text>
                  </g>
                );
              })}
              {[-10, 0, 10, 20, 30, 40].map((t) => (
                <text
                  key={t}
                  x={gx(t)}
                  y={gh - 6}
                  textAnchor="middle"
                  fontSize={8.5}
                  fill="#57534E"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t}°C
                </text>
              ))}
            </svg>

            <table className="w-full text-left text-[10px] border border-stone-200">
              <thead className="bg-[#FAF9F6] font-mono text-stone-600 border-b border-stone-200">
                <tr>
                  <th className="py-1 px-2">Mevsim</th>
                  <th className="py-1 px-2">Açık Güneş UTCI</th>
                  <th className="py-1 px-2">Gölgeli Avlu</th>
                  <th className="py-1 px-2">Avlu Etkisi Δ</th>
                  <th className="py-1 px-2">ASHRAE 55</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 font-mono">
                {utciRows.map((r) => (
                  <tr key={r.season}>
                    <td className="py-1 px-2 font-sans font-bold">{r.seasonLabel}</td>
                    <td className="py-1 px-2 text-[#C85A17]">{r.sunExposedUtciC}°C</td>
                    <td className="py-1 px-2 font-bold">{r.shadedUtciC}°C</td>
                    <td className="py-1 px-2 text-[#15803D] font-bold">
                      {r.shadeCoolingDeltaC >= 0
                        ? `-${r.shadeCoolingDeltaC}°C`
                        : `+${Math.abs(r.shadeCoolingDeltaC)}°C`}
                    </td>
                    <td className="py-1 px-2">
                      {r.ashrae55MinC}–{r.ashrae55MaxC}°C
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Sağ: TS 825:2024 (6 Bölge) + nSEB + Yerel Malzemeler */}
          <div className="md:col-span-6 border border-stone-300 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[10px] font-mono border-b border-stone-200 pb-1">
              <strong className="text-[#181816]">
                05 · TS 825:2024 (BÖLGE {city.ts825Zone}/6), nSEB &amp; YEREL MALZEME
              </strong>
              <span className="font-bold text-[#15803D]">
                {assemblySummary.nsebMandatory ? 'nSEB ZORUNLU (≥2000 m²)' : 'nSEB Önerilir'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 text-[10px] font-mono bg-[#FAF9F6] border border-stone-200 p-2">
              <div>
                <span className="text-stone-500 block">DUVAR U_D</span>
                <strong>≤ {assemblySummary.ts825Spec.uWallMax.toFixed(2)}</strong>
                <span className="text-[9px] text-[#15803D] block">
                  ~{assemblySummary.recommendedInsulationThicknessCm}cm yalıtım
                </span>
              </div>
              <div>
                <span className="text-stone-500 block">ÇATI U_T</span>
                <strong>≤ {assemblySummary.ts825Spec.uRoofMax.toFixed(2)}</strong>
                <span className="text-[9px] text-[#15803D] block">
                  ~{assemblySummary.recommendedRoofInsulationCm}cm yalıtım
                </span>
              </div>
              <div>
                <span className="text-stone-500 block">TABAN / CAM</span>
                <strong>
                  {assemblySummary.ts825Spec.uFloorMax.toFixed(2)} /{' '}
                  {assemblySummary.ts825Spec.uWindowMax.toFixed(2)}
                </strong>
                <span className="text-[9px] text-[#C85A17] block">
                  {assemblySummary.ts825Spec.solarFactorGLabel.split(' ')[0]}{' '}
                  {assemblySummary.ts825Spec.solarFactorGLabel.split(' ')[1]}{' '}
                  {assemblySummary.ts825Spec.solarFactorGLabel.split(' ')[2]}
                </span>
              </div>
              <div>
                <span className="text-stone-500 block">KARBON TASARRUF</span>
                <strong className="text-[#15803D]">%{Math.max(0, assemblySummary.carbonSavedPct)}</strong>
                <span className="text-[9px] text-stone-600 block">
                  {assemblySummary.totalProjectCarbonTons.toLocaleString('tr-TR')} tCO₂e
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              {(Object.keys(MATERIAL_CATEGORY_LABELS) as MaterialCategoryKey[]).map((cat) => {
                const ev = evaluatedMaterials.find(
                  (m) => m.material.id === recommendedMaterialsMap[cat]
                );
                if (!ev) return null;
                return (
                  <div key={cat} className="border border-stone-200 px-2 py-1.5 bg-[#FAF9F6]">
                    <span className="text-[9px] font-mono text-stone-500 block">
                      {MATERIAL_CATEGORY_LABELS[cat]}
                    </span>
                    <strong className="text-[#181816] block leading-tight">{ev.material.name}</strong>
                    <span className="text-[9px] text-stone-600">
                      {ev.material.originCity} (~{ev.distanceKm} km) · %{ev.material.recyclabilityPct} geri
                      dönüşüm
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* PAFTA KAYNAKÇA ALTLIĞI */}
        <footer className="border-t border-stone-300 pt-2 flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono text-stone-600">
          <div>
            <strong>VERİ KAYNAKLARI:</strong> {ce.sourceName} · Copernicus DEM GLO-90 · Macrostrat/USGS
            · OpenStreetMap API v0.6 · TS 825:2024 (01.04.2025) · Givoni / Bröde UTCI / ASHRAE 55
          </div>
          <div>
            {activeEpwBadge
              ? `Aktif EPW: ${activeEpwBadge}`
              : nearestStation
                ? `En Yakın OneBuilding WMO: #${nearestStation.station.wmo} ${nearestStation.station.name} (${nearestStation.distanceKm} km)`
                : 'Climate.OneBuilding.Org TUR_Turkiye'}
          </div>
        </footer>
      </article>
    </div>
  );
};
