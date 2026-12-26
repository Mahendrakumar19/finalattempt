// Final Attempt's own three-level topic tree for Prelims questions: subject → topic → micro-topic.
// Built from the UPSC CSE and BPSC Prelims syllabi and the areas their past papers keep returning to.
// Ids are stable and dot-separated ("pol.fr.writs"); never rename an id once questions are tagged with it,
// add a new one instead. Names: English and proper Hindi (no Hinglish).

export type TaxExam = 'UPSC' | 'BPSC';
export type TaxLevel = 1 | 2 | 3;

export interface TaxNode {
  id: string;          // full id, e.g. "pol.fr.writs"
  parentId: string | null;
  level: TaxLevel;
  en: string;
  hi: string;
  exams: TaxExam[];    // exams this node applies to
  sort: number;
}

type Raw = [string, string, string, Raw[]?];

const BOTH: TaxExam[] = ['UPSC', 'BPSC'];

// [localId, English, Hindi, children]
const TREE: Array<{ exams: TaxExam[]; node: Raw }> = [
  { exams: BOTH, node: ['pol', 'Polity and Governance', 'राजव्यवस्था एवं शासन', [
    ['basics', 'Constitution: making and features', 'संविधान: निर्माण एवं विशेषताएँ', [
      ['history', 'Constitutional history (1773–1947 Acts)', 'संवैधानिक इतिहास (1773–1947 के अधिनियम)'],
      ['assembly', 'Constituent Assembly', 'संविधान सभा'],
      ['sources', 'Sources and borrowed features', 'संविधान के स्रोत'],
      ['preamble', 'Preamble', 'प्रस्तावना'],
      ['schedules', 'Schedules and parts', 'अनुसूचियाँ एवं भाग'],
      ['basic-structure', 'Basic structure doctrine', 'मूल ढाँचे का सिद्धांत'],
      ['union-territory', 'Union and its territory (Art. 1–4)', 'संघ एवं उसका राज्यक्षेत्र (अनु. 1–4)'],
      ['citizenship', 'Citizenship', 'नागरिकता'],
    ]],
    ['fr', 'Fundamental Rights', 'मौलिक अधिकार', [
      ['equality', 'Right to equality (Art. 14–18)', 'समानता का अधिकार (अनु. 14–18)'],
      ['freedom', 'Freedoms under Art. 19', 'अनुच्छेद 19 की स्वतंत्रताएँ'],
      ['life-liberty', 'Life and personal liberty (Art. 20–22)', 'प्राण एवं दैहिक स्वतंत्रता (अनु. 20–22)'],
      ['exploitation-religion', 'Against exploitation and freedom of religion', 'शोषण के विरुद्ध एवं धार्मिक स्वतंत्रता'],
      ['cultural-edu', 'Cultural and educational rights', 'सांस्कृतिक एवं शैक्षिक अधिकार'],
      ['writs', 'Writs and constitutional remedies (Art. 32)', 'रिट एवं संवैधानिक उपचार (अनु. 32)'],
      ['limits', 'Limits on rights (Art. 31A–C, 33–35)', 'अधिकारों पर सीमाएँ (अनु. 31क–ग, 33–35)'],
    ]],
    ['dpsp-fd', 'Directive Principles and Fundamental Duties', 'नीति निदेशक तत्व एवं मूल कर्तव्य', [
      ['dpsp', 'Directive Principles of State Policy', 'राज्य के नीति निदेशक तत्व'],
      ['fr-vs-dpsp', 'Rights versus Directive Principles', 'मौलिक अधिकार बनाम नीति निदेशक तत्व'],
      ['duties', 'Fundamental Duties', 'मूल कर्तव्य'],
    ]],
    ['union-exec', 'Union Executive', 'संघीय कार्यपालिका', [
      ['president', 'President: election, powers, ordinances', 'राष्ट्रपति: निर्वाचन, शक्तियाँ, अध्यादेश'],
      ['vp', 'Vice-President', 'उपराष्ट्रपति'],
      ['pm-com', 'Prime Minister and Council of Ministers', 'प्रधानमंत्री एवं मंत्रिपरिषद'],
      ['ag', 'Attorney General', 'महान्यायवादी'],
    ]],
    ['parliament', 'Parliament', 'संसद', [
      ['composition', 'Composition and membership', 'गठन एवं सदस्यता'],
      ['officers', 'Speaker, Chairman and presiding officers', 'अध्यक्ष, सभापति एवं पीठासीन अधिकारी'],
      ['law-making', 'Law-making and joint sitting', 'विधि निर्माण एवं संयुक्त बैठक'],
      ['budget', 'Budget and financial procedure', 'बजट एवं वित्तीय प्रक्रिया'],
      ['devices', 'Parliamentary devices (motions, question hour)', 'संसदीय युक्तियाँ (प्रस्ताव, प्रश्नकाल)'],
      ['committees', 'Parliamentary committees', 'संसदीय समितियाँ'],
      ['privileges', 'Privileges and anti-defection law', 'विशेषाधिकार एवं दल-बदल विरोधी कानून'],
    ]],
    ['state', 'State Government', 'राज्य सरकार', [
      ['governor', 'Governor', 'राज्यपाल'],
      ['cm', 'Chief Minister and State Council of Ministers', 'मुख्यमंत्री एवं राज्य मंत्रिपरिषद'],
      ['legislature', 'State Legislature', 'राज्य विधानमंडल'],
      ['special', 'Special provisions for some states (Art. 371)', 'कुछ राज्यों के लिए विशेष उपबंध (अनु. 371)'],
      ['ut', 'Union Territories and Delhi', 'केंद्रशासित प्रदेश एवं दिल्ली'],
    ]],
    ['judiciary', 'Judiciary', 'न्यायपालिका', [
      ['sc', 'Supreme Court: jurisdiction and powers', 'सर्वोच्च न्यायालय: क्षेत्राधिकार एवं शक्तियाँ'],
      ['hc', 'High Courts and subordinate courts', 'उच्च न्यायालय एवं अधीनस्थ न्यायालय'],
      ['appointment', 'Appointment and removal of judges', 'न्यायाधीशों की नियुक्ति एवं पदच्युति'],
      ['review-pil', 'Judicial review, PIL and activism', 'न्यायिक पुनरावलोकन, जनहित याचिका एवं सक्रियता'],
      ['tribunals', 'Tribunals and Lok Adalats', 'अधिकरण एवं लोक अदालत'],
    ]],
    ['federal', 'Federalism and Centre–State relations', 'संघवाद एवं केंद्र–राज्य संबंध', [
      ['legislative', 'Legislative relations and the three lists', 'विधायी संबंध एवं तीन सूचियाँ'],
      ['admin-fin', 'Administrative and financial relations', 'प्रशासनिक एवं वित्तीय संबंध'],
      ['emergency', 'Emergency provisions', 'आपातकालीन उपबंध'],
      ['interstate', 'Inter-state relations and councils', 'अंतरराज्यीय संबंध एवं परिषदें'],
    ]],
    ['local', 'Local Government', 'स्थानीय शासन', [
      ['panchayat', 'Panchayati Raj (73rd Amendment)', 'पंचायती राज (73वाँ संशोधन)'],
      ['municipal', 'Urban local bodies (74th Amendment)', 'नगरीय स्थानीय निकाय (74वाँ संशोधन)'],
      ['scheduled-areas', 'Scheduled and tribal areas (PESA, 5th/6th Schedule)', 'अनुसूचित एवं जनजातीय क्षेत्र (पेसा, 5वीं/6ठी अनुसूची)'],
    ]],
    ['bodies', 'Constitutional and statutory bodies', 'संवैधानिक एवं वैधानिक निकाय', [
      ['eci', 'Election Commission and elections', 'निर्वाचन आयोग एवं चुनाव'],
      ['cag-fc', 'CAG and Finance Commission', 'नियंत्रक-महालेखापरीक्षक एवं वित्त आयोग'],
      ['psc', 'Public Service Commissions', 'लोक सेवा आयोग'],
      ['commissions', 'Commissions for SC, ST, OBC and minorities', 'अनुसूचित जाति, जनजाति, पिछड़ा वर्ग एवं अल्पसंख्यक आयोग'],
      ['statutory', 'NHRC, CIC, CVC, Lokpal and other statutory bodies', 'मानवाधिकार आयोग, सूचना आयोग, सतर्कता आयोग, लोकपाल एवं अन्य'],
    ]],
    ['amend-gov', 'Amendments and governance', 'संशोधन एवं शासन', [
      ['amendment', 'Amendment procedure and key amendments', 'संशोधन प्रक्रिया एवं प्रमुख संशोधन'],
      ['parties', 'Political parties and electoral reforms', 'राजनीतिक दल एवं चुनाव सुधार'],
      ['rti-citizen', 'RTI, citizen charters and e-governance', 'सूचना का अधिकार, नागरिक चार्टर एवं ई-शासन'],
      ['official-lang', 'Official language and other provisions', 'राजभाषा एवं अन्य उपबंध'],
    ]],
  ]] },

  { exams: BOTH, node: ['anc', 'Ancient India', 'प्राचीन भारत', [
    ['prehistory', 'Prehistory and Harappan civilisation', 'प्रागैतिहासिक काल एवं हड़प्पा सभ्यता', [
      ['stone-age', 'Stone Age cultures', 'पाषाणकालीन संस्कृतियाँ'],
      ['harappan-sites', 'Harappan sites and town planning', 'हड़प्पाई स्थल एवं नगर नियोजन'],
      ['harappan-life', 'Harappan economy, religion and script', 'हड़प्पाई अर्थव्यवस्था, धर्म एवं लिपि'],
    ]],
    ['vedic', 'Vedic period', 'वैदिक काल', [
      ['texts', 'Vedic literature', 'वैदिक साहित्य'],
      ['society', 'Vedic society, polity and economy', 'वैदिक समाज, राजव्यवस्था एवं अर्थव्यवस्था'],
      ['religion', 'Vedic religion and philosophy', 'वैदिक धर्म एवं दर्शन'],
    ]],
    ['religions', 'Buddhism, Jainism and other sects', 'बौद्ध धर्म, जैन धर्म एवं अन्य संप्रदाय', [
      ['buddhism', 'Buddhism: life, teachings, councils', 'बौद्ध धर्म: जीवन, शिक्षाएँ, संगीतियाँ'],
      ['jainism', 'Jainism: tirthankaras and teachings', 'जैन धर्म: तीर्थंकर एवं शिक्षाएँ'],
      ['other-sects', 'Ajivikas and other heterodox schools', 'आजीवक एवं अन्य नास्तिक संप्रदाय'],
      ['philosophy', 'Six schools of Indian philosophy', 'भारतीय दर्शन की छह शाखाएँ'],
    ]],
    ['mahajanapada-maurya', 'Mahajanapadas and the Mauryas', 'महाजनपद एवं मौर्य', [
      ['mahajanapadas', 'Mahajanapadas and rise of Magadha', 'महाजनपद एवं मगध का उत्कर्ष'],
      ['maurya-admin', 'Mauryan empire and administration', 'मौर्य साम्राज्य एवं प्रशासन'],
      ['ashoka', 'Ashoka: dhamma and inscriptions', 'अशोक: धम्म एवं अभिलेख'],
    ]],
    ['post-maurya-gupta', 'Post-Mauryan and Gupta age', 'मौर्योत्तर एवं गुप्त काल', [
      ['post-maurya', 'Shungas, Kushanas, Satavahanas, Indo-Greeks', 'शुंग, कुषाण, सातवाहन, हिंद-यवन'],
      ['sangam', 'Sangam age', 'संगम काल'],
      ['gupta', 'Gupta empire, society and science', 'गुप्त साम्राज्य, समाज एवं विज्ञान'],
      ['harsha', 'Harsha and post-Gupta kingdoms', 'हर्ष एवं गुप्तोत्तर राज्य'],
    ]],
    ['south-sources', 'Early medieval South and sources', 'आरंभिक मध्यकालीन दक्षिण एवं स्रोत', [
      ['pallava-chalukya', 'Pallavas, Chalukyas, Rashtrakutas', 'पल्लव, चालुक्य, राष्ट्रकूट'],
      ['chola', 'Cholas and their administration', 'चोल एवं उनका प्रशासन'],
      ['sources', 'Travellers, inscriptions and coins', 'विदेशी यात्री, अभिलेख एवं सिक्के'],
    ]],
  ]] },

  { exams: BOTH, node: ['med', 'Medieval India', 'मध्यकालीन भारत', [
    ['sultanate', 'Delhi Sultanate', 'दिल्ली सल्तनत', [
      ['dynasties', 'Dynasties and rulers', 'राजवंश एवं शासक'],
      ['admin-economy', 'Administration, iqta and economy', 'प्रशासन, इक्ता एवं अर्थव्यवस्था'],
      ['arrivals', 'Arab and Turkish invasions', 'अरब एवं तुर्क आक्रमण'],
    ]],
    ['regional', 'Regional kingdoms', 'क्षेत्रीय राज्य', [
      ['vijayanagara', 'Vijayanagara and Bahmani', 'विजयनगर एवं बहमनी'],
      ['rajput', 'Rajput and other regional states', 'राजपूत एवं अन्य क्षेत्रीय राज्य'],
    ]],
    ['mughal', 'Mughal empire', 'मुगल साम्राज्य', [
      ['rulers', 'Mughal rulers and the Sur interlude', 'मुगल शासक एवं सूर वंश'],
      ['admin', 'Mansabdari, land revenue and administration', 'मनसबदारी, भू-राजस्व एवं प्रशासन'],
      ['culture', 'Mughal art, architecture and literature', 'मुगल कला, स्थापत्य एवं साहित्य'],
      ['decline', 'Later Mughals and successor states', 'उत्तरकालीन मुगल एवं उत्तराधिकारी राज्य'],
    ]],
    ['bhakti-sufi', 'Bhakti and Sufi movements', 'भक्ति एवं सूफी आंदोलन', [
      ['bhakti', 'Bhakti saints and traditions', 'भक्ति संत एवं परंपराएँ'],
      ['sufi', 'Sufi orders', 'सूफी सिलसिले'],
      ['sikh', 'Sikh gurus', 'सिख गुरु'],
    ]],
    ['maratha', 'Marathas', 'मराठा', [
      ['shivaji', 'Shivaji and Maratha administration', 'शिवाजी एवं मराठा प्रशासन'],
      ['peshwas', 'Peshwas and the confederacy', 'पेशवा एवं मराठा संघ'],
    ]],
  ]] },

  { exams: BOTH, node: ['mod', 'Modern India', 'आधुनिक भारत', [
    ['company', 'Rise of British power', 'ब्रिटिश सत्ता का उदय', [
      ['europeans', 'Arrival of Europeans', 'यूरोपीयों का आगमन'],
      ['wars', 'Carnatic, Mysore, Maratha and Anglo-Sikh wars', 'कर्नाटक, मैसूर, मराठा एवं आंग्ल-सिख युद्ध'],
      ['policies', 'Subsidiary alliance and doctrine of lapse', 'सहायक संधि एवं व्यपगत का सिद्धांत'],
      ['acts', 'Regulating, Charter and Government of India Acts', 'रेगुलेटिंग, चार्टर एवं भारत शासन अधिनियम'],
    ]],
    ['economy-impact', 'British economic policies', 'ब्रिटिश आर्थिक नीतियाँ', [
      ['land', 'Permanent, Ryotwari and Mahalwari settlements', 'स्थायी, रैयतवाड़ी एवं महालवाड़ी बंदोबस्त'],
      ['drain', 'Drain of wealth and deindustrialisation', 'धन का निष्कासन एवं विऔद्योगीकरण'],
      ['infra-edu', 'Railways, education and press', 'रेलवे, शिक्षा एवं प्रेस'],
    ]],
    ['revolts', 'Revolts and movements before 1885', '1885 से पूर्व के विद्रोह एवं आंदोलन', [
      ['tribal-peasant', 'Tribal and peasant uprisings', 'जनजातीय एवं किसान विद्रोह'],
      ['1857', 'Revolt of 1857', '1857 का विद्रोह'],
      ['reform', 'Socio-religious reform movements', 'सामाजिक-धार्मिक सुधार आंदोलन'],
    ]],
    ['national', 'Indian National Movement', 'भारतीय राष्ट्रीय आंदोलन', [
      ['early', 'Pre-Congress bodies and moderates (1885–1905)', 'कांग्रेस-पूर्व संस्थाएँ एवं उदारवादी (1885–1905)'],
      ['swadeshi', 'Partition of Bengal, Swadeshi and extremists', 'बंगाल विभाजन, स्वदेशी एवं उग्रवादी'],
      ['revolutionary', 'Revolutionary movements', 'क्रांतिकारी आंदोलन'],
      ['gandhi-early', 'Gandhi’s early campaigns and Non-Cooperation', 'गांधीजी के आरंभिक अभियान एवं असहयोग'],
      ['cdm', 'Simon Commission, Civil Disobedience, Round Tables', 'साइमन आयोग, सविनय अवज्ञा, गोलमेज सम्मेलन'],
      ['quit-india', 'Quit India, INA and the road to independence', 'भारत छोड़ो, आज़ाद हिंद फ़ौज एवं स्वतंत्रता की ओर'],
      ['partition', 'Cripps, Cabinet Mission, partition and integration', 'क्रिप्स, कैबिनेट मिशन, विभाजन एवं एकीकरण'],
    ]],
    ['personalities', 'Personalities, sessions and newspapers', 'व्यक्तित्व, अधिवेशन एवं समाचार-पत्र', [
      ['leaders', 'Leaders and their contributions', 'नेता एवं उनका योगदान'],
      ['sessions', 'Congress sessions and presidents', 'कांग्रेस अधिवेशन एवं अध्यक्ष'],
      ['press-books', 'Newspapers, journals and books', 'समाचार-पत्र, पत्रिकाएँ एवं पुस्तकें'],
    ]],
  ]] },

  { exams: BOTH, node: ['art', 'Art and Culture', 'कला एवं संस्कृति', [
    ['architecture', 'Architecture', 'स्थापत्य कला', [
      ['temple', 'Temple architecture (Nagara, Dravida, Vesara)', 'मंदिर स्थापत्य (नागर, द्रविड़, वेसर)'],
      ['buddhist', 'Stupas, chaityas and rock-cut caves', 'स्तूप, चैत्य एवं शैलकृत गुफाएँ'],
      ['indo-islamic', 'Indo-Islamic architecture', 'इंडो-इस्लामिक स्थापत्य'],
      ['sculpture', 'Sculpture schools (Gandhara, Mathura, Amaravati)', 'मूर्तिकला शैलियाँ (गांधार, मथुरा, अमरावती)'],
    ]],
    ['painting', 'Painting', 'चित्रकला', [
      ['murals', 'Cave paintings and murals', 'गुफा चित्र एवं भित्ति चित्र'],
      ['miniature', 'Miniature schools', 'लघु चित्र शैलियाँ'],
      ['folk', 'Folk painting traditions', 'लोक चित्रकला परंपराएँ'],
    ]],
    ['performing', 'Performing arts', 'प्रदर्शन कलाएँ', [
      ['classical-dance', 'Classical dances', 'शास्त्रीय नृत्य'],
      ['folk-dance', 'Folk dances and theatre', 'लोक नृत्य एवं रंगमंच'],
      ['music', 'Hindustani, Carnatic and folk music', 'हिंदुस्तानी, कर्नाटक एवं लोक संगीत'],
      ['puppetry-martial', 'Puppetry and martial arts', 'कठपुतली एवं युद्ध कलाएँ'],
    ]],
    ['heritage', 'Literature, festivals and heritage', 'साहित्य, पर्व एवं धरोहर', [
      ['literature', 'Languages and literature', 'भाषाएँ एवं साहित्य'],
      ['festivals', 'Fairs, festivals and calendars', 'मेले, पर्व एवं पंचांग'],
      ['unesco', 'UNESCO heritage sites and intangible heritage', 'यूनेस्को धरोहर स्थल एवं अमूर्त धरोहर'],
      ['gi-crafts', 'Handicrafts, textiles and GI tags', 'हस्तशिल्प, वस्त्र एवं भौगोलिक संकेतक'],
      ['institutions', 'Cultural institutions and awards', 'सांस्कृतिक संस्थाएँ एवं पुरस्कार'],
    ]],
  ]] },

  { exams: BOTH, node: ['geo', 'Geography', 'भूगोल', [
    ['earth', 'Earth and geomorphology', 'पृथ्वी एवं भू-आकृति विज्ञान', [
      ['solar-system', 'Solar system, latitudes and time', 'सौरमंडल, अक्षांश एवं समय'],
      ['interior', 'Interior of the earth and rocks', 'पृथ्वी की आंतरिक संरचना एवं चट्टानें'],
      ['plates', 'Plate tectonics, earthquakes and volcanoes', 'प्लेट विवर्तनिकी, भूकंप एवं ज्वालामुखी'],
      ['landforms', 'Landforms and their agents', 'स्थलरूप एवं उनके कारक'],
    ]],
    ['climate', 'Climatology', 'जलवायु विज्ञान', [
      ['atmosphere', 'Atmosphere: structure and heat balance', 'वायुमंडल: संरचना एवं ऊष्मा संतुलन'],
      ['pressure-winds', 'Pressure belts and winds', 'वायुदाब पेटियाँ एवं पवनें'],
      ['jet-streams', 'Jet streams and air masses', 'जेट धाराएँ एवं वायु राशियाँ'],
      ['cyclones', 'Cyclones and fronts', 'चक्रवात एवं वाताग्र'],
      ['precipitation', 'Humidity, clouds and precipitation', 'आर्द्रता, बादल एवं वर्षण'],
      ['climate-types', 'World climate types', 'विश्व की जलवायु के प्रकार'],
      ['enso', 'El Niño, La Niña and the Indian Ocean Dipole', 'एल नीनो, ला नीना एवं हिंद महासागर द्विध्रुव'],
    ]],
    ['ocean', 'Oceanography', 'समुद्र विज्ञान', [
      ['relief', 'Ocean floor relief', 'महासागरीय नितल उच्चावच'],
      ['currents', 'Ocean currents', 'महासागरीय धाराएँ'],
      ['tides-salinity', 'Tides, salinity and temperature', 'ज्वार-भाटा, लवणता एवं तापमान'],
      ['coral', 'Coral reefs and marine resources', 'प्रवाल भित्तियाँ एवं समुद्री संसाधन'],
    ]],
    ['world', 'World regional geography', 'विश्व का प्रादेशिक भूगोल', [
      ['continents', 'Continents, mountains and plateaus', 'महाद्वीप, पर्वत एवं पठार'],
      ['rivers-lakes', 'Rivers, lakes and straits', 'नदियाँ, झीलें एवं जलडमरूमध्य'],
      ['places', 'Places in news and borders', 'चर्चित स्थान एवं सीमाएँ'],
      ['resources', 'World resources, agriculture and industry', 'विश्व के संसाधन, कृषि एवं उद्योग'],
      ['population', 'Population, migration and settlements', 'जनसंख्या, प्रवास एवं बस्तियाँ'],
    ]],
    ['india-physical', 'Physical geography of India', 'भारत का भौतिक भूगोल', [
      ['physiography', 'Himalayas, plains, plateau and coasts', 'हिमालय, मैदान, पठार एवं तट'],
      ['drainage', 'Drainage systems and rivers', 'अपवाह तंत्र एवं नदियाँ'],
      ['monsoon', 'Indian monsoon and climate', 'भारतीय मानसून एवं जलवायु'],
      ['soils', 'Soils', 'मृदा'],
      ['vegetation', 'Natural vegetation and forests', 'प्राकृतिक वनस्पति एवं वन'],
      ['islands', 'Islands and coastal features', 'द्वीप एवं तटीय विशेषताएँ'],
      ['location', 'Location, extent and boundaries of India', 'भारत की स्थिति, विस्तार एवं सीमाएँ'],
    ]],
    ['india-economic', 'Economic and human geography of India', 'भारत का आर्थिक एवं मानव भूगोल', [
      ['agriculture', 'Crops, cropping seasons and irrigation', 'फसलें, फसल ऋतुएँ एवं सिंचाई'],
      ['minerals-energy', 'Minerals and energy resources', 'खनिज एवं ऊर्जा संसाधन'],
      ['industries', 'Industries and industrial regions', 'उद्योग एवं औद्योगिक प्रदेश'],
      ['transport', 'Transport, ports and communication', 'परिवहन, बंदरगाह एवं संचार'],
      ['population', 'Population, census and urbanisation', 'जनसंख्या, जनगणना एवं नगरीकरण'],
      ['tribes', 'Tribes and their regions', 'जनजातियाँ एवं उनके क्षेत्र'],
    ]],
  ]] },

  { exams: BOTH, node: ['eco', 'Indian Economy', 'भारतीय अर्थव्यवस्था', [
    ['basics', 'Basic concepts and growth', 'मूल अवधारणाएँ एवं संवृद्धि', [
      ['national-income', 'National income and GDP', 'राष्ट्रीय आय एवं सकल घरेलू उत्पाद'],
      ['growth-dev', 'Growth, development and indices', 'संवृद्धि, विकास एवं सूचकांक'],
      ['planning', 'Planning, NITI Aayog and reforms since 1991', 'नियोजन, नीति आयोग एवं 1991 के बाद के सुधार'],
      ['micro', 'Demand, supply and market forms', 'माँग, पूर्ति एवं बाज़ार के रूप'],
    ]],
    ['money', 'Money, banking and inflation', 'मुद्रा, बैंकिंग एवं मुद्रास्फीति', [
      ['money-supply', 'Money and money supply', 'मुद्रा एवं मुद्रा आपूर्ति'],
      ['rbi-policy', 'RBI and monetary policy tools', 'रिज़र्व बैंक एवं मौद्रिक नीति के उपकरण'],
      ['banking', 'Banking system, NPAs and regulation', 'बैंकिंग प्रणाली, गैर-निष्पादित परिसंपत्तियाँ एवं विनियमन'],
      ['inflation', 'Inflation and price indices', 'मुद्रास्फीति एवं मूल्य सूचकांक'],
      ['payments', 'Payment systems and financial inclusion', 'भुगतान प्रणालियाँ एवं वित्तीय समावेशन'],
    ]],
    ['markets', 'Financial markets', 'वित्तीय बाज़ार', [
      ['capital', 'Capital market, SEBI and instruments', 'पूंजी बाज़ार, सेबी एवं उपकरण'],
      ['insurance-pension', 'Insurance and pension', 'बीमा एवं पेंशन'],
    ]],
    ['fiscal', 'Public finance', 'लोक वित्त', [
      ['budget', 'Budget, deficits and FRBM', 'बजट, घाटे एवं राजकोषीय उत्तरदायित्व'],
      ['taxation', 'Taxation and GST', 'कराधान एवं वस्तु एवं सेवा कर'],
      ['fiscal-federal', 'Finance Commission and fiscal federalism', 'वित्त आयोग एवं राजकोषीय संघवाद'],
    ]],
    ['external', 'External sector', 'बाह्य क्षेत्र', [
      ['bop', 'Balance of payments and exchange rate', 'भुगतान संतुलन एवं विनिमय दर'],
      ['trade', 'Foreign trade, FDI and FPI', 'विदेश व्यापार, प्रत्यक्ष एवं पोर्टफोलियो निवेश'],
      ['wto-imf', 'WTO, IMF and World Bank', 'विश्व व्यापार संगठन, अंतरराष्ट्रीय मुद्रा कोष एवं विश्व बैंक'],
    ]],
    ['sectors', 'Sectors of the economy', 'अर्थव्यवस्था के क्षेत्र', [
      ['agri-economy', 'Agriculture: MSP, subsidies, food security', 'कृषि: न्यूनतम समर्थन मूल्य, सब्सिडी, खाद्य सुरक्षा'],
      ['industry-msme', 'Industry, MSMEs and industrial policy', 'उद्योग, सूक्ष्म-लघु-मध्यम उद्यम एवं औद्योगिक नीति'],
      ['infrastructure', 'Infrastructure and services', 'अवसंरचना एवं सेवा क्षेत्र'],
      ['employment', 'Poverty, unemployment and inequality', 'गरीबी, बेरोज़गारी एवं असमानता'],
    ]],
  ]] },

  { exams: BOTH, node: ['env', 'Environment and Ecology', 'पर्यावरण एवं पारिस्थितिकी', [
    ['ecology', 'Ecology basics', 'पारिस्थितिकी के मूल तत्व', [
      ['ecosystem', 'Ecosystems, food chains and energy flow', 'पारितंत्र, खाद्य शृंखला एवं ऊर्जा प्रवाह'],
      ['cycles', 'Biogeochemical cycles', 'जैव-भू-रासायनिक चक्र'],
      ['succession', 'Ecological succession and interactions', 'पारिस्थितिक अनुक्रमण एवं अंतःक्रियाएँ'],
      ['biomes', 'Biomes and wetlands', 'बायोम एवं आर्द्रभूमियाँ'],
    ]],
    ['biodiversity', 'Biodiversity and conservation', 'जैव विविधता एवं संरक्षण', [
      ['hotspots', 'Biodiversity hotspots and levels', 'जैव विविधता हॉटस्पॉट एवं स्तर'],
      ['protected-areas', 'National parks, sanctuaries and biosphere reserves', 'राष्ट्रीय उद्यान, अभयारण्य एवं जैवमंडल आरक्षित क्षेत्र'],
      ['species', 'Species in news and IUCN status', 'चर्चित प्रजातियाँ एवं आईयूसीएन स्थिति'],
      ['projects', 'Tiger, elephant and other conservation projects', 'बाघ, हाथी एवं अन्य संरक्षण परियोजनाएँ'],
      ['ramsar', 'Ramsar sites and wetland conservation', 'रामसर स्थल एवं आर्द्रभूमि संरक्षण'],
    ]],
    ['pollution', 'Pollution and waste', 'प्रदूषण एवं अपशिष्ट', [
      ['air', 'Air pollution and AQI', 'वायु प्रदूषण एवं वायु गुणवत्ता सूचकांक'],
      ['water-soil', 'Water and soil pollution', 'जल एवं मृदा प्रदूषण'],
      ['waste', 'Solid, plastic and e-waste management', 'ठोस, प्लास्टिक एवं ई-अपशिष्ट प्रबंधन'],
    ]],
    ['climate-change', 'Climate change', 'जलवायु परिवर्तन', [
      ['ghg', 'Greenhouse gases and global warming', 'ग्रीनहाउस गैसें एवं वैश्विक तापन'],
      ['unfccc', 'UNFCCC, Kyoto, Paris and COP outcomes', 'यूएनएफसीसीसी, क्योटो, पेरिस एवं कॉप परिणाम'],
      ['carbon', 'Carbon markets, credits and net zero', 'कार्बन बाज़ार, क्रेडिट एवं शुद्ध शून्य'],
      ['ozone', 'Ozone depletion and Montreal Protocol', 'ओज़ोन क्षरण एवं मॉन्ट्रियल प्रोटोकॉल'],
    ]],
    ['law-bodies', 'Laws, conventions and bodies', 'कानून, अभिसमय एवं संस्थाएँ', [
      ['indian-laws', 'Indian environmental laws and authorities', 'भारतीय पर्यावरण कानून एवं प्राधिकरण'],
      ['conventions', 'CBD, CITES, CMS and other conventions', 'जैव विविधता अभिसमय, साइट्स, सीएमएस एवं अन्य'],
      ['organisations', 'UNEP, IPCC, IUCN and other organisations', 'यूएनईपी, आईपीसीसी, आईयूसीएन एवं अन्य संगठन'],
    ]],
    ['energy-disaster', 'Energy and disasters', 'ऊर्जा एवं आपदाएँ', [
      ['renewable', 'Renewable energy and green hydrogen', 'नवीकरणीय ऊर्जा एवं हरित हाइड्रोजन'],
      ['disaster', 'Disaster management', 'आपदा प्रबंधन'],
      ['agri-env', 'Sustainable agriculture', 'सतत कृषि'],
    ]],
  ]] },

  { exams: BOTH, node: ['sci', 'Science and Technology', 'विज्ञान एवं प्रौद्योगिकी', [
    ['physics', 'Physics', 'भौतिकी', [
      ['mechanics', 'Motion, force and gravitation', 'गति, बल एवं गुरुत्वाकर्षण'],
      ['heat-sound-light', 'Heat, sound and light', 'ऊष्मा, ध्वनि एवं प्रकाश'],
      ['electricity', 'Electricity and magnetism', 'विद्युत एवं चुंबकत्व'],
      ['modern', 'Atomic and nuclear physics', 'परमाणु एवं नाभिकीय भौतिकी'],
    ]],
    ['chemistry', 'Chemistry', 'रसायन विज्ञान', [
      ['matter', 'Matter, atoms and periodic table', 'पदार्थ, परमाणु एवं आवर्त सारणी'],
      ['reactions', 'Acids, bases, salts and reactions', 'अम्ल, क्षार, लवण एवं अभिक्रियाएँ'],
      ['everyday', 'Chemistry in everyday life', 'दैनिक जीवन में रसायन'],
      ['carbon', 'Carbon compounds, polymers and metals', 'कार्बन यौगिक, बहुलक एवं धातुएँ'],
    ]],
    ['biology', 'Biology', 'जीव विज्ञान', [
      ['cell-genetics', 'Cell, genetics and evolution', 'कोशिका, आनुवंशिकी एवं विकास'],
      ['human-body', 'Human body systems', 'मानव शरीर तंत्र'],
      ['nutrition', 'Nutrition, vitamins and deficiency diseases', 'पोषण, विटामिन एवं अल्पता रोग'],
      ['diseases', 'Diseases, pathogens and vaccines', 'रोग, रोगजनक एवं टीके'],
      ['plants', 'Plant biology', 'पादप जीव विज्ञान'],
    ]],
    ['tech', 'Technology', 'प्रौद्योगिकी', [
      ['space', 'Space technology and missions', 'अंतरिक्ष प्रौद्योगिकी एवं मिशन'],
      ['biotech', 'Biotechnology and genetic engineering', 'जैव प्रौद्योगिकी एवं आनुवंशिक अभियांत्रिकी'],
      ['it-ai', 'IT, AI, cyber and emerging technologies', 'सूचना प्रौद्योगिकी, कृत्रिम बुद्धिमत्ता, साइबर एवं उभरती तकनीकें'],
      ['nuclear-energy', 'Nuclear technology and energy', 'नाभिकीय प्रौद्योगिकी एवं ऊर्जा'],
      ['defence-tech', 'Defence technology and missiles', 'रक्षा प्रौद्योगिकी एवं मिसाइलें'],
      ['health-tech', 'Health technology and drugs', 'स्वास्थ्य प्रौद्योगिकी एवं औषधियाँ'],
      ['ipr', 'Intellectual property rights', 'बौद्धिक संपदा अधिकार'],
    ]],
  ]] },

  { exams: BOTH, node: ['ir', 'International Relations and Organisations', 'अंतरराष्ट्रीय संबंध एवं संगठन', [
    ['neighbours', 'India and its neighbourhood', 'भारत एवं उसका पड़ोस', [
      ['south-asia', 'South Asian neighbours', 'दक्षिण एशियाई पड़ोसी'],
      ['china', 'India–China relations', 'भारत–चीन संबंध'],
      ['indian-ocean', 'Indian Ocean region', 'हिंद महासागर क्षेत्र'],
    ]],
    ['bilateral', 'India and major powers', 'भारत एवं प्रमुख शक्तियाँ', [
      ['us-russia', 'United States and Russia', 'संयुक्त राज्य अमेरिका एवं रूस'],
      ['west-asia', 'West Asia and the Gulf', 'पश्चिम एशिया एवं खाड़ी'],
      ['others', 'Europe, Africa, Latin America and East Asia', 'यूरोप, अफ्रीका, लैटिन अमेरिका एवं पूर्वी एशिया'],
    ]],
    ['organisations', 'International organisations and groupings', 'अंतरराष्ट्रीय संगठन एवं समूह', [
      ['un', 'United Nations and its agencies', 'संयुक्त राष्ट्र एवं उसकी एजेंसियाँ'],
      ['groupings', 'G20, BRICS, SCO, Quad and other groupings', 'जी20, ब्रिक्स, एससीओ, क्वाड एवं अन्य समूह'],
      ['regional', 'SAARC, BIMSTEC, ASEAN and regional bodies', 'सार्क, बिम्सटेक, आसियान एवं क्षेत्रीय निकाय'],
      ['indices', 'Reports and indices by international bodies', 'अंतरराष्ट्रीय निकायों की रिपोर्टें एवं सूचकांक'],
    ]],
  ]] },

  { exams: BOTH, node: ['sch', 'Government Schemes and Policies', 'सरकारी योजनाएँ एवं नीतियाँ', [
    ['social', 'Social sector schemes', 'सामाजिक क्षेत्र की योजनाएँ', [
      ['health', 'Health and nutrition schemes', 'स्वास्थ्य एवं पोषण योजनाएँ'],
      ['education', 'Education and skill schemes', 'शिक्षा एवं कौशल योजनाएँ'],
      ['women-child', 'Women and child schemes', 'महिला एवं बाल योजनाएँ'],
      ['welfare', 'Welfare of SC, ST, minorities and the elderly', 'अनुसूचित जाति, जनजाति, अल्पसंख्यक एवं वृद्धजन कल्याण'],
    ]],
    ['economic', 'Economic and rural schemes', 'आर्थिक एवं ग्रामीण योजनाएँ', [
      ['agri', 'Agriculture and farmer schemes', 'कृषि एवं किसान योजनाएँ'],
      ['rural-urban', 'Rural development, housing and urban missions', 'ग्रामीण विकास, आवास एवं शहरी मिशन'],
      ['finance', 'Financial inclusion and credit schemes', 'वित्तीय समावेशन एवं ऋण योजनाएँ'],
      ['industry', 'Industry, startup and manufacturing schemes', 'उद्योग, स्टार्टअप एवं विनिर्माण योजनाएँ'],
    ]],
    ['infra-digital', 'Infrastructure and digital schemes', 'अवसंरचना एवं डिजिटल योजनाएँ', [
      ['digital', 'Digital India and e-governance', 'डिजिटल इंडिया एवं ई-शासन'],
      ['energy-water', 'Energy, water and sanitation missions', 'ऊर्जा, जल एवं स्वच्छता मिशन'],
      ['transport', 'Transport and logistics schemes', 'परिवहन एवं लॉजिस्टिक्स योजनाएँ'],
    ]],
  ]] },

  { exams: BOTH, node: ['soc', 'Indian Society and Social Issues', 'भारतीय समाज एवं सामाजिक मुद्दे', [
    ['society', 'Indian society', 'भारतीय समाज', [
      ['diversity', 'Diversity, caste and religion', 'विविधता, जाति एवं धर्म'],
      ['women', 'Women and gender issues', 'महिला एवं लैंगिक मुद्दे'],
      ['vulnerable', 'Vulnerable sections and rights', 'कमज़ोर वर्ग एवं उनके अधिकार'],
    ]],
    ['issues', 'Social issues and indicators', 'सामाजिक मुद्दे एवं संकेतक', [
      ['demography', 'Demography and social indicators', 'जनसांख्यिकी एवं सामाजिक संकेतक'],
      ['education-health', 'Education and public health issues', 'शिक्षा एवं जन स्वास्थ्य के मुद्दे'],
    ]],
  ]] },

  { exams: BOTH, node: ['sec', 'Internal Security and Defence', 'आंतरिक सुरक्षा एवं रक्षा', [
    ['internal', 'Internal security', 'आंतरिक सुरक्षा', [
      ['extremism', 'Terrorism, insurgency and Left-wing extremism', 'आतंकवाद, उग्रवाद एवं वामपंथी उग्रवाद'],
      ['agencies', 'Security forces and agencies', 'सुरक्षा बल एवं एजेंसियाँ'],
      ['border-cyber', 'Border management and cyber security', 'सीमा प्रबंधन एवं साइबर सुरक्षा'],
    ]],
    ['defence', 'Defence', 'रक्षा', [
      ['exercises', 'Military exercises', 'सैन्य अभ्यास'],
      ['forces', 'Armed forces and equipment', 'सशस्त्र बल एवं उपकरण'],
    ]],
  ]] },

  { exams: BOTH, node: ['gen', 'General Awareness', 'सामान्य जागरूकता', [
    ['current', 'Current events', 'समसामयिक घटनाएँ', [
      ['awards', 'Awards and honours', 'पुरस्कार एवं सम्मान'],
      ['sports', 'Sports', 'खेलकूद'],
      ['persons', 'Persons in news and appointments', 'चर्चित व्यक्ति एवं नियुक्तियाँ'],
      ['books-days', 'Books, authors and important days', 'पुस्तकें, लेखक एवं महत्वपूर्ण दिवस'],
    ]],
  ]] },

  { exams: ['BPSC'], node: ['bih', 'Bihar Special', 'बिहार विशेष', [
    ['history', 'History of Bihar', 'बिहार का इतिहास', [
      ['ancient', 'Ancient Bihar: Magadha, Vaishali, Nalanda', 'प्राचीन बिहार: मगध, वैशाली, नालंदा'],
      ['medieval', 'Medieval Bihar', 'मध्यकालीन बिहार'],
      ['modern', 'Bihar under the British and 1857', 'ब्रिटिश काल में बिहार एवं 1857'],
      ['freedom', 'Bihar in the freedom struggle (Champaran and after)', 'स्वतंत्रता संग्राम में बिहार (चंपारण एवं उसके बाद)'],
      ['personalities', 'Personalities of Bihar', 'बिहार के प्रमुख व्यक्तित्व'],
    ]],
    ['geography', 'Geography of Bihar', 'बिहार का भूगोल', [
      ['physical', 'Physiography, rivers and floods', 'भौतिक स्वरूप, नदियाँ एवं बाढ़'],
      ['climate-soil', 'Climate, soils and forests', 'जलवायु, मृदा एवं वन'],
      ['agri-resources', 'Agriculture, minerals and industries', 'कृषि, खनिज एवं उद्योग'],
      ['population', 'Population, districts and census', 'जनसंख्या, ज़िले एवं जनगणना'],
    ]],
    ['economy-polity', 'Economy and administration of Bihar', 'बिहार की अर्थव्यवस्था एवं प्रशासन', [
      ['economy', 'Economic survey, budget and growth', 'आर्थिक सर्वेक्षण, बजट एवं संवृद्धि'],
      ['schemes', 'State government schemes', 'राज्य सरकार की योजनाएँ'],
      ['polity', 'State legislature, local bodies and administration', 'राज्य विधानमंडल, स्थानीय निकाय एवं प्रशासन'],
    ]],
    ['culture', 'Culture of Bihar', 'बिहार की संस्कृति', [
      ['art', 'Madhubani and other art forms', 'मधुबनी एवं अन्य कलाएँ'],
      ['festivals', 'Festivals, fairs and languages', 'पर्व, मेले एवं भाषाएँ'],
      ['heritage', 'Monuments and heritage sites', 'स्मारक एवं धरोहर स्थल'],
    ]],
    ['current', 'Bihar current affairs', 'बिहार समसामयिकी', [
      ['events', 'State events, appointments and awards', 'राज्य की घटनाएँ, नियुक्तियाँ एवं पुरस्कार'],
    ]],
  ]] },

  { exams: BOTH, node: ['apt', 'Mental Ability and Aptitude', 'मानसिक योग्यता एवं अभिक्षमता', [
    ['quant', 'Quantitative aptitude', 'संख्यात्मक अभिक्षमता', [
      ['numbers', 'Number system and simplification', 'संख्या पद्धति एवं सरलीकरण'],
      ['percent-ratio', 'Percentage, ratio, profit and interest', 'प्रतिशत, अनुपात, लाभ एवं ब्याज'],
      ['time-work', 'Time, speed, distance and work', 'समय, चाल, दूरी एवं कार्य'],
      ['data', 'Data interpretation and averages', 'आँकड़ों की व्याख्या एवं औसत'],
      ['probability', 'Permutations, combinations and probability', 'क्रमचय, संचय एवं प्रायिकता'],
    ]],
    ['reasoning', 'Logical reasoning', 'तार्किक विवेचन', [
      ['series', 'Series and analogies', 'शृंखला एवं सादृश्यता'],
      ['coding', 'Coding, direction and blood relations', 'कूटलेखन, दिशा एवं रक्त संबंध'],
      ['puzzles', 'Arrangements and puzzles', 'व्यवस्था एवं पहेलियाँ'],
      ['syllogism', 'Syllogism and statements', 'न्याय निगमन एवं कथन'],
    ]],
    ['comprehension', 'Comprehension', 'बोधगम्यता', [
      ['passages', 'Reading comprehension', 'गद्यांश बोध'],
    ]],
  ]] },
];

