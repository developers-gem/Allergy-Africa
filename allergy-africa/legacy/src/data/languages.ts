// Language hub data. To add a language, append an entry to LANGUAGES.
// Phrase keys must match PHRASE_KEYS; dish names must match DISHES names in ./dishes.
export const PHRASE_KEYS = {
  peanut: "I am allergic to groundnut (peanut).",
  noCrayfish: "Please do not add crayfish or fish.",
  whatsInside: "What ingredients are in this food?",
  emergency: "I need help — call a doctor.",
} as const;
export type PhraseKey = keyof typeof PHRASE_KEYS;

export type Language = {
  id: string;
  name: string;
  native: string;
  family: string;
  regions: string;
  dialects: string[];
  phrases: Partial<Record<PhraseKey, string>>;
  dishes: Record<string, string>;
  verified: boolean;
};

export const LANGUAGES: Language[] = [
  { id: "yoruba", name: "Yoruba", native: "Èdè Yorùbá", family: "Niger-Congo · Volta-Niger", regions: "SW Nigeria, Benin, Togo",
    dialects: ["Ọ̀yọ́", "Ìjẹ̀bú", "Ẹ̀gbá", "Èkìtì", "Ìjẹ̀ṣà", "Ọ̀wọ̀"],
    phrases: { peanut: "Mo ní àìlera sí ẹ̀pà.", noCrayfish: "Ẹ jọ̀wọ́, ẹ má fi edé tàbí ẹja sí i.", whatsInside: "Kí ló wà nínú oúnjẹ yìí?", emergency: "Ẹ ràn mí lọ́wọ́ — ẹ pe dókítà." },
    dishes: { "Egusi Soup": "Ọbẹ̀ ẹ̀gúsí", "Moi Moi": "Ọ̀lẹ̀lẹ̀", "Groundnut Soup": "Ọbẹ̀ ẹ̀pà", "Benniseed Soup": "Ọbẹ̀ ìṣù (ẹ̀kú)" }, verified: false },
  { id: "hausa", name: "Hausa", native: "Harshen Hausa", family: "Afro-Asiatic · Chadic", regions: "N Nigeria, Niger, Ghana, Chad",
    dialects: ["Kano", "Sokoto", "Katsina", "Zaria", "Arewa"],
    phrases: { peanut: "Ina da rashin lafiya ga gyaɗa.", noCrayfish: "Don Allah kada ka saka jatan lande ko kifi.", whatsInside: "Me ke cikin wannan abinci?", emergency: "Ina bukatar taimako — a kira likita." },
    dishes: { "Suya": "Tsire", "Kuli-Kuli": "Kuli-kuli", "Benniseed Soup": "Miyan ridi", "Groundnut Soup": "Miyan gyaɗa" }, verified: false },
  { id: "igbo", name: "Igbo", native: "Asụsụ Igbo", family: "Niger-Congo · Volta-Niger", regions: "SE Nigeria",
    dialects: ["Owerri", "Onitsha", "Enugu", "Nsukka", "Ngwa", "Afikpo"],
    phrases: { peanut: "Ahụ m anaghị anabata ahụekere.", noCrayfish: "Biko etinyela oporo ma ọ bụ azụ.", whatsInside: "Gịnị dị n'ime nri a?", emergency: "Achọrọ m enyemaka — kpọọ dọkịta." },
    dishes: { "Ogbono Soup": "Ofe ogbono", "Egusi Soup": "Ofe egwusi", "Moi Moi": "Mai mai" }, verified: false },
  { id: "swahili", name: "Swahili", native: "Kiswahili", family: "Niger-Congo · Bantu", regions: "Kenya, Tanzania, Uganda, DRC, Mozambique",
    dialects: ["Kiunguja", "Kimvita", "Kiamu", "Congo Swahili"],
    phrases: { peanut: "Nina mzio wa karanga.", noCrayfish: "Tafadhali usiweke kamba wala samaki.", whatsInside: "Chakula hiki kina viungo gani?", emergency: "Nahitaji msaada — mwite daktari." },
    dishes: { "Chapati": "Chapati", "Puff-Puff": "Mandazi", "Nyama Choma with Kachumbari": "Nyama choma na kachumbari" }, verified: false },
  { id: "twi", name: "Twi (Akan)", native: "Twi", family: "Niger-Congo · Kwa", regions: "Ghana, Côte d'Ivoire",
    dialects: ["Asante", "Akuapem", "Fante"],
    phrases: { peanut: "Nkate nye me.", noCrayfish: "Mesrɛ wo, mfa nsɛsɛ anaa nam nngu mu.", whatsInside: "Dɛn na ɛwɔ aduane yi mu?", emergency: "Mehia mmoa — frɛ dɔkota." },
    dishes: { "Groundnut Soup": "Nkate nkwan", "Puff-Puff": "Bofrot" }, verified: false },
  { id: "amharic", name: "Amharic", native: "አማርኛ", family: "Afro-Asiatic · Semitic", regions: "Ethiopia",
    dialects: ["Gondar", "Gojjam", "Shewa", "Wollo"],
    phrases: { peanut: "ኦቾሎኒ አለርጂ አለብኝ።", noCrayfish: "እባክዎ ዓሣ አይጨምሩ።", whatsInside: "ይህ ምግብ ምን ይዟል?", emergency: "እርዳታ እፈልጋለሁ — ሐኪም ይጥሩ።" },
    dishes: { "Injera with Wat": "እንጀራ በወጥ" }, verified: false },
  { id: "wolof", name: "Wolof", native: "Wolof", family: "Niger-Congo · Atlantic", regions: "Senegal, Gambia, Mauritania",
    dialects: ["Dakar urban", "Cayor", "Baol", "Gambian Wolof"],
    phrases: { peanut: "Gerte dafay feebarloo.", whatsInside: "Lan moo nekk ci lekk bii?", emergency: "Dama soxla ndimbal — wooteel doktoor." },
    dishes: { "Thieboudienne": "Ceebu jën", "Mafé": "Mafe (domoda)" }, verified: false },
  { id: "zulu", name: "Zulu", native: "isiZulu", family: "Niger-Congo · Bantu", regions: "South Africa, Eswatini",
    dialects: ["Standard", "Qwabe", "Cele"],
    phrases: { peanut: "Ngingezwani namantongomane.", whatsInside: "Yini ekulokhu kudla?", emergency: "Ngidinga usizo — biza udokotela." },
    dishes: { "Bobotie": "Bobotie" }, verified: false },
];
