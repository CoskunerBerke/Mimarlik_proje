import { CityClimateProfile } from '../types/architecture';
import { VerifiedSiteBundle } from './realSiteAnalyzer';
import {
  HumidityAndThermalMassAnalysis,
  SeasonalOutdoorUtci,
} from './hygroThermalEngine';
import { AssemblySummary } from './materialEngine';

export interface PlainDecisionCard {
  stepNo: string;
  question: string;
  shortAnswer: string;
  whySimple: string;
  quickNumbers: string;
  accent: 'orange' | 'blue' | 'green' | 'stone';
}

export interface PlainSiteGuide {
  oneSentenceVerdict: string;
  cards: PlainDecisionCard[];
  seasonStory: Array<{
    seasonLabel: string;
    tempSummary: string;
    feelSentence: string;
    actionTip: string;
  }>;
  soilPlainVerdict: string;
  insulationPlainVerdict: string;
}

function directionPlainText(recommendedRotationDeg: number): string {
  if (recommendedRotationDeg >= 15) {
    return 'Ön cepheyi Güney’e, hafifçe Güneydoğu’ya çevir';
  }
  if (recommendedRotationDeg >= 5) {
    return 'Ön cepheyi Güney’e (çok hafif Güneydoğu’ya) baktır';
  }
  if (recommendedRotationDeg <= -5) {
    return 'Ön cepheyi Güney’e (hafif Güneybatı’ya) baktır';
  }
  return 'Ön cepheyi tam Güney’e baktır';
}

/**
 * Teknik meteoroloji, nem, deprem ve TS 825:2024 verilerini mimarlık/mühendislik
 * bilgisi olmayan bir kişinin bile ilk bakışta "he he, anladım!" diyeceği
 * günlük, net ve yol gösterici Türkçeye çevirir.
 */
