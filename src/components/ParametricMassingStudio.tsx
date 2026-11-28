import React, { useState } from 'react';
import {
  ParametricArchetypeKey,
  ParametricMassingConfig,
  GroundRelationMode,
  SteppingMode,
} from '../engine/parametricMassingEngine';
import {
  AiConnectionConfig,
  isLikelyVercelOrCustomBackendHost,
  loadAiConnectionConfig,
  saveAiConnectionConfig,
} from '../engine/aiMassingService';
import {
  ExternalLink,
  KeyRound,
  Loader2,
  Sliders,
  Sparkles,
  CheckCircle2,
  Settings2,
} from 'lucide-react';

interface ParametricMassingStudioProps {
  config: ParametricMassingConfig;
  onChangeConfig: (next: ParametricMassingConfig) => void;
  aiPromptText: string;
  onChangeAiPromptText: (val: string) => void;
  onSubmitAiPrompt: () => void;
  aiLoading: boolean;
  aiProviderLabel: string | null;
  aiWarning: string | null;
  activeSummaryTitle: string;
  appliedNotes: string[];
  onResetToAuto: () => void;
}

interface ArchetypeCardMeta {
  key: ParametricArchetypeKey;
  label: string;
  hint: string;
  renderSvg: () => React.ReactNode;
}

const ARCHETYPE_CARDS: ArchetypeCardMeta[] = [
  {
    key: 'auto_climate',
    label: 'İklim İdeal',
    hint: 'Otomatik',
    renderSvg: () => (
      <g fill="currentColor" opacity={0.85}>
        <rect x="6" y="5" width="16" height="5" />
        <rect x="6" y="10" width="6" height="11" />
        <rect x="20" y="14" width="12" height="7" opacity={0.45} />
      </g>
    ),
  },
  {
    key: 'linear',
    label: 'Lineer',
    hint: 'Tek Prizma',
    renderSvg: () => <rect x="5" y="9" width="28" height="8" fill="currentColor" />,
  },
  {
    key: 'parallel',
    label: 'Paralel',
    hint: 'Çubuklar',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="6" y="5" width="26" height="5" />
        <rect x="6" y="16" width="26" height="5" />
      </g>
    ),
  },
  {
    key: 'porous',
    label: 'Geçirgen',
    hint: 'Rüzgar Kor.',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="5" y="5" width="12" height="6" />
        <rect x="21" y="8" width="12" height="6" />
        <rect x="11" y="16" width="13" height="6" />
      </g>
    ),
  },
  {
    key: 'l_shape',
    label: 'L-Kütle',
    hint: 'Rüzgar Kalkanı',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="7" y="5" width="24" height="6" />
        <rect x="7" y="11" width="7" height="11" />
      </g>
    ),
  },
  {
    key: 'u_shape',
    label: 'U-Kütle',
    hint: 'Güney Avlu',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="7" y="5" width="24" height="5.5" />
        <rect x="7" y="10.5" width="6" height="11" />
        <rect x="25" y="10.5" width="6" height="11" />
      </g>
    ),
  },
  {
    key: 'courtyard',
    label: 'Avlu (O)',
    hint: 'Gölge Havuzu',
    renderSvg: () => (
      <path
        d="M7 4 H31 V22 H7 Z M13 9 V17 H25 V9 Z"
        fill="currentColor"
        fillRule="evenodd"
      />
    ),
  },
  {
    key: 'h_shape',
    label: 'H-Kütle',
    hint: 'Çift Avlu',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="7" y="4" width="6" height="18" />
        <rect x="25" y="4" width="6" height="18" />
        <rect x="13" y="10.5" width="12" height="5" />
      </g>
    ),
  },
  {
    key: 't_shape',
    label: 'T-Kütle',
    hint: 'İki Cephe Cebi',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="6" y="5" width="26" height="6" />
        <rect x="16" y="11" width="6" height="11" />
      </g>
    ),
  },
  {
    key: 'm_shape',
    label: 'M-Kütle',
    hint: 'V-Vadili',
    renderSvg: () => (
      <path
        d="M6 21 V5 H10.5 L19 14 L27.5 5 H32 V21 H27.5 V11 L19 19.5 L10.5 11 V21 Z"
        fill="currentColor"
      />
    ),
  },
  {
    key: 'e_shape',
    label: 'E-Tarak',
    hint: '3 Parmak',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="7" y="4" width="5.5" height="18" />
        <rect x="12.5" y="4" width="18" height="4.2" />
        <rect x="12.5" y="11" width="15" height="4" />
        <rect x="12.5" y="17.8" width="18" height="4.2" />
      </g>
    ),
  },
  {
    key: 'v_shape',
    label: 'V-Açılı',
    hint: 'Açık Kol',
    renderSvg: () => (
      <path d="M19 5 L31 20 L26.5 21 L19 11 L11.5 21 L7 20 Z" fill="currentColor" />
    ),
  },
  {
    key: 'y_shape',
    label: 'Y-Radyal',
    hint: '120° 3 Kol',
    renderSvg: () => (
      <path
        d="M8 5 L12 4 L19 11.5 L26 4 L30 5 L21.5 14 V22 H16.5 V14 Z"
        fill="currentColor"
      />
    ),
  },
  {
    key: 'arc',
    label: 'Hilal / Yay',
    hint: 'Kavisli',
    renderSvg: () => (
      <path
        d="M6 19 A14 14 0 0 1 32 19 L27.5 19 A9.5 9.5 0 0 0 10.5 19 Z"
        fill="currentColor"
      />
    ),
  },
  {
    key: 'podium_tower',
    label: 'Baza+Kule',
    hint: 'Podyumlu',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="6" y="6" width="26" height="15" opacity={0.35} />
        <rect x="10" y="7" width="12" height="9" />
      </g>
    ),
  },
  {
    key: 'bridge_portal',
    label: 'Köprü',
    hint: 'Rüzgar Geçidi',
    renderSvg: () => (
      <g fill="currentColor">
        <rect x="6" y="6" width="8" height="14" />
        <rect x="24" y="6" width="8" height="14" />
        <rect x="14" y="9" width="10" height="8" opacity={0.55} />
      </g>
    ),
  },
];

