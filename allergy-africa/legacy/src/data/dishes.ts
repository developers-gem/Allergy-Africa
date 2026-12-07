export type Allergen = "Peanut" | "Tree nut" | "Fish" | "Shellfish" | "Egg" | "Milk" | "Wheat" | "Soy" | "Sesame";

export const ALLERGENS: { name: Allergen; note: string }[] = [
  { name: "Peanut", note: "Groundnut — in soups, stews, kuli-kuli, suya spice (yaji)." },
  { name: "Tree nut", note: "Cashew, tiger nut is NOT a nut (a tuber), but cross-contact happens." },
  { name: "Fish", note: "Stockfish, dried fish, smoked fish powder hide in many soups." },
  { name: "Shellfish", note: "Crayfish powder is a common hidden seasoning across West Africa." },
  { name: "Egg", note: "Common in puff-puff, chin chin, meat pies and moi moi." },
  { name: "Milk", note: "Wara, nunu, ghee (niter kibbeh) and condensed milk in snacks." },
  { name: "Wheat", note: "Chin chin, meat pie, chapati, injera blends sometimes include wheat." },
  { name: "Soy", note: "Soy dawadawa substitutes and bouillon cubes may contain soy." },
  { name: "Sesame", note: "Benniseed (ìṣù / ridi) in soups, snacks and tahini-based dips." },
];

export type Dish = {
  name: string;
  local: string;
  region: string;
  description: string;
  allergens: Allergen[];
  hidden: string[];
};

export const DISHES: Dish[] = [
  { name: "Groundnut Soup", local: "Nkate nkwan (Twi)", region: "Ghana", description: "Rich peanut-based soup with meat or fish.", allergens: ["Peanut", "Fish"], hidden: ["Smoked fish", "Bouillon cubes"] },
  { name: "Egusi Soup", local: "Ọbẹ̀ ẹ̀gúsí (Yoruba)", region: "Nigeria", description: "Ground melon seed soup with leafy greens.", allergens: ["Fish", "Shellfish"], hidden: ["Crayfish powder", "Stockfish"] },
  { name: "Suya", local: "Tsire (Hausa)", region: "Nigeria / Niger", description: "Spiced grilled skewered beef.", allergens: ["Peanut"], hidden: ["Yaji spice is made with ground kuli-kuli (peanut)"] },
  { name: "Moi Moi", local: "Ọ̀lẹ̀lẹ̀ (Yoruba)", region: "Nigeria", description: "Steamed bean pudding.", allergens: ["Egg", "Fish", "Shellfish"], hidden: ["Boiled eggs", "Crayfish", "Corned fish"] },
  { name: "Chin Chin", local: "Chin chin", region: "West Africa", description: "Crunchy fried dough snack.", allergens: ["Wheat", "Egg", "Milk"], hidden: ["Butter", "Evaporated milk"] },
  { name: "Puff-Puff", local: "Bofrot (Ghana), Mandazi (East Africa)", region: "Pan-African", description: "Sweet fried dough balls.", allergens: ["Wheat"], hidden: ["Some recipes use egg or milk", "Coconut milk (mandazi)"] },
  { name: "Mafé", local: "Maafe / Tigadèguèna (Bambara)", region: "Senegal / Mali", description: "Peanut butter stew with meat and vegetables.", allergens: ["Peanut"], hidden: ["Fish sauce in some versions"] },
  { name: "Thieboudienne", local: "Ceebu jën (Wolof)", region: "Senegal", description: "Fish and rice with vegetables.", allergens: ["Fish"], hidden: ["Guedj (fermented dried fish)", "Yeet (fermented sea snail) — shellfish"] },
  { name: "Injera with Wat", local: "እንጀራ (Amharic)", region: "Ethiopia / Eritrea", description: "Teff flatbread with spiced stews.", allergens: ["Milk"], hidden: ["Niter kibbeh (spiced butter)", "Wheat or barley blended into injera"] },
  { name: "Chapati", local: "Chapati (Swahili)", region: "East Africa", description: "Layered pan-fried flatbread.", allergens: ["Wheat"], hidden: ["Ghee or milk in some recipes"] },
  { name: "Kuli-Kuli", local: "Kuli-kuli (Hausa)", region: "Nigeria / Benin", description: "Fried peanut paste snack.", allergens: ["Peanut"], hidden: ["Also ground into suya spice and salads"] },
  { name: "Ogbono Soup", local: "Ofe Ogbono (Igbo)", region: "Nigeria", description: "Draw soup from wild mango seeds.", allergens: ["Fish", "Shellfish"], hidden: ["Crayfish", "Periwinkle", "Stockfish"] },
  { name: "Bobotie", local: "Bobotie (Afrikaans)", region: "South Africa", description: "Spiced minced meat bake with egg topping.", allergens: ["Egg", "Milk", "Wheat", "Tree nut"], hidden: ["Bread soaked in milk", "Almonds in some recipes"] },
  { name: "Benniseed Soup", local: "Miyan ridi (Hausa)", region: "Nigeria", description: "Sesame seed soup.", allergens: ["Sesame", "Fish"], hidden: ["Dried fish", "Dawadawa"] },
  { name: "Meat Pie", local: "Meat pie", region: "Nigeria / Ghana", description: "Buttery pastry filled with minced meat.", allergens: ["Wheat", "Egg", "Milk"], hidden: ["Egg wash", "Butter / margarine"] },
  { name: "Nyama Choma with Kachumbari", local: "Nyama choma (Swahili)", region: "Kenya / Tanzania", description: "Grilled meat with tomato-onion salad.", allergens: [], hidden: ["Marinades may contain soy sauce or milk"] },
];

