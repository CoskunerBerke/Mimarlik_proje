import React, { useMemo, useRef, useState } from 'react';
import { CityClimateProfile, SeasonKey } from '../types/architecture';
import {
  calcBarometricPressureHpa,
  calcPsychrometricState,
  computeSeasonalUtciAndAshrae55,
} from '../engine/hygroThermalEngine';
import { downloadSvgElement } from '../utils/svgExport';
import { Download, Thermometer, Umbrella } from 'lucide-react';

interface GivoniPsychrometricChartProps {
  city: CityClimateProfile;
}

const CHART_W = 680;
const CHART_H = 400;
const PAD_L = 44;
const PAD_R = 54;
const PAD_T = 26;
const PAD_B = 46;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

const T_MIN = -10;
const T_MAX = 45;
const W_MIN = 0;
const W_MAX = 26; // g buhar / kg kuru hava

function xOfT(tC: number): number {
  const clamped = Math.max(T_MIN, Math.min(T_MAX, tC));
  return PAD_L + ((clamped - T_MIN) / (T_MAX - T_MIN)) * PLOT_W;
}

function yOfW(wGKg: number): number {
  const clamped = Math.max(W_MIN, Math.min(W_MAX, wGKg));
  return PAD_T + PLOT_H - ((clamped - W_MIN) / (W_MAX - W_MIN)) * PLOT_H;
}

function satHumidityRatioGKg(tempC: number, rhPct: number, pressureHpa: number): number {
  const es = 6.112 * Math.exp((17.67 * tempC) / (tempC + 243.5));
  const e = (es * rhPct) / 100;
  return ((0.62198 * e) / Math.max(50, pressureHpa - e)) * 1000;
}

