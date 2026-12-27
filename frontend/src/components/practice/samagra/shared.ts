// PYQ Samagra: types and page text shared by its sections. Product text is proper English or Hindi.

export type Lang = 'en' | 'hi';
export interface Named { id: string; en: string; hi: string }
export interface Count { total: number; byYear: Record<string, number> }
export interface Topic extends Named, Count {}
export interface Subject extends Topic { topics: Topic[] }
export interface Hot extends Named, Count { topic: Named | null; years: number }
export interface Paper { exam: string; year: number; count: number }
export interface Overview {
  exam: string | null; total: number; years: number[]; subjects: Subject[];
  exams: { code: string; en: string; hi: string; count: number }[];
  papers?: Paper[]; hot?: Hot[]; topicCount?: number;
}
export interface Item {
  id: string; exam: string | null; year: number; difficulty: number | null;
  subject: Named | null; topic: Named | null; microTopic: Named | null;
  questionText: string; questionTextHi: string | null; questionImageUrl: string | null;
  options: Record<string, string>; optionsHi: Record<string, string | null>;
  correctAnswer: string; explanation: string | null; explanationHi: string | null;
  mine: { attempts: number; correct: number; lastCorrect: boolean | null } | null;
  saved: boolean;
}
export type Status = 'all' | 'new' | 'wrong' | 'right' | 'saved';
export interface Page { total: number; page: number; pages: number; pageSize: number; counts: Record<Status, number>; items: Item[] }
export interface TreeNode { id: string; level: 1 | 2 | 3; en: string; hi: string; count: number; children?: TreeNode[] }

export interface Filters { year: number | null; node: Named | null; q: string; status: Status; sort: 'new' | 'old' }
export const NO_FILTERS: Filters = { year: null, node: null, q: '', status: 'all', sort: 'new' };

/** Minutes for a full paper: UPSC gives 2 hours for 100 questions, the state papers 2 hours for 150. */
export function paperMinutes(exam: string, count: number): number {
  const perQuestion = exam === 'UPSC' ? 1.2 : 0.8;
  return Math.min(180, Math.max(10, Math.round(count * perQuestion)));
}

/** Page addresses: one page for every exam and every exam year, so each can be found in search. */
export const samagraPath = (exam?: string | null, year?: number | null) =>
  !exam ? '/pyq-samagra' : `/pyq-samagra/${exam.toLowerCase()}${year ? `/${year}` : ''}`;