export const PHRASES = [
  { lang: "Yoruba", text: "Mo ní àìlera sí ẹ̀pà.", en: "I am allergic to groundnut." },
  { lang: "Hausa", text: "Ina da rashin lafiya ga gyaɗa.", en: "I am allergic to groundnut." },
  { lang: "Igbo", text: "Ahụ m anaghị anabata ahụekere.", en: "My body does not accept groundnut." },
  { lang: "Swahili", text: "Nina mzio wa karanga.", en: "I am allergic to peanuts." },
  { lang: "Twi", text: "Nkate nye me.", en: "Groundnut does not agree with me." },
  { lang: "Amharic", text: "ኦቾሎኒ አለርጂ አለብኝ።", en: "I have a peanut allergy." },
];

export type Ingredient = { name: string; allergens?: Allergen[] | undefined; note?: string | undefined };

const I = (name: string, allergens?: Allergen[], note?: string): Ingredient => ({ name, allergens, note });

export const INGREDIENTS: Record<string, Ingredient[]> = {
  "Groundnut Soup": [I("Roasted groundnut paste", ["Peanut"], "The base of the soup — peanut in every spoonful."), I("Goat meat or chicken"), I("Smoked fish (koobi or herring)", ["Fish"], "Often flaked into the broth for depth."), I("Tomatoes, onion, pepper"), I("Seasoning cubes", ["Soy", "Wheat"], "Some brands contain soy or wheat — check labels."), I("Ginger, garlic")],
  "Egusi Soup": [I("Ground egusi (melon seeds)", undefined, "A seed, not a nut — rare seed allergy possible."), I("Palm oil"), I("Ground crayfish", ["Shellfish"], "Added to almost every pot, even when not listed."), I("Stockfish (okporoko)", ["Fish"], "Dried cod; flavours the whole soup."), I("Dried or smoked fish", ["Fish"]), I("Iru / ogiri (fermented locust bean or seeds)", undefined, "Fermented legume or seed seasoning."), I("Bitter leaf, ugu or spinach"), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Suya": [I("Thin-sliced beef or chicken"), I("Yaji spice", ["Peanut"], "Made from ground kuli-kuli (defatted peanut) — the main hazard."), I("Groundnut oil", ["Peanut"], "Often brushed on while grilling."), I("Ginger, chilli, garlic, onion powder"), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Moi Moi": [I("Peeled black-eyed beans", undefined, "A legume; cross-reactive in some peanut-allergic people."), I("Red bell pepper, onion, scotch bonnet"), I("Palm or vegetable oil"), I("Boiled eggs", ["Egg"], "Often hidden inside each wrap."), I("Ground crayfish", ["Shellfish"]), I("Corned beef or sardines", ["Fish"], "Common in party versions."), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Chin Chin": [I("Wheat flour", ["Wheat"]), I("Eggs", ["Egg"]), I("Butter or margarine", ["Milk"]), I("Evaporated or powdered milk", ["Milk"]), I("Sugar, nutmeg"), I("Vegetable or groundnut oil for frying", ["Peanut"], "Frying oil is often groundnut oil.")],
  "Puff-Puff": [I("Wheat flour", ["Wheat"]), I("Yeast, sugar, water"), I("Nutmeg"), I("Egg or milk (some recipes)", ["Egg", "Milk"]), I("Coconut milk (mandazi)", undefined, "Coconut — rarely allergenic but flag if sensitive."), I("Groundnut or vegetable oil", ["Peanut"], "Shared frying oil is a cross-contact risk.")],
  "Mafé": [I("Peanut butter or paste", ["Peanut"], "Main thickener."), I("Lamb, beef or chicken"), I("Tomato paste, onion"), I("Sweet potato, cabbage, carrot"), I("Fish sauce or dried fish (some homes)", ["Fish"]), I("Maggi / seasoning cubes", ["Soy", "Wheat"])],
  "Thieboudienne": [I("Broken rice"), I("Whole fish (thiof)", ["Fish"]), I("Guedj (fermented dried fish)", ["Fish"]), I("Yeet (fermented sea snail)", ["Shellfish"], "A mollusc used for flavour."), I("Rof stuffing: parsley, garlic, chilli"), I("Tomato paste, cabbage, carrot, cassava, aubergine"), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Injera with Wat": [I("Teff flour (injera)", undefined, "Naturally gluten-free…"), I("Wheat or barley blended in", ["Wheat"], "…but many restaurants mix in wheat flour."), I("Niter kibbeh (spiced clarified butter)", ["Milk"], "Used generously in wats."), I("Berbere spice"), I("Hard-boiled eggs (doro wat)", ["Egg"]), I("Ayib (fresh cheese)", ["Milk"], "Often served alongside."), I("Lentils, chicken or beef")],
  "Chapati": [I("Wheat flour", ["Wheat"]), I("Water, salt, sugar"), I("Oil or ghee", ["Milk"], "Ghee is clarified butter."), I("Milk (some recipes)", ["Milk"])],
  "Kuli-Kuli": [I("Roasted groundnuts, pressed", ["Peanut"], "Essentially pure peanut."), I("Ginger, chilli, salt"), I("Groundnut oil for frying", ["Peanut"])],
  "Ogbono Soup": [I("Ground ogbono (wild mango seed)"), I("Palm oil"), I("Ground crayfish", ["Shellfish"]), I("Periwinkle (isam)", ["Shellfish"], "Small sea snails."), I("Stockfish and dried fish", ["Fish"]), I("Assorted meat"), I("Ugu or okra"), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Bobotie": [I("Minced beef or lamb"), I("Bread soaked in milk", ["Wheat", "Milk"]), I("Egg custard topping", ["Egg", "Milk"]), I("Flaked almonds (some recipes)", ["Tree nut"]), I("Curry powder, turmeric, chutney, raisins"), I("Bay leaves")],
  "Benniseed Soup": [I("Ground benniseed (sesame)", ["Sesame"], "The base of the soup."), I("Dried fish", ["Fish"]), I("Dawadawa (fermented locust bean)"), I("Leafy greens"), I("Meat"), I("Ground crayfish (some homes)", ["Shellfish"])],
  "Meat Pie": [I("Wheat flour pastry", ["Wheat"]), I("Butter or margarine", ["Milk"]), I("Egg wash", ["Egg"]), I("Minced beef, potato, carrot"), I("Flour-thickened filling", ["Wheat"]), I("Seasoning cubes", ["Soy", "Wheat"])],
  "Nyama Choma with Kachumbari": [I("Grilled goat or beef"), I("Salt, lemon"), I("Marinade (some vendors)", ["Soy", "Milk"], "May include soy sauce or yoghurt."), I("Kachumbari: tomato, onion, chilli, coriander, lime")],
};
