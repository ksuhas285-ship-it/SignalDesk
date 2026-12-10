import type { SupportedLanguage } from './translate';

export type UiCopyKey =
  | 'marketLabel' | 'marketTitle' | 'marketRefresh' | 'intradayChart' | 'sessionClock' | 'sessionPhases'
  | 'preOpen' | 'continuousTrading' | 'closingSession' | 'open' | 'dayHigh' | 'dayLow' | 'volume'
  | 'calibrationQuality' | 'calibrationCurve' | 'lowerIsBetter' | 'bucketWeighted' | 'claimPassRate' | 'notMeasured'
  | 'macroTransmission' | 'sectorSensitivity' | 'sensitivityScale' | 'portfolioRisk' | 'tailRiskStress'
  | 'operationalTelemetry' | 'verificationLatency' | 'inputGuard' | 'hybridSearch' | 'claimVerifier' | 'agentSynthesis'
  | 'adversarialControls' | 'quarantineShield' | 'calibrationUnavailable' | 'portfolioUnavailable'
  | 'nseSession' | 'redTeam' | 'pipeline' | 'rbiRate25' | 'rbiRate50' | 'crude15' | 'fiiOutflow';

const COPY: Record<SupportedLanguage, Record<UiCopyKey, string>> = {
  en: {
    marketLabel: 'INDIAN MARKET MONITOR', marketTitle: 'The market, in motion.', marketRefresh: 'Refresh', intradayChart: 'INTRADAY CHART', sessionClock: 'NSE SESSION CLOCK', sessionPhases: 'SESSION PHASES',
    preOpen: 'Pre-open', continuousTrading: 'Continuous trading', closingSession: 'Closing session', open: 'OPEN', dayHigh: 'DAY HIGH', dayLow: 'DAY LOW', volume: 'VOLUME',
    calibrationQuality: 'Model quality', calibrationCurve: 'Calibration reliability curve', lowerIsBetter: 'Lower is better', bucketWeighted: 'Bucket-weighted', claimPassRate: 'Claim pass rate', notMeasured: 'Not measured',
    macroTransmission: 'Macro transmission', sectorSensitivity: 'Sector sensitivity tornado', sensitivityScale: 'Sensitivity scale', portfolioRisk: 'Portfolio risk', tailRiskStress: 'Tail-risk & stress attribution',
    operationalTelemetry: 'Operational telemetry', verificationLatency: 'Verification & latency waterfall', inputGuard: 'Input guard', hybridSearch: 'Hybrid search', claimVerifier: 'Claim verifier', agentSynthesis: 'Agent synthesis',
    adversarialControls: 'Adversarial controls', quarantineShield: 'Quarantine & injection shield', calibrationUnavailable: 'Calibration data unavailable.', portfolioUnavailable: 'Portfolio risk data unavailable.',
    nseSession: 'NSE SESSION', redTeam: 'RED TEAM', pipeline: 'PIPELINE', rbiRate25: 'RBI +25 bps', rbiRate50: 'RBI +50 bps', crude15: 'Crude +15%', fiiOutflow: 'FII outflow',
  },
  hi: {
    marketLabel: 'भारतीय बाज़ार मॉनिटर', marketTitle: 'बाज़ार की चाल', marketRefresh: 'रीफ़्रेश', intradayChart: 'इंट्राडे चार्ट', sessionClock: 'NSE सत्र घड़ी', sessionPhases: 'सत्र के चरण',
    preOpen: 'प्री-ओपन', continuousTrading: 'निरंतर कारोबार', closingSession: 'क्लोज़िंग सत्र', open: 'ओपन', dayHigh: 'दिन का उच्च स्तर', dayLow: 'दिन का निम्न स्तर', volume: 'वॉल्यूम',
    calibrationQuality: 'मॉडल गुणवत्ता', calibrationCurve: 'कैलिब्रेशन विश्वसनीयता वक्र', lowerIsBetter: 'कम बेहतर है', bucketWeighted: 'बकेट-भारित', claimPassRate: 'क्लेम पास दर', notMeasured: 'मापा नहीं गया',
    macroTransmission: 'मैक्रो प्रभाव', sectorSensitivity: 'सेक्टर संवेदनशीलता', sensitivityScale: 'संवेदनशीलता स्केल', portfolioRisk: 'पोर्टफोलियो जोखिम', tailRiskStress: 'टेल-रिस्क और तनाव विश्लेषण',
    operationalTelemetry: 'सिस्टम टेलीमेट्री', verificationLatency: 'वेरिफिकेशन और लेटेंसी', inputGuard: 'इनपुट गार्ड', hybridSearch: 'हाइब्रिड सर्च', claimVerifier: 'क्लेम वेरिफ़ायर', agentSynthesis: 'एजेंट निष्कर्ष',
    adversarialControls: 'एडवर्सरियल सुरक्षा', quarantineShield: 'क्वारंटीन और इंजेक्शन सुरक्षा', calibrationUnavailable: 'कैलिब्रेशन डेटा उपलब्ध नहीं है।', portfolioUnavailable: 'पोर्टफोलियो जोखिम डेटा उपलब्ध नहीं है।',
    nseSession: 'NSE सत्र', redTeam: 'रेड टीम', pipeline: 'पाइपलाइन', rbiRate25: 'RBI +25 bps', rbiRate50: 'RBI +50 bps', crude15: 'क्रूड +15%', fiiOutflow: 'FII आउटफ़्लो',
  },
  kn: {
    marketLabel: 'ಭಾರತೀಯ ಮಾರುಕಟ್ಟೆ ಮಾನಿಟರ್', marketTitle: 'ಚಲನೆಯಲ್ಲಿರುವ ಮಾರುಕಟ್ಟೆ', marketRefresh: 'ಮತ್ತೆ ಲೋಡ್', intradayChart: 'ಇಂಟ್ರಾಡೇ ಚಾರ್ಟ್', sessionClock: 'NSE ಮಾರುಕಟ್ಟೆ ಸಮಯ', sessionPhases: 'ಮಾರುಕಟ್ಟೆ ಹಂತಗಳು',
    preOpen: 'ಪ್ರೀ-ಓಪನ್', continuousTrading: 'ನಿರಂತರ ವಹಿವಾಟು', closingSession: 'ಕ್ಲೋಸಿಂಗ್ ಸೆಷನ್', open: 'ಓಪನ್', dayHigh: 'ದಿನದ ಗರಿಷ್ಠ', dayLow: 'ದಿನದ ಕನಿಷ್ಠ', volume: 'ವಾಲ್ಯೂಮ್',
    calibrationQuality: 'ಮಾದರಿಯ ಗುಣಮಟ್ಟ', calibrationCurve: 'ಕ್ಯಾಲಿಬ್ರೇಷನ್ ವಿಶ್ವಾಸಾರ್ಹತಾ ವಕ್ರ', lowerIsBetter: 'ಕಡಿಮೆ ಉತ್ತಮ', bucketWeighted: 'ಬಕೆಟ್ ತೂಕಿತ', claimPassRate: 'ಕ್ಲೇಮ್ ಪಾಸ್ ದರ', notMeasured: 'ಅಳೆಯಲಾಗಿಲ್ಲ',
    macroTransmission: 'ಮ್ಯಾಕ್ರೋ ಪರಿಣಾಮ', sectorSensitivity: 'ವಲಯ ಸಂವೇದನಾಶೀಲತೆ', sensitivityScale: 'ಸಂವೇದನಾಶೀಲತೆ ಮಾಪಕ', portfolioRisk: 'ಪೋರ್ಟ್‌ಫೋಲಿಯೊ ಅಪಾಯ', tailRiskStress: 'ಟೇಲ್ ರಿಸ್ಕ್ ಮತ್ತು ಒತ್ತಡ ವಿಶ್ಲೇಷಣೆ',
    operationalTelemetry: 'ಕಾರ್ಯಾಚರಣೆ ಟೆಲಿಮೆಟ್ರಿ', verificationLatency: 'ಪರಿಶೀಲನೆ ಮತ್ತು ಲೇಟೆನ್ಸಿ', inputGuard: 'ಇನ್‌ಪುಟ್ ಗಾರ್ಡ್', hybridSearch: 'ಹೈಬ್ರಿಡ್ ಹುಡುಕಾಟ', claimVerifier: 'ಕ್ಲೇಮ್ ಪರಿಶೀಲಕ', agentSynthesis: 'ಏಜೆಂಟ್ ಸಂಯೋಜನೆ',
    adversarialControls: 'ಪ್ರತಿಕೂಲ ಇನ್‌ಪುಟ್ ರಕ್ಷಣೆ', quarantineShield: 'ಕ್ವಾರಂಟೈನ್ ಮತ್ತು ಇಂಜೆಕ್ಷನ್ ರಕ್ಷಣೆ', calibrationUnavailable: 'ಕ್ಯಾಲಿಬ್ರೇಷನ್ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ.', portfolioUnavailable: 'ಪೋರ್ಟ್‌ಫೋಲಿಯೊ ಅಪಾಯದ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ.',
    nseSession: 'NSE ಸೆಷನ್', redTeam: 'ರೆಡ್ ಟೀಮ್', pipeline: 'ಪೈಪ್‌ಲೈನ್', rbiRate25: 'RBI +25 bps', rbiRate50: 'RBI +50 bps', crude15: 'ಕ್ರೂಡ್ +15%', fiiOutflow: 'FII ಹೊರಹರಿವು',
  },
  mr: {
    marketLabel: 'भारतीय बाजार मॉनिटर', marketTitle: 'बाजाराची हालचाल', marketRefresh: 'रिफ्रेश', intradayChart: 'इंट्राडे चार्ट', sessionClock: 'NSE सत्र घड्याळ', sessionPhases: 'सत्राचे टप्पे',
    preOpen: 'प्री-ओपन', continuousTrading: 'सतत व्यवहार', closingSession: 'क्लोजिंग सत्र', open: 'ओपन', dayHigh: 'दिवसभरातील उच्चांक', dayLow: 'दिवसभरातील नीचांक', volume: 'व्हॉल्यूम',
    calibrationQuality: 'मॉडेल गुणवत्ता', calibrationCurve: 'कॅलिब्रेशन विश्वासार्हता वक्र', lowerIsBetter: 'कमी चांगले', bucketWeighted: 'बकेट-भारित', claimPassRate: 'क्लेम पास दर', notMeasured: 'मोजलेले नाही',
    macroTransmission: 'मॅक्रो परिणाम', sectorSensitivity: 'क्षेत्र संवेदनशीलता', sensitivityScale: 'संवेदनशीलता माप', portfolioRisk: 'पोर्टफोलिओ जोखीम', tailRiskStress: 'टेल-रिस्क आणि ताण विश्लेषण',
    operationalTelemetry: 'ऑपरेशनल टेलिमेट्री', verificationLatency: 'पडताळणी आणि लेटन्सी', inputGuard: 'इनपुट गार्ड', hybridSearch: 'हायब्रिड शोध', claimVerifier: 'क्लेम पडताळणी', agentSynthesis: 'एजंट निष्कर्ष',
    adversarialControls: 'अॅडव्हर्सरियल सुरक्षा', quarantineShield: 'क्वारंटीन आणि इंजेक्शन सुरक्षा', calibrationUnavailable: 'कॅलिब्रेशन डेटा उपलब्ध नाही.', portfolioUnavailable: 'पोर्टफोलिओ जोखीम डेटा उपलब्ध नाही.',
    nseSession: 'NSE सत्र', redTeam: 'रेड टीम', pipeline: 'पाइपलाइन', rbiRate25: 'RBI +25 bps', rbiRate50: 'RBI +50 bps', crude15: 'क्रूड +15%', fiiOutflow: 'FII आउटफ्लो',
  },
};

export function getUiText(language: SupportedLanguage, key: UiCopyKey): string {
  return COPY[language][key];
}
