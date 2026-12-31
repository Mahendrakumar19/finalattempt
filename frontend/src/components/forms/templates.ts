// Ready forms to start from. Every text can be changed in the form maker.
import type { FormContent, FormQuestion, QuestionType } from './types';

export type FormDefinition = FormContent & { closesOn: string; maxResponses: number; oncePerMobile: boolean };
let made = 0;
export const newId = () => `${Date.now().toString(36)}${(made++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const newOption = (text = '', text_hi = '') => ({ id: newId(), text, text_hi });
export const newQuestion = (type: QuestionType, label = '', label_hi = '', more: Partial<FormQuestion> = {}): FormQuestion =>
  ({ id: newId(), type, label, label_hi, help: '', help_hi: '', required: false, options: [], other: false, leadExam: false, showIf: null, ...more });

const must = { required: true };
const name = () => newQuestion('NAME', 'Your name', 'आपका नाम', must), mobile = () => newQuestion('MOBILE', 'Mobile number', 'मोबाइल नंबर', must);
const exam = () => newQuestion('DROPDOWN', 'Which exam are you preparing for?', 'आप किस परीक्षा की तैयारी कर रहे हैं?', { ...must, leadExam: true, options: [['UPSC', 'UPSC'], ['BPSC', 'BPSC'], ['UPPSC', 'UPPSC'], ['Other State PCS', 'अन्य राज्य PCS']].map(([a, b]) => newOption(a, b)) });
const yesNo = () => [newOption('Yes', 'हाँ'), newOption('No', 'नहीं')];
const base = (d: Partial<FormDefinition>): FormDefinition => ({ title: '', title_hi: '', intro: '', intro_hi: '', thanks: '', thanks_hi: '', closesOn: '', maxResponses: 0, makeLeads: false, oncePerMobile: false, questions: [], ...d });

export const TEMPLATES: { name: string; about: string; make: () => FormDefinition }[] = [
  { name: 'Blank form', about: 'Start with a name and a mobile number.', make: () => base({ title: 'New form', title_hi: '', makeLeads: true, questions: [name(), mobile()] }) },
  {
    name: 'Course enquiry', about: 'Exam, class mode and doubts of a new student. Goes to Leads.',
    make: () => base({
      title: 'Course Enquiry', title_hi: 'कोर्स की जानकारी', intro: 'Tell us about your preparation. Our team will help you choose the right course.', intro_hi: 'अपनी तैयारी के बारे में बताएँ। हमारी टीम सही कोर्स चुनने में आपकी मदद करेगी।',
      thanks: 'Our team will contact you soon.', thanks_hi: 'हमारी टीम जल्द ही आपसे संपर्क करेगी।', makeLeads: true,
      questions: [name(), mobile(), newQuestion('EMAIL', 'Email', 'ईमेल'), exam(),
        newQuestion('CHOICE', 'How would you like to study?', 'आप कैसे पढ़ना चाहते हैं?', { options: [newOption('Online', 'ऑनलाइन'), newOption('Offline', 'ऑफ़लाइन')] }),
        newQuestion('SHORT', 'Your city', 'आपका शहर'), newQuestion('LONG', 'What would you like to know?', 'आप क्या जानना चाहते हैं?')],
    }),
  },
  {
    name: 'Preparation survey', about: 'Exam, stage and difficult subjects of students. Goes to Leads.',
    make: () => {
      const coaching = newQuestion('CHOICE', 'Have you joined any coaching?', 'क्या आपने कोई कोचिंग ली है?', { ...must, options: yesNo() });
      return base({
        title: 'Exam Preparation Survey', title_hi: 'परीक्षा की तैयारी पर सर्वेक्षण', intro: 'Your answers help us make better classes and study material.', intro_hi: 'आपके उत्तर बेहतर कक्षाएँ और अध्ययन सामग्री बनाने में हमारी मदद करते हैं।', makeLeads: true,
        questions: [exam(), newQuestion('CHOICE', 'How long have you been preparing?', 'आप कितने समय से तैयारी कर रहे हैं?', { options: [newOption('Just starting', 'अभी शुरू कर रहे हैं'), newOption('Less than 1 year', '1 वर्ष से कम'), newOption('1 to 2 years', '1 से 2 वर्ष'), newOption('More than 2 years', '2 वर्ष से अधिक')] }),
          newQuestion('MULTI', 'Which subjects do you find difficult?', 'आपको कौन-से विषय कठिन लगते हैं?', { other: true, options: [['Polity', 'राजव्यवस्था'], ['Economy', 'अर्थव्यवस्था'], ['History', 'इतिहास'], ['Geography', 'भूगोल'], ['Science and Technology', 'विज्ञान एवं प्रौद्योगिकी'], ['Current Affairs', 'करेंट अफेयर्स'], ['CSAT', 'CSAT'], ['Answer writing', 'उत्तर लेखन']].map(([a, b]) => newOption(a, b)) }),
          coaching, newQuestion('SHORT', 'Which coaching?', 'कौन-सी कोचिंग?', { showIf: { q: coaching.id, options: [coaching.options[0].id] } }),
          newQuestion('LONG', 'What help do you need most?', 'आपको सबसे अधिक किस मदद की आवश्यकता है?'), name(), mobile()],
      });
    },
  },
  {
    name: 'Seminar registration', about: 'Names for a class or seminar, one for each mobile number. Goes to Leads.',
    make: () => base({
      title: 'Seminar Registration', title_hi: 'सेमिनार पंजीकरण', intro: 'Write the date, time and place here.', intro_hi: 'यहाँ तिथि, समय और स्थान लिखें।', thanks: 'Your seat is registered.', thanks_hi: 'आपका पंजीकरण हो गया है।', makeLeads: true, oncePerMobile: true,
      questions: [name(), mobile(), exam(), newQuestion('CHOICE', 'How will you attend?', 'आप कैसे शामिल होंगे?', { ...must, options: [newOption('In person', 'स्वयं आकर'), newOption('Online', 'ऑनलाइन')] }), newQuestion('LONG', 'A question for the speaker', 'वक्ता के लिए प्रश्न')],
    }),
  },
  {
    name: 'Class feedback', about: 'Ratings of a class or course, without names. Does not go to Leads.',
    make: () => base({
      title: 'Class Feedback', title_hi: 'कक्षा पर प्रतिक्रिया', intro: 'You do not need to give your name.', intro_hi: 'अपना नाम देने की आवश्यकता नहीं है।',
      questions: [newQuestion('SHORT', 'Which class or subject?', 'कौन-सी कक्षा या विषय?', must), newQuestion('RATING', 'How well was it explained?', 'कितनी अच्छी तरह समझाया गया?', must), newQuestion('RATING', 'How good were the notes?', 'नोट्स कैसे थे?'),
        newQuestion('CHOICE', 'The speed of the class was', 'कक्षा की गति', { options: [newOption('Too slow', 'बहुत धीमी थी'), newOption('Just right', 'सही थी'), newOption('Too fast', 'बहुत तेज़ थी')] }), newQuestion('LONG', 'What should be better?', 'क्या बेहतर होना चाहिए?')],
    }),
  },
];