function buildRhCurvePath(rhPct: number, pressureHpa: number): string {
  const pts: string[] = [];
  for (let t = T_MIN; t <= T_MAX; t += 1) {
    const w = satHumidityRatioGKg(t, rhPct, pressureHpa);
    if (w > W_MAX + 1.5) break;
    const x = xOfT(t);
    const y = yOfW(Math.min(W_MAX, w));
    pts.push(`${pts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Verilen sıcaklık-nem poligonunu 100% doyma eğrisinin altında kalacak şekilde SVG path'ine çevirir */
function buildClippedZonePolygon(
  vertices: Array<[number, number]>,
  pressureHpa: number
): string {
  if (vertices.length < 3) return '';
  const pts = vertices.map(([t, w]) => {
    const wMaxAtT = satHumidityRatioGKg(t, 100, pressureHpa);
    const wSafe = Math.min(w, wMaxAtT, W_MAX);
    return `${xOfT(t).toFixed(1)},${yOfW(wSafe).toFixed(1)}`;
  });
  return pts.join(' ');
}

const SEASON_STYLE: Record<
  SeasonKey,
  { label: string; stroke: string; fill: string; short: string }
> = {
  winter: { label: 'Kış', stroke: '#1D4ED8', fill: '#DBEAFE', short: 'KIŞ' },
  spring: { label: 'İlkbahar', stroke: '#15803D', fill: '#DCFCE7', short: 'İLK' },
  autumn: { label: 'Sonbahar', stroke: '#B45309', fill: '#FEF3C7', short: 'SON' },
  summer: { label: 'Yaz', stroke: '#C85A17', fill: '#FFEDD5', short: 'YAZ' },
};

export const GivoniPsychrometricChart: React.FC<GivoniPsychrometricChartProps> = ({ city }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [showZones, setShowZones] = useState(true);

  const pressureHpa = useMemo(() => calcBarometricPressureHpa(city.elevationM), [city.elevationM]);
  const utciRows = useMemo(() => computeSeasonalUtciAndAshrae55(city), [city]);

  // 100% doyma üst eğrisi + alt kapatma clipPath'i
  const satClipPathD = useMemo(() => {
    const pts: string[] = [];
    for (let t = T_MIN; t <= T_MAX; t += 0.5) {
      const w = Math.min(W_MAX, satHumidityRatioGKg(t, 100, pressureHpa));
      pts.push(`${pts.length === 0 ? 'M' : 'L'} ${xOfT(t).toFixed(1)} ${yOfW(w).toFixed(1)}`);
    }
    pts.push(`L ${xOfT(T_MAX).toFixed(1)} ${yOfW(0).toFixed(1)}`);
    pts.push(`L ${xOfT(T_MIN).toFixed(1)} ${yOfW(0).toFixed(1)}`);
    pts.push('Z');
    return pts.join(' ');
  }, [pressureHpa]);

  const rhCurves = useMemo(
    () => [20, 40, 60, 80, 100].map((rh) => ({ rh, d: buildRhCurvePath(rh, pressureHpa) })),
    [pressureHpa]
  );

  // Givoni / Milne Biyoklimatik Pasif Strateji Bölgeleri (Köşe/üst etiketleri çakışmaz)
  const givoniZones = useMemo(
    () => [
      {
        id: 'passive_solar',
        code: 'Z1',
        label: 'Pasif Güneş Kazancı',
        shortLabel: 'Z1 · Pasif Güneş',
        fill: '#C85A17',
        fillOpacity: 0.12,
        stroke: '#C85A17',
        points: buildClippedZonePolygon(
          [
            [11.5, 1.5],
            [20.0, 1.5],
            [20.0, 11.5],
            [11.5, 8.2],
          ],
          pressureHpa
        ),
        labelPos: [15.8, 2.5] as [number, number],
      },
      {
        id: 'comfort',
        code: 'Z2',
        label: 'Konfor Bölgesi (ASHRAE/Givoni)',
        shortLabel: 'Z2 · Konfor',
        fill: '#15803D',
        fillOpacity: 0.19,
        stroke: '#15803D',
        points: buildClippedZonePolygon(
          [
            [20.0, 3.0],
            [26.5, 3.0],
            [26.5, 12.0],
            [20.0, 12.0],
          ],
          pressureHpa
        ),
        labelPos: [23.2, 10.9] as [number, number],
      },
      {
        id: 'ventilation',
        code: 'Z3',
        label: 'Doğal Havalandırma (0.5–1.5 m/s)',
        shortLabel: 'Z3 · Havalandırma',
        fill: '#0284C7',
        fillOpacity: 0.14,
        stroke: '#0369A1',
        points: buildClippedZonePolygon(
          [
            [25.5, 4.0],
            [32.5, 4.0],
            [32.5, 17.5],
            [26.5, 17.5],
            [26.5, 12.0],
            [25.5, 12.0],
          ],
          pressureHpa
        ),
        labelPos: [29.4, 15.8] as [number, number],
      },
      {
        id: 'thermal_mass',
        code: 'Z4',
        label: 'Yüksek Termal Kütle + Gece Soğutma',
        shortLabel: 'Z4 · Termal Kütle',
        fill: '#D97706',
        fillOpacity: 0.13,
        stroke: '#B45309',
        points: buildClippedZonePolygon(
          [
            [26.5, 2.0],
            [37.5, 2.0],
            [37.5, 11.2],
            [32.5, 12.2],
            [26.5, 12.2],
          ],
          pressureHpa
        ),
        labelPos: [34.8, 10.4] as [number, number],
      },
      {
        id: 'evaporative',
        code: 'Z5',
        label: 'Buharlaşmalı Serinleme (Avlu/Su)',
        shortLabel: 'Z5 · Buharlaşmalı',
        fill: '#0D9488',
        fillOpacity: 0.11,
        stroke: '#0F766E',
        dashed: true,
        points: buildClippedZonePolygon(
          [
            [28.0, 1.0],
            [41.5, 1.0],
            [41.5, 8.0],
            [35.0, 10.0],
            [28.0, 9.5],
          ],
          pressureHpa
        ),
        labelPos: [38.2, 2.1] as [number, number],
      },
    ],
    [pressureHpa]
  );

  // 4 mevsim gündüz-gece (min -> avg -> max) psikrometrik vektörleri
  const seasonalVectors = useMemo(() => {
    const order: SeasonKey[] = ['winter', 'spring', 'autumn', 'summer'];
    return order.map((sk) => {
      const st = city.seasons[sk];
      const psyMean = calcPsychrometricState(st.avgTempC, st.humidityPct, pressureHpa);
      // Sabit çiğ noktası varsayımıyla gece minimumu doyma eğrisine kadar korunur, gündüz maks aynı mutlak nemde sağa uzanır
      const wBase = psyMean.humidityRatioGKg;
      const wMinSat = satHumidityRatioGKg(st.minTempC, 98, pressureHpa);
      const wNight = Math.min(wBase, wMinSat);
      const wDay = Math.min(W_MAX, wBase);

      return {
        season: sk,
        style: SEASON_STYLE[sk],
        minT: st.minTempC,
        avgT: st.avgTempC,
        maxT: st.maxTempC,
        rhPct: st.humidityPct,
        wNight,
        wMean: Math.min(W_MAX, wBase),
        wDay,
        dewPointC: psyMean.dewPointC,
      };
    });
  }, [city, pressureHpa]);

  const summerUtci = utciRows.find((r) => r.season === 'summer');

  return (
    <div className="bg-white border border-stone-200 p-4 sm:p-6 space-y-5">
      {/* ÜST BAŞLIK & VEKTÖREL SVG İNDİRME */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#C85A17]">
            SICAKLIK &amp; NEM HARİTASI (GİVONİ DİYAGRAMI) · GÖLGE KONFORU
          </span>
          <h4 className="text-sm sm:text-base font-bold text-[#181816] mt-0.5">
            Klimasız Rahat Etmek İçin Hangi Çözüm İşe Yarar?
          </h4>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`px-2.5 py-1 border text-[11px] font-semibold transition ${
              showZones
                ? 'bg-[#181816] text-white border-[#181816]'
                : 'bg-[#FAF9F6] text-stone-700 border-stone-300'
            }`}
          >
            {showZones ? 'Çözüm Bölgeleri: Açık' : 'Çözüm Bölgeleri: Gizli'}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadSvgElement(
                svgRef.current,
                `iklimform_givoni_psikrometrik_${city.lat.toFixed(3)}_${city.lng.toFixed(3)}.svg`
              )
            }
            className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-300 text-[11px] font-semibold text-[#181816] inline-flex items-center gap-1 whitespace-nowrap"
            title="Çizim programları için vektörel SVG indir"
          >
            <Download className="w-3 h-3 text-[#C85A17]" /> Grafiği İndir (.SVG)
          </button>
        </div>
      </div>

      {/* SADE TÜRKÇE "BU GRAFİK NASIL OKUNUR?" KUTUSU */}
      <div className="bg-[#FAF9F5] border-l-4 border-[#C85A17] px-3.5 py-2.5 text-xs text-stone-700 leading-relaxed">
        <strong>Bu grafik nasıl okunur?</strong> Yataydaki her renkli çizgi bir mevsimin gece en
        serin halinden (○) gündüz en sıcak haline (●) gidişini gösterir. Çizgi hangi renkli kutunun
        içine düşüyorsa (örneğin <em>Doğal Havalandırma</em> veya <em>Yüksek Termal Kütle</em>), o
        mevsimde klima/kombi açmadan rahat etmenin yolu odur.{' '}
        <span className="text-stone-500">
          (Rakım {city.elevationM} m · Basınç {pressureHpa} hPa)
        </span>
      </div>

      {/* ETKİLEŞİMLİ VEKTÖREL SVG GİVONİ PSİKROMETRİK DİYAGRAMI */}
      <div className="w-full overflow-x-auto bg-[#FAF9F6] border border-stone-200 p-2 sm:p-3">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="w-full min-w-[560px] h-auto select-none"
          role="img"
          aria-label="Givoni psikrometrik diyagramı ve 4 mevsim gece-gündüz sıcaklık-nem vektörleri"
        >
          <defs>
            <clipPath id="givoni-sat-clip">
              <path d={satClipPathD} />
            </clipPath>
          </defs>

          {/* Arka plan çerçeve */}
          <rect
            x={PAD_L}
            y={PAD_T}
            width={PLOT_W}
            height={PLOT_H}
            fill="#FFFFFF"
            stroke="#D6D3CD"
            strokeWidth={1}
          />

          {/* Dikey Kuru Termometre Sıcaklığı Izgarası (Her 5°C) */}
          {[-10, -5, 0, 5, 10, 15, 20, 25, 30, 35, 40, 45].map((t) => {
            const x = xOfT(t);
            const isMajor = t % 10 === 0;
            return (
              <g key={`tx-${t}`}>
                <line
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={PAD_T + PLOT_H}
                  stroke={isMajor ? '#E5E4DF' : '#F3F2EE'}
                  strokeWidth={isMajor ? 1 : 0.75}
                />
                <text
                  x={x}
                  y={PAD_T + PLOT_H + 15}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={isMajor ? 700 : 500}
                  fill="#57534E"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t}°
                </text>
              </g>
            );
          })}

          {/* Yatay Mutlak Nem Oranı (g/kg) Izgarası (Sağ eksen) */}
          {[0, 4, 8, 12, 16, 20, 24].map((w) => {
            const y = yOfW(w);
            return (
              <g key={`wy-${w}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={PAD_L + PLOT_W}
                  y2={y}
                  stroke="#ECEAE4"
                  strokeWidth={0.8}
                />
                <text
                  x={PAD_L + PLOT_W + 7}
                  y={y + 3}
                  textAnchor="start"
                  fontSize={9}
                  fill="#57534E"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {w}
                </text>
              </g>
            );
          })}

          {/* Givoni Pasif Strateji Poligonları (100% Doyma Eğrisi Altına Kırpılmış) */}
          {showZones && (
            <g clipPath="url(#givoni-sat-clip)">
              {givoniZones.map((z) => (
                <g key={z.id}>
                  <polygon
                    points={z.points}
                    fill={z.fill}
                    fillOpacity={z.fillOpacity}
                    stroke={z.stroke}
                    strokeWidth={1.1}
                    strokeDasharray={z.dashed ? '4 3' : undefined}
                  />
                  <text
                    x={xOfT(z.labelPos[0])}
                    y={yOfW(z.labelPos[1])}
                    textAnchor="middle"
                    fontSize={8.2}
                    fontWeight={700}
                    fill={z.stroke}
                    paintOrder="stroke"
                    stroke="#FFFFFF"
                    strokeWidth={2.5}
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {z.shortLabel}
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Bağıl Nem (RH %) Eğrileri: 20%, 40%, 60%, 80%, 100% */}
          {rhCurves.map((c) => {
            const isSat = c.rh === 100;
            const labelT = c.rh === 100 ? 27 : c.rh === 80 ? 30 : c.rh === 60 ? 34 : c.rh === 40 ? 39 : 43;
            const labelW = satHumidityRatioGKg(labelT, c.rh, pressureHpa);
            return (
              <g key={`rh-${c.rh}`}>
                <path
                  d={c.d}
                  fill="none"
                  stroke={isSat ? '#181816' : '#A8A29E'}
                  strokeWidth={isSat ? 1.6 : 0.9}
                  strokeDasharray={isSat ? undefined : '3 3'}
                />
                {labelW <= W_MAX - 0.5 && (
                  <text
                    x={xOfT(labelT) - 3}
                    y={yOfW(labelW) - 4}
                    textAnchor="end"
                    fontSize={8.5}
                    fontWeight={isSat ? 700 : 600}
                    fill={isSat ? '#181816' : '#78716C'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    %{c.rh}
                  </text>
                )}
              </g>
            );
          })}

          {/* 4 Mevsim Gece-Gündüz (Min -> Ort -> Max) Psikrometrik Vektör Çizgileri */}
          <g clipPath="url(#givoni-sat-clip)">
            {seasonalVectors.map((sv) => {
              const x1 = xOfT(sv.minT);
              const y1 = yOfW(sv.wNight);
              const xm = xOfT(sv.avgT);
              const ym = yOfW(sv.wMean);
              const x2 = xOfT(sv.maxT);
              const y2 = yOfW(sv.wDay);
              return (
                <g key={sv.season}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={sv.style.stroke}
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeOpacity={0.85}
                  />
                  {/* Gece minimum noktası (içi beyaz) */}
                  <circle
                    cx={x1}
                    cy={y1}
                    r={4}
                    fill="#FFFFFF"
                    stroke={sv.style.stroke}
                    strokeWidth={2}
                  />
                  {/* Mevsim ortalaması noktası (kare) */}
                  <rect
                    x={xm - 4}
                    y={ym - 4}
                    width={8}
                    height={8}
                    fill={sv.style.stroke}
                    stroke="#FFFFFF"
                    strokeWidth={1.3}
                  />
                  {/* Gündüz pik noktası (dolu daire) */}
                  <circle
                    cx={x2}
                    cy={y2}
                    r={4.5}
                    fill={sv.style.stroke}
                    stroke="#FFFFFF"
                    strokeWidth={1.3}
                  />
                </g>
              );
            })}
          </g>

          {/* 4 Mevsim Etiketleri (clipPath dışında + çarpışma önleyici dikey kaydırma) */}
          <g>
            {(() => {
              const placed = seasonalVectors.map((sv) => {
                const x2 = xOfT(sv.maxT);
                const y2 = yOfW(sv.wDay);
                const anchor: 'start' | 'end' =
                  sv.season === 'winter' || x2 > PAD_L + PLOT_W - 76 ? 'end' : 'start';
                const x =
                  anchor === 'end'
                    ? Math.max(PAD_L + 66, x2 - 6)
                    : Math.min(PAD_L + PLOT_W - 6, x2 + 6);
                let y =
                  sv.season === 'autumn'
                    ? y2 - 11
                    : sv.season === 'spring'
                      ? y2 + 14
                      : sv.season === 'winter'
                        ? y2 - 8
                        : y2 + 3;
                y = Math.max(PAD_T + 14, Math.min(PAD_T + PLOT_H - 8, y));
                return { sv, x, y, anchor };
              });
              // Çakışan mevsim etiketlerini birbirinden dikeyde ayır
              for (let i = 0; i < placed.length; i++) {
                for (let j = i + 1; j < placed.length; j++) {
                  const a = placed[i];
                  const b = placed[j];
                  if (Math.abs(a.x - b.x) < 76 && Math.abs(a.y - b.y) < 13) {
                    if (a.y <= b.y) {
                      a.y = Math.max(PAD_T + 14, a.y - 7);
                      b.y = Math.min(PAD_T + PLOT_H - 8, b.y + 7);
                    } else {
                      a.y = Math.min(PAD_T + PLOT_H - 8, a.y + 7);
                      b.y = Math.max(PAD_T + 14, b.y - 7);
                    }
                  }
                }
              }
              return placed.map(({ sv, x, y, anchor }) => (
                <text
                  key={`lbl-${sv.season}`}
                  x={x}
                  y={y}
                  textAnchor={anchor}
                  fontSize={8.8}
                  fontWeight={800}
                  fill={sv.style.stroke}
                  paintOrder="stroke"
                  stroke="#FFFFFF"
                  strokeWidth={3.2}
                  strokeLinejoin="round"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {sv.style.short} ({sv.maxT}°C)
                </text>
              ));
            })()}
          </g>

          {/* Eksen Başlıkları */}
          <text
            x={PAD_L + PLOT_W / 2}
            y={CHART_H - 9}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill="#181816"
            fontFamily="Inter, system-ui, sans-serif"
          >
            Kuru Termometre Sıcaklığı — Tdb (°C)
          </text>
          <text
            x={CHART_W - 11}
            y={PAD_T + PLOT_H / 2}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={700}
            fill="#181816"
            fontFamily="Inter, system-ui, sans-serif"
            transform={`rotate(-90, ${CHART_W - 11}, ${PAD_T + PLOT_H / 2})`}
          >
            Mutlak Nem Oranı (g/kg)
          </text>
          <text
            x={PAD_L + 4}
            y={16}
            fontSize={9.5}
            fontWeight={700}
            fill="#57534E"
            fontFamily="JetBrains Mono, monospace"
          >
            {city.name} · P={pressureHpa} hPa · ○ Gece Min  ■ Mevsim Ort.  ● Gündüz Pik
          </text>
        </svg>

        {/* Kompakt Givoni Strateji Lejant Şeridi */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2.5 mt-2 border-t border-stone-200 text-[11px] text-stone-700">
          {givoniZones.map((z) => (
            <span key={z.id} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 inline-block border shrink-0"
                style={{
                  backgroundColor: `${z.fill}33`,
                  borderColor: z.stroke,
                  borderStyle: z.dashed ? 'dashed' : 'solid',
                }}
              />
              <strong className="font-mono text-[10px]" style={{ color: z.stroke }}>
                {z.code}
              </strong>
              <span>{z.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* DIŞ MEKAN UTCI (GÜNEŞ ALTI VS. GÖLGELİ AVLU) + ASHRAE 55 UYARLANABİLİR KONFOR */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-xs sm:text-sm text-[#181816] flex items-center gap-1.5">
            <Umbrella className="w-4 h-4 text-[#C85A17]" />
            <span>
              Dışarıda Hissedilen Sıcaklık: Açık Güneş vs. Gölgeli Bahçe / Avlu (UTCI)
            </span>
          </div>
          {summerUtci && (
            <span className="font-mono text-[11px] px-2.5 py-1 bg-[#F2FBF5] border border-[#BBF7D0] text-[#166534] font-bold">
              Yazın Gölge Serinletmesi: -{summerUtci.shadeCoolingDeltaC}°C
            </span>
          )}
        </div>
        <p className="text-xs text-stone-600">
          Güneşin altında durmakla bina/saçak gölgesinde durmak arasında hissedilen sıcaklık farkı
          aşağıdadır. En alttaki <strong>İdeal İç Sıcaklık (ASHRAE 55)</strong> ise klima açmadan
          oda içinde rahat edeceğiniz aralığı gösterir.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {utciRows.map((row) => (
            <div
              key={row.season}
              className="bg-[#FAF9F6] border border-stone-200 p-3 space-y-2 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                <strong className="text-[#181816]">{row.seasonLabel}</strong>
                <span className="font-mono text-[11px] font-bold text-[#15803D]">
                  {row.shadeCoolingDeltaC >= 0
                    ? `Gölge Δ -${row.shadeCoolingDeltaC}°C`
                    : `Rüzgar Koruma +${Math.abs(row.shadeCoolingDeltaC)}°C`}
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-stone-500">Açık Güneş UTCI:</span>
                  <strong className="font-mono text-[#C85A17]">{row.sunExposedUtciC}°C</strong>
                </div>
                <div className="text-[11px] text-stone-600">{row.sunStressLabel}</div>

                <div className="flex items-center justify-between pt-1 border-t border-stone-200/70">
                  <span className="text-stone-500">Gölgeli Avlu UTCI:</span>
                  <strong className="font-mono text-[#181816]">{row.shadedUtciC}°C</strong>
                </div>
                <div className="text-[11px] text-stone-600">{row.shadedStressLabel}</div>
              </div>

              <div className="pt-1.5 border-t border-stone-200 text-[11px] text-stone-600 flex items-center justify-between">
                <span className="inline-flex items-center gap-1">
                  <Thermometer className="w-3 h-3 text-sky-700" /> ASHRAE 55:
                </span>
                <strong className="font-mono text-[#181816]">
                  {row.ashrae55MinC}–{row.ashrae55MaxC}°C
                </strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
