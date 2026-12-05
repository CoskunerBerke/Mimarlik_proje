import React, { useRef } from 'react';
import { MassBlock } from '../types/architecture';
import { MassingOrientationGuidance } from '../engine/hygroThermalEngine';
import { WindDirectionBin } from '../engine/realSiteAnalyzer';
import { downloadSvgElement } from '../utils/svgExport';
import { Download, RotateCcw } from 'lucide-react';

interface OrientationCompass2DProps {
  blocks: MassBlock[];
  currentRotationDeg: number; // + değer Güneydoğuya (GD), - değer Güneybatıya (GB)
  onChangeRotationDeg: (deg: number) => void;
  guidance: MassingOrientationGuidance;
  windRose: WindDirectionBin[];
  summerHumidityPct: number;
  latitudeDeg: number;
}

function polarToXY(cx: number, cy: number, radius: number, azimuthCompassDeg: number) {
  const rad = ((azimuthCompassDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArcSector(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAzDeg: number,
  endAzDeg: number
): string {
  const p1 = polarToXY(cx, cy, rOuter, startAzDeg);
  const p2 = polarToXY(cx, cy, rOuter, endAzDeg);
  const p3 = polarToXY(cx, cy, rInner, endAzDeg);
  const p4 = polarToXY(cx, cy, rInner, startAzDeg);
  const delta = (((endAzDeg - startAzDeg) % 360) + 360) % 360;
  const largeArc = delta > 180 ? 1 : 0;

  return [
    `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
    `L ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(1)} ${p4.y.toFixed(1)}`,
    'Z',
  ].join(' ');
}

export const OrientationCompass2D: React.FC<OrientationCompass2DProps> = ({
  blocks,
  currentRotationDeg,
  onChangeRotationDeg,
  guidance,
  windRose,
  summerHumidityPct,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const size = 290;
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = 112;
  const rInner = 96;

  // Aktif kütle ana cephe azimutu (0°=K, 90°=D, 180°=G, 270°=B)
  const activeFacadeAzimuth = (((180 - currentRotationDeg) % 360) + 360) % 360;
  const activeAxisA = (((activeFacadeAzimuth - 90) % 360) + 360) % 360;
  const activeAxisB = (((activeFacadeAzimuth + 90) % 360) + 360) % 360;

  const maxWindFreq = Math.max(20, ...windRose.map((w) => w.frequencyPct));
  const massScale = 1.42; // 1m -> ~1.42px şematik kütle izi

  const axisPtA = polarToXY(cx, cy, rInner - 4, activeAxisA);
  const axisPtB = polarToXY(cx, cy, rInner - 4, activeAxisB);
  const facadeTip = polarToXY(cx, cy, 62, activeFacadeAzimuth);

  const recAxisA = (((guidance.mainFacadeAzimuthDeg - 90) % 360) + 360) % 360;
  const recAxisB = (((guidance.mainFacadeAzimuthDeg + 90) % 360) + 360) % 360;
  const recPtA = polarToXY(cx, cy, rOuter - 2, recAxisA);
  const recPtB = polarToXY(cx, cy, rOuter - 2, recAxisB);

  const isAlignedWithOptimum =
    Math.abs(currentRotationDeg - guidance.recommendedRotationDeg) <= 6;

  return (
    <div className="bg-white border border-stone-200 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500">
            YÖN PUSULASI · GÜNEŞ &amp; RÜZGAR REHBERİ
          </span>
          <h4 className="text-sm sm:text-base font-bold text-[#181816] mt-0.5">
            Binayı Hangi Yöne Döndürmelisin? (Aşağıdaki Sürgüyle Canlı Deneyebilirsin)
          </h4>
          <p className="text-xs text-stone-600 mt-0.5">
            <strong>Turuncu çizgi</strong> binanın ön cephesini, <strong>yeşil dilim</strong> en
            ideal güneş yönünü, <strong>mavi üçgenler</strong> rüzgarın geldiği yönleri gösterir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`font-mono text-[11px] px-2.5 py-1 border font-semibold ${
              isAlignedWithOptimum
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-[#FAF9F6] text-stone-700 border-stone-300'
            }`}
          >
            {isAlignedWithOptimum
              ? `✓ İdeal Yönde (${activeFacadeAzimuth}°)`
              : `Ön Cephe: ${activeFacadeAzimuth}° (İdeal: ${guidance.mainFacadeAzimuthDeg}°)`}
          </span>
          <button
            type="button"
            onClick={() =>
              downloadSvgElement(
                svgRef.current,
                `iklimform_oryantasyon_pusulasi_${activeFacadeAzimuth}deg.svg`
              )
            }
            className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-300 text-[11px] font-semibold text-[#181816] inline-flex items-center gap-1 whitespace-nowrap"
            title="Çizim programları için vektörel SVG indir"
          >
            <Download className="w-3 h-3 text-[#C85A17]" /> Çizim İndir (.SVG)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* SOL: SVG KUTUPSAL RÜZGAR GÜLÜ + GÜNEŞ + KÜTLE ORYANTASYON DİYAGRAMI */}
        <div className="md:col-span-5 flex flex-col items-center">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${size} ${size}`}
            className="w-full max-w-[270px] h-auto select-none"
            role="img"
            aria-label="Kütle oryantasyonu, rüzgar gülü ve güneş yönelim pusulası"
          >
            {/* Arka plan kadran halkaları */}
            <circle cx={cx} cy={cy} r={rOuter} fill="#FAF9F6" stroke="#D6D3CD" strokeWidth={1} />
            <circle cx={cx} cy={cy} r={rInner} fill="#FFFFFF" stroke="#E7E5E0" strokeWidth={1} />
            <circle
              cx={cx}
              cy={cy}
              r={64}
              fill="none"
              stroke="#E7E5E0"
              strokeWidth={0.8}
              strokeDasharray="2 3"
            />

            {/* Kış Güneşi Kazanım Sektörü (125° GD - 235° GB) */}
            <path
              d={describeArcSector(cx, cy, rInner, rOuter, 125, 235)}
              fill="#F59E0B"
              fillOpacity={0.14}
            />

            {/* Batı Öğleden Sonra Aşırı Isınma Sektörü (245° - 292°) */}
            <path
              d={describeArcSector(cx, cy, rInner, rOuter, 245, 292)}
              fill="#DC2626"
              fillOpacity={0.18}
            />

            {/* Önerilen Optimum Ana Cephe Oryantasyon Aralığı */}
            <path
              d={describeArcSector(
                cx,
                cy,
                rInner - 2,
                rOuter + 2,
                guidance.optimalAzimuthRangeDeg[0],
                guidance.optimalAzimuthRangeDeg[1]
              )}
              fill="#15803D"
              fillOpacity={0.34}
            />

            {/* Ana Eksen Kılavuz Çizgileri (K-G ve D-B) */}
            <line
              x1={cx}
              y1={cy - rOuter}
              x2={cx}
              y2={cy + rOuter}
              stroke="#E5E4DF"
              strokeWidth={0.9}
            />
            <line
              x1={cx - rOuter}
              y1={cy}
              x2={cx + rOuter}
              y2={cy}
              stroke="#E5E4DF"
              strokeWidth={0.9}
            />

            {/* 8 Yönlü Gerçek Rüzgar Gülü Kamaları */}
            {windRose.map((w) => {
              if (w.frequencyPct <= 1) return null;
              const rLen = 18 + (w.frequencyPct / maxWindFreq) * 66;
              const halfAng = 11;
              const pA = polarToXY(cx, cy, rLen, w.azimuthDeg - halfAng);
              const pB = polarToXY(cx, cy, rLen, w.azimuthDeg + halfAng);
              return (
                <polygon
                  key={w.code}
                  points={`${cx},${cy} ${pA.x.toFixed(1)},${pA.y.toFixed(1)} ${pB.x.toFixed(
                    1
                  )},${pB.y.toFixed(1)}`}
                  fill="#0284C7"
                  fillOpacity={0.22}
                  stroke="#0369A1"
                  strokeWidth={0.9}
                />
              );
            })}

            {/* Önerilen İdeal İklim Uzun Ekseni (Kesikli Yeşil Referans) */}
            <line
              x1={recPtA.x}
              y1={recPtA.y}
              x2={recPtB.x}
              y2={recPtB.y}
              stroke="#15803D"
              strokeWidth={1.3}
              strokeDasharray="4 3"
            />

            {/* Aktif Uzun Eksen Doğrultusu */}
            <line
              x1={axisPtA.x}
              y1={axisPtA.y}
              x2={axisPtB.x}
              y2={axisPtB.y}
              stroke="#181816"
              strokeWidth={1.2}
              strokeDasharray="2 2"
            />

            {/* Merkezdeki Soyut Kütle İzi (Aktif Oryantasyon Açısıyla Döndürülmüş) */}
            {/* SVG'de +Y aşağı (=Güney), +X sağ (=Doğu). +currentRotationDeg Güneyi Doğuya (saatin tersine, yani SVG'de -derece) çevirir */}
            <g transform={`translate(${cx}, ${cy}) rotate(${-currentRotationDeg})`}>
              {blocks.map((b) => {
                const rw = Math.max(5, b.width * massScale);
                const rd = Math.max(4, b.depth * massScale);
                const rx = b.x * massScale - rw / 2;
                const ry = b.z * massScale - rd / 2;
                return (
                  <g
                    key={b.id}
                    transform={`rotate(${b.rotationDeg}, ${(b.x * massScale).toFixed(1)}, ${(
                      b.z * massScale
                    ).toFixed(1)})`}
                  >
                    <rect
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rd}
                      fill="#E7E2D8"
                      fillOpacity={0.92}
                      stroke="#181816"
                      strokeWidth={1.3}
                    />
                  </g>
                );
              })}
            </g>

            {/* Aktif Ana Güneş Cephesi Ok Vektörü */}
            <line
              x1={cx}
              y1={cy}
              x2={facadeTip.x}
              y2={facadeTip.y}
              stroke="#C85A17"
              strokeWidth={2}
            />
            <circle cx={facadeTip.x} cy={facadeTip.y} r={3.2} fill="#C85A17" />

            {/* Yön Etiketleri */}
            {[
              { lbl: 'K 0°', deg: 0, bold: true },
              { lbl: 'KD', deg: 45, bold: false },
              { lbl: 'D 90°', deg: 90, bold: true },
              { lbl: 'GD', deg: 135, bold: false },
              { lbl: 'G 180°', deg: 180, bold: true },
              { lbl: 'GB', deg: 225, bold: false },
              { lbl: 'B 270°', deg: 270, bold: true },
              { lbl: 'KB', deg: 315, bold: false },
            ].map((d) => {
              const p = polarToXY(cx, cy, rOuter + 15, d.deg);
              return (
                <text
                  key={d.lbl}
                  x={p.x}
                  y={p.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={d.bold ? 9.5 : 8.5}
                  fontWeight={d.bold ? 700 : 500}
                  fill={d.deg === 180 ? '#C85A17' : d.bold ? '#181816' : '#78716C'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {d.lbl}
                </text>
              );
            })}
          </svg>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-stone-600 mt-1">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block bg-[#15803D]/40 border border-[#15803D]" />
              En İyi Güneş Yönü
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block bg-[#0284C7]/30 border border-[#0369A1]" />
              Rüzgarın Geldiği Yön
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block bg-[#DC2626]/25 border border-[#DC2626]/50" />
              Sıcak Batı Güneşi
            </span>
          </div>
        </div>

        {/* SAĞ: KÜTLE ORYANTASYONU SAYISAL KARARLARI VE CANLI AÇI KONTROLÜ */}
        <div className="md:col-span-7 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="bg-[#FAF9F6] border border-stone-200 p-3">
              <span className="text-[11px] text-stone-500 block">Önerilen Bina Yönü</span>
              <strong className="text-sm text-[#181816] block mt-0.5">
                {guidance.humanSummary}
              </strong>
              <span className="text-[11px] text-stone-500 font-mono block mt-0.5">
                Uzun eksen: {guidance.longAxisBearingLabel}
              </span>
            </div>

            <div className="bg-[#FAF9F6] border border-stone-200 p-3">
              <span className="text-[11px] text-stone-500 block">
                Önerilen Bina Oranı (En / Boy)
              </span>
              <strong className="font-mono text-sm text-[#181816] block mt-0.5">
                {guidance.recommendedAspectRatioLabel}
              </strong>
              <span className="text-[11px] text-stone-600 block mt-0.5">
                Yaz nemi %{summerHumidityPct} · {guidance.targetSvRatioLabel}
              </span>
            </div>
          </div>

          {/* Canlı Kütle Oryantasyon Sürgüsü */}
          <div className="bg-[#FAF9F6] border border-stone-300 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-[#181816]">
                Binayı Döndür (3D Modelde de Anında Döner)
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-[#C85A17]">
                  {currentRotationDeg > 0
                    ? `+${currentRotationDeg}° GD (${activeFacadeAzimuth}°)`
                    : currentRotationDeg < 0
                      ? `${currentRotationDeg}° GB (${activeFacadeAzimuth}°)`
                      : `0° Tam Güney (180°)`}
                </span>
                {currentRotationDeg !== guidance.recommendedRotationDeg && (
                  <button
                    type="button"
                    onClick={() => onChangeRotationDeg(guidance.recommendedRotationDeg)}
                    className="px-2 py-0.5 bg-[#181816] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> İdeal Açıya Al (
                    {guidance.recommendedRotationDeg > 0
                      ? `+${guidance.recommendedRotationDeg}°`
                      : `${guidance.recommendedRotationDeg}°`}
                    )
                  </button>
                )}
              </div>
            </div>

            <input
              type="range"
              min={-90}
              max={90}
              step={1}
              value={currentRotationDeg}
              onChange={(e) => onChangeRotationDeg(Number(e.target.value))}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] font-mono text-stone-500">
              <span>-90° Batı (270°)</span>
              <span>-45° GB</span>
              <span>0° Güney (180°)</span>
              <span>+45° GD</span>
              <span>+90° Doğu (90°)</span>
            </div>
          </div>

          <div className="space-y-1.5 text-stone-700 leading-relaxed">
            {guidance.conceptualMassingPrinciples.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <span className="font-mono text-[11px] font-bold text-stone-400 shrink-0">
                  0{idx + 1}
                </span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