const SHOW_COUNT_ARCHETYPES: ParametricArchetypeKey[] = ['parallel', 'porous'];
const SHOW_GAP_ARCHETYPES: ParametricArchetypeKey[] = ['parallel', 'porous'];

export const ParametricMassingStudio: React.FC<ParametricMassingStudioProps> = ({
  config,
  onChangeConfig,
  aiPromptText,
  onChangeAiPromptText,
  onSubmitAiPrompt,
  aiLoading,
  aiProviderLabel,
  aiWarning,
  activeSummaryTitle,
  appliedNotes,
  onResetToAuto,
}) => {
  const [showAiConfig, setShowAiConfig] = useState(false);
  const [aiCfg, setAiCfg] = useState<AiConnectionConfig>(() => loadAiConnectionConfig());
  const [savedNotice, setSavedNotice] = useState(false);

  const hasLiveAiReady =
    Boolean(aiCfg.proxyUrl) ||
    Boolean(aiCfg.browserGeminiApiKey) ||
    isLikelyVercelOrCustomBackendHost();

  const handleSaveAiCfg = () => {
    saveAiConnectionConfig(aiCfg);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2400);
  };

  return (
    <div className="bg-[#FAF9F6] border border-stone-300 p-4 space-y-4 text-xs">
      {/* BÖLÜM A: GÖRSEL PARAMETRİK KÜTLE TİPOLOJİLERİ (%100 HATASIZ, ANINDA 3D) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#181816] flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#C85A17]" />
            <span>1. Görsel Parametrik Kütle Seçici — Aktif Şema:</span>
            <span className="text-[#C85A17]">{activeSummaryTitle}</span>
          </div>
          <button
            type="button"
            onClick={onResetToAuto}
            className="text-[11px] text-stone-600 hover:text-[#181816] underline"
          >
            İklim İdeal Kütlesine Sıfırla
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
          {ARCHETYPE_CARDS.map((card) => {
            const isSelected =
              config.archetype === card.key &&
              (!aiProviderLabel || aiProviderLabel === 'Parametrik Kütle Stüdyosu');
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onChangeConfig({ ...config, archetype: card.key })}
                className={`p-2 border text-center transition flex flex-col items-center justify-center gap-1 ${
                  isSelected
                    ? 'bg-[#181816] text-white border-[#181816]'
                    : 'bg-white text-[#181816] border-stone-300 hover:border-[#181816]'
                }`}
              >
                <svg viewBox="0 0 38 26" className="w-9 h-6 shrink-0" aria-hidden="true">
                  {card.renderSvg()}
                </svg>
                <span className="text-[11px] font-bold leading-tight truncate w-full">
                  {card.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* CANLI PARAMETRİK SÜRGÜLER */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-stone-200 p-3">
          <div>
            <label className="flex justify-between mb-1">
              <span className="text-stone-600">Ana Kat Adedi</span>
              <strong className="font-mono">{config.baseFloors} Kat</strong>
            </label>
            <input
              type="range"
              min={1}
              max={12}
              step={1}
              value={config.baseFloors}
              onChange={(e) => onChangeConfig({ ...config, baseFloors: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <label className="flex justify-between mb-1">
              <span className="text-stone-600">Kütle Derinliği (Günışığı)</span>
              <strong className="font-mono">{config.wingDepthM} m</strong>
            </label>
            <input
              type="range"
              min={6}
              max={16}
              step={0.5}
              value={config.wingDepthM}
              onChange={(e) => onChangeConfig({ ...config, wingDepthM: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          {SHOW_COUNT_ARCHETYPES.includes(config.archetype) ? (
            <div>
              <label className="flex justify-between mb-1">
                <span className="text-stone-600">Kütle / Blok Sayısı</span>
                <strong className="font-mono">{config.blockCount} Adet</strong>
              </label>
              <input
                type="range"
                min={2}
                max={config.archetype === 'parallel' ? 6 : 8}
                step={1}
                value={config.blockCount}
                onChange={(e) => onChangeConfig({ ...config, blockCount: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          ) : (
            <div>
              <span className="text-stone-600 block mb-1">Kat Kademelenmesi</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { k: 'flat', l: 'Eşit' },
                    { k: 'step_south', l: 'G-Alçak' },
                    { k: 'step_north', l: 'K-Alçak' },
                  ] as Array<{ k: SteppingMode; l: string }>
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, steppingMode: opt.k })}
                    className={`py-1 border text-[11px] font-semibold ${
                      config.steppingMode === opt.k
                        ? 'bg-[#181816] text-white border-[#181816]'
                        : 'bg-[#FAF9F6] text-stone-700 border-stone-300'
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>
          )}

          {SHOW_GAP_ARCHETYPES.includes(config.archetype) ? (
            <div>
              <label className="flex justify-between mb-1">
                <span className="text-stone-600">Rüzgar / Gölge Koridoru</span>
                <strong className="font-mono">{config.corridorGapM} m</strong>
              </label>
              <input
                type="range"
                min={4}
                max={22}
                step={1}
                value={config.corridorGapM}
                onChange={(e) =>
                  onChangeConfig({ ...config, corridorGapM: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          ) : (
            <div>
              <span className="text-stone-600 block mb-1">Zemin İlişkisi (Y Kotu)</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { k: 'on_grade', l: 'Zeminde' },
                    { k: 'pilotis', l: 'Pilotis' },
                    { k: 'sunken_basement', l: '+Bodrum' },
                  ] as Array<{ k: GroundRelationMode; l: string }>
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, groundMode: opt.k })}
                    className={`py-1 border text-[11px] font-semibold ${
                      config.groundMode === opt.k
                        ? 'bg-[#181816] text-white border-[#181816]'
                        : 'bg-[#FAF9F6] text-stone-700 border-stone-300'
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BÖLÜM B: GERÇEK YAPAY ZEKA (GEMINI 2.5 FLASH) SERBEST TÜRKÇE KÜTLE KOMUTU */}
      <div className="border-t border-stone-300 pt-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#181816] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#C85A17]" />
            <span>
              2. Serbest Türkçe Kütle Tarifi (Gerçek Gemini AI + Yerleşik Şema Yedekli)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`font-mono text-[10px] px-2 py-0.5 border font-semibold ${
                hasLiveAiReady
                  ? 'bg-[#F2FBF5] text-[#166534] border-[#BBF7D0]'
                  : 'bg-white text-stone-600 border-stone-300'
              }`}
            >
              {hasLiveAiReady ? '● Gemini AI Hazır' : 'Yerel Şema Motoru (AI Ayarlanabilir)'}
            </span>
            <button
              type="button"
              onClick={() => setShowAiConfig((v) => !v)}
              className="px-2 py-1 bg-white border border-stone-300 hover:border-[#181816] font-semibold inline-flex items-center gap-1 text-[11px]"
            >
              <Settings2 className="w-3 h-3 text-[#C85A17]" />
              {showAiConfig ? 'AI Ayarını Kapat' : 'AI Bağlantısı (Vercel / Gemini)'}
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitAiPrompt();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={aiPromptText}
            onChange={(e) => onChangeAiPromptText(e.target.value)}
            placeholder="Aklınızdaki her kütle düzenini yazın — Örn: İki L bloğu karşılıklı koy, ortada 3. katta köprü ve 12m rüzgar boşluğu bırak, güneye doğru merdiven gibi alçalsın..."
            className="flex-1 bg-white border border-stone-300 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-[#181816]"
          />
          <button
            type="submit"
            disabled={aiLoading || aiPromptText.trim().length < 2}
            className="px-4 py-2 bg-[#181816] hover:bg-stone-800 disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {aiLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                AI Kütle Kuruyor...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Yapay Zeka ile Üret
              </>
            )}
          </button>
        </form>

        {/* AÇILIR AI BAĞLANTI AYAR PANELİ (Vercel / Cloudflare Worker / Ücretsiz Google AI Studio Key) */}
        {showAiConfig && (
          <div className="bg-white border border-stone-300 p-3.5 space-y-3 text-xs">
            <div className="font-bold text-[#181816] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#C85A17]" />
              Gerçek Yapay Zeka (Gemini 2.5 Flash) Bağlantı Ayarları
            </div>
            <p className="text-stone-600 leading-relaxed">
              Sınırsız Türkçe cümleleri 3D kütleye çevirmek için projeyi <strong>Vercel</strong>'e
              aktarıp <code className="font-mono">GEMINI_API_KEY</code> eklemeniz yeterlidir (
              <code className="font-mono">/api/massing</code> otomatik bağlanır). GitHub Pages
              üzerindeyken ise aşağıya <strong>Cloudflare Worker</strong> adresinizi veya ücretsiz{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-[#C85A17] underline font-semibold inline-flex items-center gap-0.5"
              >
                Google AI Studio Gemini Anahtarınızı <ExternalLink className="w-3 h-3" />
              </a>{' '}
              girebilirsiniz (yalnızca kendi tarayıcınızda saklanır).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Vercel / Cloudflare Worker Proxy URL (İsteğe Bağlı)
                </label>
                <input
                  type="url"
                  value={aiCfg.proxyUrl}
                  onChange={(e) => setAiCfg({ ...aiCfg, proxyUrl: e.target.value })}
                  placeholder="https://iklimform-ai.hesabiniz.workers.dev"
                  className="w-full bg-[#FAF9F6] border border-stone-300 px-2.5 py-1.5 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Kişisel Gemini API Anahtarı (Tarayıcı İçi — BYOK)
                </label>
                <input
                  type="password"
                  value={aiCfg.browserGeminiApiKey}
                  onChange={(e) => setAiCfg({ ...aiCfg, browserGeminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#FAF9F6] border border-stone-300 px-2.5 py-1.5 font-mono text-[11px]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveAiCfg}
                className="px-3 py-1.5 bg-[#181816] text-white font-semibold"
              >
                Ayarları Kaydet
              </button>
              <button
                type="button"
                onClick={() => {
                  const empty = { proxyUrl: '', browserGeminiApiKey: '' };
                  setAiCfg(empty);
                  saveAiConnectionConfig(empty);
                }}
                className="px-3 py-1.5 bg-white border border-stone-300 text-stone-700"
              >
                Temizle
              </button>
              {savedNotice && (
                <span className="text-[#15803D] font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Kaydedildi — artık serbest AI komutu
                  kullanabilirsiniz.
                </span>
              )}
            </div>
          </div>
        )}

        {/* AKTİF ÜRETİM KAYNAĞI VE NOTLAR */}
        {(appliedNotes.length > 0 || aiWarning) && (
          <div className="bg-white border border-stone-200 px-3 py-2 space-y-1 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {aiProviderLabel && (
                <span className="font-mono font-bold text-[#181816] bg-stone-100 border border-stone-300 px-1.5 py-0.5">
                  Motor: {aiProviderLabel}
                </span>
              )}
              {appliedNotes.map((note, idx) => (
                <span
                  key={idx}
                  className={
                    note.startsWith('Uyarı:')
                      ? 'text-amber-700 font-medium'
                      : 'text-[#15803D] font-medium'
                  }
                >
                  {note.startsWith('Uyarı:') ? '!' : '✓'} {note}
                </span>
              ))}
            </div>
            {aiWarning && <div className="text-amber-800">{aiWarning}</div>}
          </div>
        )}
      </div>
    </div>
  );
};