function flatten(): TaxNode[] {
  const out: TaxNode[] = [];
  TREE.forEach(({ exams, node }, si) => {
    const walk = (raw: Raw, parent: TaxNode | null, level: TaxLevel, sort: number) => {
      const [local, en, hi, children] = raw;
      const id = parent ? `${parent.id}.${local}` : local;
      const n: TaxNode = { id, parentId: parent?.id ?? null, level, en, hi, exams, sort };
      out.push(n);
      (children || []).forEach((c, i) => walk(c, n, (level + 1) as TaxLevel, i));
    };
    walk(node, null, 1, si);
  });
  return out;
}

export const TAXONOMY: TaxNode[] = flatten();
export const TAXONOMY_BY_ID: Map<string, TaxNode> = new Map(TAXONOMY.map(n => [n.id, n]));

/**
 * Whether a node belongs in the tree shown for an exam. Nodes marked UPSC are the common syllabus that
 * every exam shares; a state's special subject (Bihar Special) shows only for that state's exam.
 */
export function nodeFitsExam(node: TaxNode, exam: string): boolean {
  return node.exams.includes('UPSC') || node.exams.includes(exam as TaxExam);
}

/** Subject, topic and micro-topic ids for any node id; unknown ids give nulls. */
export function lineage(id: string | null | undefined): { subjectId: string | null; topicId: string | null; microTopicId: string | null } {
  const node = id ? TAXONOMY_BY_ID.get(id) : undefined;
  if (!node) return { subjectId: null, topicId: null, microTopicId: null };
  const parts = node.id.split('.');
  return {
    subjectId: parts[0],
    topicId: parts.length >= 2 ? parts.slice(0, 2).join('.') : null,
    microTopicId: parts.length >= 3 ? node.id : null,
  };
}