export const TEXT = {
  en: {
    badge: 'PYQ Samagra',
    title: 'Every previous year question, sorted by topic and year',
    lead: 'Prelims questions of UPSC, BPSC, UPPSC and other state exams with official answers. Answer them one by one, take a full year paper against the clock, or see which topics come back every year.',
    examTitle: (exam: string) => `${exam} previous year questions, by topic and year`,
    examLead: (exam: string) => `Every ${exam} Prelims question with the official answer, sorted by subject, topic and micro-topic. Answer them one by one, take a full year paper against the clock, or see which topics ${exam} asks every year.`,
    yearTitle: (exam: string, year: number) => `${exam} Prelims ${year} questions with answers`,
    yearLead: (exam: string, year: number) => `All questions of the ${exam} Prelims ${year} paper with the official answers, sorted by subject and topic. Answer them one by one, or take the whole ${year} paper as a timed test.`,
    statQuestions: 'questions', statPapers: 'year papers', statTopics: 'micro-topics', statExams: 'exams',
    allExams: 'All exams',
    tabs: { questions: 'Questions', papers: 'Year papers', trends: 'Topic trends', hot: 'Most asked' },
    // Explorer
    search: 'Search the questions (for example: monsoon, Article 21)', year: 'Year', allYears: 'All years',
    topic: 'Subject or topic', allTopics: 'All subjects', clear: 'Clear filters', sortNew: 'Newest first', sortOld: 'Oldest first',
    status: { all: 'All', new: 'Not tried', wrong: 'Got wrong', right: 'Got right', saved: 'Saved' },
    modePractice: 'Answer mode', modeRead: 'Read mode',
    modeHint: { practice: 'Choose an option to check your answer.', read: 'Answers and explanations are shown.' },
    shown: 'questions', session: 'This visit', answered: 'answered', right: 'right',
    answer: 'Answer', explanation: 'Explanation', noExplanation: 'An explanation for this question is being written.',
    show: 'Show answer', hide: 'Hide answer', save: 'Save', saved: 'Saved', correct: 'Correct', wrong: 'Not correct',
    lastRight: 'You got it right', lastWrong: 'You got it wrong', tries: (n: number) => (n === 1 ? '1 try' : `${n} tries`),
    practiseThese: 'Practise these as a timed test', prev: 'Previous', next: 'Next', page: 'Page',
    none: 'No questions match these filters.', loginTitle: 'Log in to read and answer the questions',
    loginPoints: ['Official answers, with explanations', 'Your record on every question: right, wrong or not tried', 'Save questions and come back to them', 'Wrong answers return in your review queue'],
    loginBtn: 'Log in (free)', langLabel: 'Question language', filters: 'Filters',
    // Papers
    papersLead: 'Take a whole paper with the real number of questions and time, or read it question by question.',
    take: 'Take the test', read: 'Read', minutes: 'min', questions: 'questions',
    // Trends
    trendsLead: 'How many questions each subject and topic got in each year. Click a subject to open its topics, or a number to read those questions.',
    subject: 'Subject', total: 'Total', less: 'Fewer', more: 'More',
    // Hot
    hotLead: 'Micro-topics asked in the most years. A topic that comes back year after year is worth revising first.',
    askedIn: (n: number, of: number) => `Asked in ${n} of ${of} years`, practise: 'Practise',
    empty: 'Previous year questions are being added. Please check back soon.',
    error: 'PYQ Samagra could not load. Please refresh the page.', builder: 'Build your own practice test', progress: 'My progress',
    loginToTake: 'Log in to take the test.', starting: 'Preparing the test…',
  },
  hi: {
    badge: 'पीवाईक्यू समग्र',
    title: 'पिछले वर्षों का हर प्रश्न, टॉपिक और वर्ष के अनुसार',
    lead: 'यूपीएससी, बीपीएससी, यूपीपीएससी और अन्य राज्य परीक्षाओं के प्रारंभिक परीक्षा के प्रश्न, आधिकारिक उत्तरों के साथ। प्रश्नों को एक-एक करके हल करें, किसी वर्ष का पूरा प्रश्न पत्र समय के साथ दें, या देखें कि कौन-से टॉपिक हर वर्ष पूछे जाते हैं।',
    examTitle: (exam: string) => `${exam} के पिछले वर्षों के प्रश्न, टॉपिक और वर्ष के अनुसार`,
    examLead: (exam: string) => `${exam} प्रारंभिक परीक्षा का हर प्रश्न आधिकारिक उत्तर के साथ, विषय, टॉपिक और सूक्ष्म टॉपिक के अनुसार। प्रश्नों को एक-एक करके हल करें, किसी वर्ष का पूरा प्रश्न पत्र समय के साथ दें, या देखें कि ${exam} हर वर्ष किन टॉपिक से प्रश्न पूछता है।`,
    yearTitle: (exam: string, year: number) => `${exam} प्रारंभिक परीक्षा ${year} के प्रश्न, उत्तर सहित`,
    yearLead: (exam: string, year: number) => `${exam} प्रारंभिक परीक्षा ${year} के प्रश्न पत्र के सभी प्रश्न आधिकारिक उत्तरों के साथ, विषय और टॉपिक के अनुसार। प्रश्नों को एक-एक करके हल करें, या ${year} का पूरा प्रश्न पत्र समयबद्ध टेस्ट के रूप में दें।`,
    statQuestions: 'प्रश्न', statPapers: 'वर्षवार प्रश्न पत्र', statTopics: 'सूक्ष्म टॉपिक', statExams: 'परीक्षाएँ',
    allExams: 'सभी परीक्षाएँ',
    tabs: { questions: 'प्रश्न', papers: 'वर्षवार प्रश्न पत्र', trends: 'टॉपिक का रुझान', hot: 'सबसे अधिक पूछे गए' },
    search: 'प्रश्नों में खोजें (जैसे: मानसून, अनुच्छेद 21)', year: 'वर्ष', allYears: 'सभी वर्ष',
    topic: 'विषय या टॉपिक', allTopics: 'सभी विषय', clear: 'फ़िल्टर हटाएँ', sortNew: 'नए पहले', sortOld: 'पुराने पहले',
    status: { all: 'सभी', new: 'हल नहीं किए', wrong: 'गलत हुए', right: 'सही हुए', saved: 'सहेजे गए' },
    modePractice: 'उत्तर मोड', modeRead: 'पठन मोड',
    modeHint: { practice: 'अपना उत्तर जाँचने के लिए कोई विकल्प चुनें।', read: 'उत्तर और व्याख्या दिखाई जा रही है।' },
    shown: 'प्रश्न', session: 'इस बार', answered: 'हल किए', right: 'सही',
    answer: 'उत्तर', explanation: 'व्याख्या', noExplanation: 'इस प्रश्न की व्याख्या लिखी जा रही है।',
    show: 'उत्तर देखें', hide: 'उत्तर छिपाएँ', save: 'सहेजें', saved: 'सहेजा गया', correct: 'सही', wrong: 'सही नहीं',
    lastRight: 'आपने सही उत्तर दिया था', lastWrong: 'आपका उत्तर गलत था', tries: (n: number) => `${n} प्रयास`,
    practiseThese: 'इन प्रश्नों का समयबद्ध टेस्ट दें', prev: 'पिछला', next: 'अगला', page: 'पृष्ठ',
    none: 'इन फ़िल्टर से कोई प्रश्न नहीं मिला।', loginTitle: 'प्रश्न पढ़ने और हल करने के लिए लॉग इन करें',
    loginPoints: ['आधिकारिक उत्तर, व्याख्या के साथ', 'हर प्रश्न पर आपका रिकॉर्ड: सही, गलत या हल नहीं किया', 'प्रश्न सहेजें और बाद में दोबारा देखें', 'गलत उत्तर वाले प्रश्न आपके दोहराव में लौटते हैं'],
    loginBtn: 'लॉग इन करें (निःशुल्क)', langLabel: 'प्रश्न की भाषा', filters: 'फ़िल्टर',
    papersLead: 'पूरा प्रश्न पत्र असली प्रश्न संख्या और समय के साथ दें, या उसे प्रश्नवार पढ़ें।',
    take: 'टेस्ट दें', read: 'पढ़ें', minutes: 'मिनट', questions: 'प्रश्न',
    trendsLead: 'हर वर्ष किस विषय और टॉपिक से कितने प्रश्न पूछे गए। टॉपिक देखने के लिए विषय पर क्लिक करें, या प्रश्न पढ़ने के लिए किसी संख्या पर।',
    subject: 'विषय', total: 'कुल', less: 'कम', more: 'अधिक',
    hotLead: 'वे सूक्ष्म टॉपिक जो सबसे अधिक वर्षों में पूछे गए। जो टॉपिक बार-बार लौटता है, उसे पहले दोहराना लाभदायक है।',
    askedIn: (n: number, of: number) => `${of} में से ${n} वर्षों में पूछा गया`, practise: 'अभ्यास करें',
    empty: 'पिछले वर्षों के प्रश्न जोड़े जा रहे हैं। कृपया थोड़ी देर बाद देखें।',
    error: 'पीवाईक्यू समग्र लोड नहीं हो सका। कृपया पेज दोबारा खोलें।', builder: 'अपना अभ्यास टेस्ट बनाएँ', progress: 'मेरी प्रगति',
    loginToTake: 'टेस्ट देने के लिए लॉग इन करें।', starting: 'टेस्ट तैयार हो रहा है…',
  },
};

export type Text = typeof TEXT.en;
export const nameOf = (lang: Lang) => (n: { en: string; hi: string }) => (lang === 'hi' ? n.hi : n.en);