export function buildPlainTurkishGuide(
  bundle: VerifiedSiteBundle,
  hygro: HumidityAndThermalMassAnalysis,
  utciRows: SeasonalOutdoorUtci[],
  assembly: AssemblySummary,
  targetAreaM2: number,
  effectiveSoilClass: 'ZB' | 'ZC' | 'ZD' | 'ZE',
  effectiveSlopePct: number,
  unitMassMinKgM2: number,
  unitMassMaxKgM2: number
): PlainSiteGuide {
  const city: CityClimateProfile = bundle.cityProfile;
  const ce = bundle.climateEvidence;
  const topSummerWind = ce.seasonalWindTop.summer[0] ?? ce.annualWindRose[0];
  const topWinterWind = ce.seasonalWindTop.winter[0] ?? ce.annualWindRose[0];
  const summerUtci = utciRows.find((u) => u.season === 'summer');
  const winterStats = city.seasons.winter;
  const summerStats = city.seasons.summer;
  const isColdClimate = city.climateType === 'cold_mountain' || city.heatingDegreeDays >= 3000;

  // 1. YÖN KARARI (Yaz rüzgarı ile kış rüzgarı çelişmesin!)
  const dirAnswer = directionPlainText(hygro.orientation.recommendedRotationDeg);
  const windSentence = isColdClimate
    ? topWinterWind
      ? ` Kışın sert esen ${topWinterWind.name.split(' ')[0]} rüzgarına (%${topWinterWind.frequencyPct}) karşı arka cepheyi kapalı tutup pencereyi Güney’e yoğunlaştır.`
      : ''
    : topSummerWind
      ? ` Yazın serinletici esinti en çok ${topSummerWind.name.split(' ')[0]} yönünden (%${topSummerWind.frequencyPct}) gelir; kışın soğuk ${topWinterWind?.name.split(' ')[0] ?? 'Kuzey'} rüzgarından korunup yazın kontrollü çapraz havalandırma yapabilirsin.`
      : '';
  const dirWhy =
    `Kışın güneş düşük açıdan geldiği için odalar gün boyu ücretsiz güneş alıp ısınır. ` +
    `Yazın öğleden sonra Batı’dan vuran yakıcı güneşi ise dar yan cepheye vererek evin fırın gibi ısınmasını engellersin.` +
    windSentence;

  // 2. BİNA ŞEKLİ & NEM KARARI (Soğuk iklim kontrolü her zaman kurak-yaz kontrolünden önce gelir!)
  let shapeAnswer = 'Güneye açılan U veya L şeklinde dengeli bir bina yap';
  let shapeWhy =
    `Yazın hava ortalama ${summerStats.avgTempC}°C ve nem %${hygro.summerRhPct}. ` +
    `Kış rüzgarını arkadan kesen, yazın ise ön taraftan hava alabilen yarı açık bir plan en rahat ortamı verir.`;

  if (isColdClimate) {
    shapeAnswer = 'Binayı olabildiğince toplu (kompakt) yap; gereksiz girinti çıkıntı bırakma';
    shapeWhy =
      `Kışlar çok soğuk (ortalama ${winterStats.avgTempC}°C). Bina ne kadar parçalı olursa dışarıya o kadar çok ısı kaçar. ` +
      `Kareye yakın, toplu bir form ısınma faturanı ciddi şekilde düşürür.`;
  } else if (hygro.summerRhPct >= 64 && summerStats.avgTempC >= 21) {
    shapeAnswer = 'Binayı tek kalın blok yapma; ince veya aralardan rüzgar geçen parçalı bloklar yap';
    shapeWhy =
      `Yazın nem yüksek (%${hygro.summerRhPct}) olduğu için durgun hava çok bunaltıcı olur. ` +
      `Binaları birbirinden biraz ayırmak veya ince uzun yapmak rüzgarın içeriden rahatça geçmesini sağlar.`;
  } else if (hygro.summerRhPct <= 46 && hygro.summerDiurnalRangeC >= 11) {
    shapeAnswer = 'Gölgeli iç avlulu, birbirine yakın ve kalın duvarlı bir bina yap';
    shapeWhy =
      `Burası yazın çok sıcak (${summerStats.maxTempC}°C) ama geceleri ${hygro.summerDiurnalRangeC}°C kadar serinliyor. ` +
      `Gölgeli bir iç avlu sıcaklığı ${summerUtci ? `yaklaşık ${summerUtci.shadeCoolingDeltaC}°C` : 'belirgin şekilde'} düşürür; kalın taş/tuğla duvarlar gündüz sıcağını içeri sokmaz.`;
  }

  // 3. ARAZİ, ZEMİN & DEPREM KARARI
  const slopeShort =
    effectiveSlopePct < 2.5
      ? 'Arsa düz (%' + effectiveSlopePct + ' eğim)'
      : effectiveSlopePct < 8
        ? 'Arsa hafif eğimli (%' + effectiveSlopePct + ' eğim)'
        : 'Arsa belirgin yamaç (%' + effectiveSlopePct + ' eğim)';

  const soilShort =
    effectiveSoilClass === 'ZB'
      ? 'Zemin sağlam kaya'
      : effectiveSoilClass === 'ZC'
        ? 'Zemin sıkı ve iyi'
        : effectiveSoilClass === 'ZD'
          ? 'Zemin orta sertlikte'
          : 'Zemin yumuşak — hafif bina şart';

  const soilAnswer = `${slopeShort} · ${soilShort}`;
  const soilWhy =
    (effectiveSlopePct < 2.5
      ? 'Düz arsada kazı işi kolaydır ama yağmur suyunun bina dibinde birikmemesi için drenaj yapılmalı. '
      : 'Eğimli arsada binayı tek düz taban yerine araziyle kademeli oturtmak hem hafriyatı hem maliyeti azaltır. ') +
    (effectiveSoilClass === 'ZD' || effectiveSoilClass === 'ZE'
      ? `Zemin yumuşak/orta sınıf (${effectiveSoilClass}) olduğu için klasik ağır beton yerine mümkün olduğunca hafif yapı sistemleri (${unitMassMinKgM2}–${unitMassMaxKgM2} kg/m²) depreme karşı çok daha güvenlidir.`
      : `Zemin taşıma gücü iyi (${effectiveSoilClass}); düzenli simetrik taşıyıcı sistemle güvenli şekilde inşa edilebilir.`);

  // 4. YALITIM, CAM & ENERJİ KARARI
  const insAnswer = `Duvara en az ${assembly.recommendedInsulationThicknessCm} cm, çatıya ${assembly.recommendedRoofInsulationCm} cm yalıtım koy`;
  const insWhy =
    `2025 yılında yürürlüğe giren yeni TS 825:2024 kurallarına göre bu yer ${city.ts825Zone}. İklim Bölgesi’nde. ` +
    (city.ts825Zone <= 3
      ? 'Yaz sıcağını dışarıda tutan güneş kontrollü çift cam kullanmalısın. '
      : 'Kış güneşini içeri alan ısı yalıtımlı Low-E çift cam kullanmalısın. ') +
    (assembly.nsebMandatory
      ? `Ayrıca bina ${targetAreaM2.toLocaleString('tr-TR')} m² (2.000 m² üstü) olduğu için yasa gereği çatıda güneş paneli gibi en az %10 yenilenebilir enerji üretimi zorunludur.`
      : '2.000 m² altında olduğu için yasal güneş paneli zorunluluğu yok ama çatıya güneş paneli eklemek elektrik faturanı büyük ölçüde düşürür.');

  // Tek cümlelik özet ("He he!" özeti)
  const oneSentenceVerdict =
    `Bu arsada ${dirAnswer.toLowerCase()}; ${shapeAnswer.toLowerCase()} ve duvarlarda en az ${assembly.recommendedInsulationThicknessCm} cm ısı yalıtımı kullan.`;

  const seasonStory = [
    {
      seasonLabel: 'Yaz (Haz–Ağu)',
      tempSummary: `Gündüz ~${summerStats.maxTempC}°C · Gece ~${summerStats.minTempC}°C · Nem %${summerStats.humidityPct}`,
      feelSentence:
        summerUtci && summerUtci.shadeCoolingDeltaC >= 2.5
          ? `Açık güneşte ${summerUtci.sunExposedUtciC}°C hissedilir; gölgeli avlu veya saçak altı havayı ${summerUtci.shadeCoolingDeltaC}°C serinletir.`
          : `Yazın ortalama ${summerStats.avgTempC}°C seyreder; gölgeleme ve çapraz rüzgarla klima yükü azalır.`,
      actionTip:
        hygro.summerRhPct >= 62
          ? 'Pencereleri karşılıklı açıp rüzgar koridoru bırak.'
          : 'Batı cephede gölgeleme/panjur ve gölgeli dış mekan oluştur.',
    },
    {
      seasonLabel: 'Kış (Ara–Şub)',
      tempSummary: `Gündüz ~${winterStats.maxTempC}°C · Gece ~${winterStats.minTempC}°C · Nem %${winterStats.humidityPct}`,
      feelSentence:
        winterStats.minTempC <= 0
          ? `Gece don görülüyor (${winterStats.minTempC}°C); dış cephede kesintisiz ısı yalıtımı ve sızdırmaz pencere şart.`
          : `Kışlar görece ılıman (${winterStats.avgTempC}°C) ama rüzgar ve yağmurdan korunma önemli.`,
      actionTip:
        `Soğuk kış rüzgarının geldiği ${ce.seasonalWindTop.winter[0]?.name.split(' ')[0] ?? 'Kuzey'} tarafında büyük pencere açma.`,
    },
    {
      seasonLabel: 'İlkbahar & Sonbahar',
      tempSummary: `Ortalama ${city.seasons.spring.avgTempC}°C – ${city.seasons.autumn.avgTempC}°C`,
      feelSentence:
        'Yılın en konforlu geçiş ayları; neredeyse hiç klima veya kalorifer açmadan doğal havalandırmayla yaşanabilir.',
      actionTip: 'Açılabilir pencereler ve yarı açık balkon/verandalar bu mevsimlerde en yüksek keyfi verir.',
    },
  ];

  return {
    oneSentenceVerdict,
    cards: [
      {
        stepNo: '01',
        question: 'Binayı hangi yöne çevirmeliyim?',
        shortAnswer: dirAnswer,
        whySimple: dirWhy,
        quickNumbers: `Önerilen ön cephe: ${hygro.orientation.mainFacadeAzimuthDeg}° · Yaz rüzgarı: ${topSummerWind?.name.split(' ')[0] ?? 'KD'} · Kış: ${topWinterWind?.name.split(' ')[0] ?? 'K'}`,
        accent: 'orange',
      },
      {
        stepNo: '02',
        question: 'Bina şekli nasıl olmalı?',
        shortAnswer: shapeAnswer,
        whySimple: shapeWhy,
        quickNumbers: `Yaz nemi: %${hygro.summerRhPct} · Gece-gündüz farkı: ${hygro.summerDiurnalRangeC}°C`,
        accent: 'blue',
      },
      {
        stepNo: '03',
        question: 'Arsa eğimi ve zemin nasıl?',
        shortAnswer: soilAnswer,
        whySimple: soilWhy,
        quickNumbers: `Zemin sınıfı: ${effectiveSoilClass} · Önerilen ağırlık: ${unitMassMinKgM2}–${unitMassMaxKgM2} kg/m²`,
        accent: 'stone',
      },
      {
        stepNo: '04',
        question: 'Yalıtım ve enerji için ne şart?',
        shortAnswer: insAnswer,
        whySimple: insWhy,
        quickNumbers: `TS 825:2024 Bölge ${city.ts825Zone}/6 · ${assembly.nsebMandatory ? 'Güneş paneli / yenilenebilir zorunlu' : 'Düşük fatura odaklı kabuk'}`,
        accent: 'green',
      },
    ],
    seasonStory,
    soilPlainVerdict: soilWhy,
    insulationPlainVerdict: insWhy,
  };
}
