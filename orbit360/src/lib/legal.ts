// Plain statements of what the site does. Review before launch; update if the site starts doing more.
import type { Lang } from './i18n';

export type Doc = { title: string; intro: string; sections: { h: string; p: string[] }[] };
type Key = 'about' | 'privacy' | 'terms';

const docs: Record<Key, Record<Lang, Doc>> = {
  about: {
    en: {
      title: 'About Orbit360',
      intro: 'Orbit360 is a free current-affairs website for aspirants preparing for UPSC, BPSC, UPPSC and other State PCS exams. It is an initiative of Final Attempt.',
      sections: [
        { h: 'What you will find here', p: ['A daily edition of the news that matters for the exam, each story explained with why it is in the news, Prelims facts and the Mains angle.', 'Weekly, monthly and yearly compilations, a daily quiz with explained answers, places in the news, explainer videos, and separate pages for Bihar, Uttar Pradesh and Arunachal Pradesh.'] },
        { h: 'Who prepares it', p: ['The Final Attempt editorial team selects, writes and checks the content. Every story is available in English, and in Hindi wherever the Hindi version has been prepared.'] },
        { h: 'Free for everyone', p: ['Everything on Orbit360 is free. You can read without an account. If you sign in with your Final Attempt account, your bookmarks and reading streak stay with you on every device.'] },
      ],
    },
    hi: {
      title: 'Orbit360 के बारे में',
      intro: 'Orbit360 UPSC, BPSC, UPPSC और अन्य राज्य PCS परीक्षाओं की तैयारी कर रहे अभ्यर्थियों के लिए निःशुल्क करेंट अफेयर्स वेबसाइट है। यह फ़ाइनल अटेम्प्ट की पहल है।',
      sections: [
        { h: 'यहाँ क्या मिलेगा', p: ['परीक्षा के लिए ज़रूरी ख़बरों का दैनिक अंक, जिसमें हर ख़बर के साथ चर्चा में क्यों, प्रारंभिक परीक्षा तथ्य और मुख्य परीक्षा दृष्टिकोण दिया जाता है।', 'साप्ताहिक, मासिक और वार्षिक संकलन, उत्तरों की व्याख्या के साथ दैनिक क्विज़, चर्चित स्थल, व्याख्या वीडियो, और बिहार, उत्तर प्रदेश तथा अरुणाचल प्रदेश के लिए अलग पृष्ठ।'] },
        { h: 'सामग्री कौन तैयार करता है', p: ['फ़ाइनल अटेम्प्ट की संपादकीय टीम सामग्री चुनती, लिखती और जाँचती है। हर ख़बर अंग्रेज़ी में उपलब्ध है, और जहाँ हिंदी संस्करण तैयार है वहाँ हिंदी में भी।'] },
        { h: 'सबके लिए निःशुल्क', p: ['Orbit360 पर सब कुछ निःशुल्क है। बिना खाते के पढ़ा जा सकता है। फ़ाइनल अटेम्प्ट खाते से लॉगिन करने पर आपके सहेजे गए लेख और पढ़ने की लय हर डिवाइस पर साथ रहते हैं।'] },
      ],
    },
  },
  privacy: {
    en: {
      title: 'Privacy policy',
      intro: 'This page explains what Orbit360 stores about you and why. Orbit360 is run by Final Attempt.',
      sections: [
        { h: 'Reading without an account', p: ['You can read every page without signing in. We do not ask for your name, email or phone number to read.', 'Like any website, our servers record technical details of each request, such as the IP address and the page asked for. We use these to keep the site running and secure, and to limit very heavy use of search. We do not sell them or use them for advertising.'] },
        { h: 'If you sign in', p: ['You can sign in with your Final Attempt account. We then receive your account ID, name and email from Final Attempt.', 'We store the articles you bookmark, the days on which you read (to show your reading streak), and your quiz answers and scores. Quiz attempts are saved to your Final Attempt account.', 'A sign-in cookie keeps you signed in on this site. It is set only after you sign in and is removed when you sign out.'] },
        { h: 'Other services', p: ['There is no advertising and no third-party analytics on Orbit360 at present. Fonts are served from our own servers.', 'Videos open on YouTube, where YouTube’s own privacy policy applies. Some full-screen quiz papers open on the Final Attempt website.'] },
        { h: 'Your choices', p: ['You can remove a bookmark at any time. To have your Orbit360 data deleted, or for any question about this policy, contact Final Attempt through finalattemptias.com.'] },
        { h: 'Changes', p: ['If this policy changes, the new version will be posted on this page.'] },
      ],
    },
    hi: {
      title: 'गोपनीयता नीति',
      intro: 'यह पृष्ठ बताता है कि Orbit360 आपके बारे में क्या रखता है और क्यों। Orbit360 का संचालन फ़ाइनल अटेम्प्ट करता है।',
      sections: [
        { h: 'बिना खाते के पढ़ना', p: ['हर पृष्ठ बिना लॉगिन के पढ़ा जा सकता है। पढ़ने के लिए हम आपका नाम, ईमेल या फ़ोन नंबर नहीं माँगते।', 'हर वेबसाइट की तरह हमारे सर्वर हर अनुरोध का तकनीकी विवरण दर्ज करते हैं, जैसे IP पता और माँगा गया पृष्ठ। इनका उपयोग साइट चलाने, उसे सुरक्षित रखने और खोज के अत्यधिक उपयोग को सीमित करने के लिए होता है। हम इन्हें न बेचते हैं, न विज्ञापन के लिए उपयोग करते हैं।'] },
        { h: 'लॉगिन करने पर', p: ['आप अपने फ़ाइनल अटेम्प्ट खाते से लॉगिन कर सकते हैं। तब हमें फ़ाइनल अटेम्प्ट से आपकी खाता ID, नाम और ईमेल मिलते हैं।', 'हम आपके सहेजे गए लेख, वे दिन जब आपने पढ़ा (पढ़ने की लय दिखाने के लिए), और आपके क्विज़ उत्तर व स्कोर रखते हैं। क्विज़ के प्रयास आपके फ़ाइनल अटेम्प्ट खाते में सहेजे जाते हैं।', 'लॉगिन बनाए रखने के लिए इस साइट पर एक कुकी रखी जाती है। यह लॉगिन के बाद ही रखी जाती है और लॉगआउट करने पर हट जाती है।'] },
        { h: 'अन्य सेवाएँ', p: ['अभी Orbit360 पर न विज्ञापन हैं, न किसी तीसरे पक्ष का एनालिटिक्स। फ़ॉन्ट हमारे अपने सर्वर से आते हैं।', 'वीडियो YouTube पर खुलते हैं, जहाँ YouTube की अपनी गोपनीयता नीति लागू होती है। कुछ पूर्ण-स्क्रीन क्विज़ प्रश्नपत्र फ़ाइनल अटेम्प्ट की वेबसाइट पर खुलते हैं।'] },
        { h: 'आपके विकल्प', p: ['सहेजा गया लेख आप कभी भी हटा सकते हैं। अपना Orbit360 डेटा हटवाने या इस नीति से जुड़े किसी प्रश्न के लिए finalattemptias.com के माध्यम से फ़ाइनल अटेम्प्ट से संपर्क करें।'] },
        { h: 'बदलाव', p: ['इस नीति में बदलाव होने पर नया संस्करण इसी पृष्ठ पर प्रकाशित किया जाएगा।'] },
      ],
    },
  },
  terms: {
    en: {
      title: 'Terms of use',
      intro: 'By using Orbit360 you agree to these terms.',
      sections: [
        { h: 'Use of the content', p: ['You may read, print and share links to Orbit360 pages for your own study. Please do not copy the content in bulk, republish it, or sell it without written permission from Final Attempt.'] },
        { h: 'Accuracy', p: ['We take care to keep the content correct and up to date, but mistakes can happen. For official facts, figures and notifications, always check the original government or commission source. Orbit360 is not linked to UPSC or any State Public Service Commission.'] },
        { h: 'Accounts', p: ['Signing in uses your Final Attempt account, and the Final Attempt terms apply to that account. Please keep your sign-in details to yourself.'] },
        { h: 'Fair use', p: ['Do not try to disrupt the site, collect its content with automated tools, or get around its limits.'] },
        { h: 'Changes', p: ['These terms may be updated. The current version is always on this page.'] },
      ],
    },
    hi: {
      title: 'उपयोग की शर्तें',
      intro: 'Orbit360 का उपयोग करके आप इन शर्तों से सहमत होते हैं।',
      sections: [
        { h: 'सामग्री का उपयोग', p: ['अपनी पढ़ाई के लिए आप Orbit360 के पृष्ठ पढ़ सकते हैं, छाप सकते हैं और उनके लिंक साझा कर सकते हैं। फ़ाइनल अटेम्प्ट की लिखित अनुमति के बिना सामग्री की बड़े पैमाने पर नकल, पुनर्प्रकाशन या बिक्री न करें।'] },
        { h: 'सटीकता', p: ['हम सामग्री को सही और अद्यतन रखने का ध्यान रखते हैं, फिर भी भूल हो सकती है। आधिकारिक तथ्यों, आँकड़ों और अधिसूचनाओं के लिए हमेशा मूल सरकारी या आयोग का स्रोत देखें। Orbit360 का UPSC या किसी राज्य लोक सेवा आयोग से कोई संबंध नहीं है।'] },
        { h: 'खाते', p: ['लॉगिन आपके फ़ाइनल अटेम्प्ट खाते से होता है, और उस खाते पर फ़ाइनल अटेम्प्ट की शर्तें लागू होती हैं। अपनी लॉगिन जानकारी किसी से साझा न करें।'] },
        { h: 'उचित उपयोग', p: ['साइट में बाधा डालने, स्वचालित उपकरणों से उसकी सामग्री इकट्ठा करने या उसकी सीमाओं से बचने का प्रयास न करें।'] },
        { h: 'बदलाव', p: ['ये शर्तें बदली जा सकती हैं। वर्तमान संस्करण हमेशा इसी पृष्ठ पर रहेगा।'] },
      ],
    },
  },
};

export const legal = (key: Key, lang: Lang) => docs[key][lang];
export type LegalKey = Key;
