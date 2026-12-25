/**
 * What makes FundPatnr feel like it was made for this founder: examples from their own trade,
 * registration words and money from their own country, and advice in their own language.
 * Pure rules with no AI, so the browser and the server agree.
 */
import { FALLBACK_PER_USD } from "./funding/fx";
import type { CompanyStatus, Intake, PitchFacts } from "./types";

/* ---------------------------------------------------------------- country */

const COUNTRY_WORDS: [RegExp, string][] = [
  [/\b(uk|u\.k\.|united kingdom|great britain|britain|england|scotland|wales|northern ireland|london|manchester|birmingham|leeds|bristol|glasgow|edinburgh|liverpool|cardiff|belfast|sheffield|nottingham|newcastle|leicester)\b/i, "GB"],
  [/\b(nigeria|lagos|abuja|ibadan|port harcourt|kano|enugu|aba|onitsha|kaduna|benin city|abeokuta|ilorin|owerri|warri|uyo|calabar|jos|akure|asaba|sokoto|maiduguri)\b/i, "NG"],
  [/\b(ghana|accra|kumasi|tamale|takoradi)\b/i, "GH"],
  [/\b(kenya|nairobi|mombasa|kisumu)\b/i, "KE"],
  [/\b(south africa|cape town|johannesburg|durban|pretoria|soweto)\b/i, "ZA"],
  [/\b(uganda|kampala)\b/i, "UG"],
  [/\b(tanzania|dar es salaam|arusha)\b/i, "TZ"],
  [/\b(rwanda|kigali)\b/i, "RW"],
  [/\b(egypt|cairo|alexandria)\b/i, "EG"],
  [/\b(morocco|casablanca|marrakech|rabat)\b/i, "MA"],
  [/\b(india|mumbai|delhi|bangalore|bengaluru|chennai|hyderabad|kolkata|pune)\b/i, "IN"],
  [/\b(pakistan|karachi|lahore|islamabad)\b/i, "PK"],
  [/\b(bangladesh|dhaka)\b/i, "BD"],
  [/\b(saudi|ksa|riyadh|jeddah|dammam)\b/i, "SA"],
  [/\b(uae|dubai|abu dhabi|emirates)\b/i, "AE"],
  [/\b(canada|toronto|vancouver|montreal)\b/i, "CA"],
  [/\b(australia|sydney|melbourne|brisbane)\b/i, "AU"],
  [/\b(brazil|brasil|s[aã]o paulo|rio de janeiro)\b/i, "BR"],
  [/\b(mexico|méxico|guadalajara)\b/i, "MX"],
  [/\b(colombia|bogot[aá]|medell[ií]n)\b/i, "CO"],
  [/\b(chile|santiago)\b/i, "CL"],
  [/\b(ireland|dublin|germany|berlin|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|italy|rome|milan|belgium|austria|finland|greece)\b/i, "EU"],
  [/\b(us|usa|u\.s\.|united states|america|new york|california|san francisco|texas|delaware|boston|chicago|seattle|austin|detroit|atlanta|houston)\b/i, "US"],
];

/** The founder's country from where they say they are. "" when they haven't said or it isn't one we know. */
export function countryOf(location: string): string {
  // "Lagos, Nigeria" and "Kano" both work; the last place named wins, so "Paris, Texas" is the US.
  const parts = location.split(",").reverse();
  for (const p of [...parts, location]) for (const [re, code] of COUNTRY_WORDS) if (re.test(p)) return code;
  return "";
}

const ZONES: Record<string, string> = {
  "Africa/Lagos": "NG", "Africa/Accra": "GH", "Africa/Nairobi": "KE", "Africa/Johannesburg": "ZA", "Africa/Kampala": "UG", "Africa/Dar_es_Salaam": "TZ",
  "Africa/Kigali": "RW", "Africa/Cairo": "EG", "Africa/Casablanca": "MA", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Karachi": "PK", "Asia/Dhaka": "BD",
  "Asia/Riyadh": "SA", "Asia/Dubai": "AE", "Europe/London": "GB", "America/New_York": "US", "America/Chicago": "US", "America/Los_Angeles": "US", "America/Denver": "US",
  "America/Toronto": "CA", "America/Vancouver": "CA", "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "America/Sao_Paulo": "BR", "America/Mexico_City": "MX",
  "America/Bogota": "CO", "America/Santiago": "CL", "Europe/Dublin": "EU", "Europe/Paris": "EU", "Europe/Berlin": "EU", "Europe/Madrid": "EU", "Europe/Lisbon": "EU", "Europe/Rome": "EU", "Europe/Amsterdam": "EU",
};

/** A first guess before they've told us, from the clock on their own device. Only picks examples; never saved. */
export function guessCountry(): string {
  try {
    return ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone] ?? "";
  } catch {
    return "";
  }
}

const HERE: Record<string, { person: string; place: string }> = {
  NG: { person: "Amaka Obi", place: "Lagos, Nigeria" }, GH: { person: "Kofi Mensah", place: "Kumasi, Ghana" }, KE: { person: "Wanjiru Kamau", place: "Nairobi, Kenya" },
  ZA: { person: "Thandi Nkosi", place: "Durban, South Africa" }, UG: { person: "Grace Namutebi", place: "Kampala, Uganda" }, TZ: { person: "Neema Mushi", place: "Arusha, Tanzania" },
  RW: { person: "Aline Uwase", place: "Kigali, Rwanda" }, EG: { person: "Mona Hassan", place: "Cairo, Egypt" }, MA: { person: "Salma Idrissi", place: "Casablanca, Morocco" },
  IN: { person: "Priya Nair", place: "Pune, India" }, PK: { person: "Ayesha Khan", place: "Lahore, Pakistan" }, BD: { person: "Nusrat Rahman", place: "Dhaka, Bangladesh" },
  SA: { person: "Noura Alharbi", place: "Riyadh, Saudi Arabia" }, AE: { person: "Omar Saeed", place: "Dubai, UAE" }, US: { person: "Jordan Miller", place: "Atlanta, USA" },
  CA: { person: "Jordan Tremblay", place: "Toronto, Canada" }, AU: { person: "Alex Nguyen", place: "Melbourne, Australia" }, BR: { person: "Ana Souza", place: "São Paulo, Brazil" },
  MX: { person: "Lucía Hernández", place: "Guadalajara, Mexico" }, CO: { person: "Camila Rojas", place: "Medellín, Colombia" }, CL: { person: "Camila Soto", place: "Santiago, Chile" },
};
/** An example name and town for the empty boxes. */
export const localExample = (country: string) => HERE[country] ?? { person: "Alex Morgan", place: "Manchester, UK" };

/* ----------------------------------------------------------- registration */

type StatusOption = { id: CompanyStatus; label: string; hint: string };

/** The ways a business can be registered, in the words used where the founder is. */
export function statusOptions(country: string): StatusOption[] {
  const none: StatusOption = { id: "pre_inc", label: "Not registered yet", hint: "You may already be selling, but you haven't registered the business anywhere" };
  const ukLtd: StatusOption = { id: "uk_ltd", label: "UK limited company", hint: "Registered at Companies House" };
  if (country === "NG")
    return [
      none,
      { id: "sole_trader", label: "Business name", hint: "Your CAC certificate is for a business name, not a company" },
      { id: "global", label: "Limited company", hint: "Your CAC certificate says Ltd, with an RC number" },
      ukLtd,
    ];
  if (country === "GB")
    return [ukLtd, { id: "sole_trader", label: "Sole trader", hint: "You trade under your own name or a business name" }, none, { id: "global", label: "Limited company outside the UK", hint: "For example a US, Nigerian or EU company" }];
  return [
    none,
    { id: "sole_trader", label: "Just me, or a business name", hint: "You trade as yourself or under a registered name, without a separate company" },
    { id: "global", label: "Limited company", hint: country ? "A company with its own registration, separate from you" : "Registered outside the UK, for example a US, Nigerian or EU company" },
    ukLtd,
  ];
}

export function statusLabel(i: Pick<Intake, "status" | "location">): string {
  if (!i.status) return "";
  const c = countryOf(i.location);
  if (i.status === "uk_ltd") return "UK limited company";
  if (i.status === "pre_inc") return "Not registered yet";
  if (i.status === "global") return c && c !== "GB" ? "Limited company" : "Limited company outside the UK";
  return !c || c === "GB" ? "Sole trader" : c === "NG" ? "Registered business name" : "Trading as yourself or a business name";
}

/* ------------------------------------------------------------------ money */

const CURRENCY: Record<string, string> = {
  GB: "GBP", NG: "NGN", GH: "GHS", KE: "KES", ZA: "ZAR", UG: "UGX", TZ: "TZS", RW: "RWF", EG: "EGP", MA: "MAD", IN: "INR", PK: "PKR", BD: "BDT", SA: "SAR", AE: "AED",
  CA: "CAD", AU: "AUD", BR: "BRL", MX: "MXN", CO: "COP", CL: "CLP", EU: "EUR", US: "USD",
};
const SIGN: Record<string, string> = {
  GBP: "£", NGN: "₦", GHS: "GH₵", KES: "KSh ", ZAR: "R", UGX: "USh ", TZS: "TSh ", RWF: "RWF ", EGP: "E£", MAD: "MAD ", INR: "₹", PKR: "Rs ", BDT: "৳", SAR: "SAR ", AED: "AED ",
  CAD: "C$", AUD: "A$", BRL: "R$", MXN: "MX$", COP: "COL$", CLP: "CLP$", EUR: "€", USD: "$",
};
export const currencyFor = (country: string) => CURRENCY[country] ?? "GBP";
export const signOf = (currency: string) => (SIGN[currency] ?? `${currency} `).trim();

const perPound = (currency: string) => (FALLBACK_PER_USD[currency] ?? 1) / FALLBACK_PER_USD.GBP;
/** Roughly what an amount is worth in pounds. Matching compares funders in pounds; the founder sees their own money. */
export const toPounds = (amount: number, currency: string) => Math.max(1, Math.round(amount / perPound(currency)));

export function formatMoney(n: number, currency = "GBP"): string {
  const s = SIGN[currency] ?? `${currency} `;
  const short = (v: number) => String(Math.round(v * 100) / 100);
  return n >= 1_000_000 ? `${s}${short(n / 1_000_000)}m` : n >= 1000 ? `${s}${short(n / 1000)}k` : `${s}${n}`;
}

/** Amounts to choose from, as round numbers in the founder's own money. */
export function askOptions(currency: string): number[] {
  if (["GBP", "USD", "EUR", "CAD", "AUD"].includes(currency)) return [2000, 5000, 10000, 25000, 50000, 100000, 250000];
  const round = (n: number) => {
    const p = 10 ** Math.floor(Math.log10(n));
    return [1, 2, 5, 10].map((k) => k * p).sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
  };
  return [...new Set([500, 1000, 2500, 5000, 10000, 25000, 50000, 100000].map((g) => round(g * perPound(currency))))];
}

/** The founder's own figure still stands only while it matches the pounds amount, which other screens can change. */
const ownFigure = (i: Pick<Intake, "ask" | "askLocal">) =>
  i.askLocal && i.askLocal.currency !== "GBP" && toPounds(i.askLocal.amount, i.askLocal.currency) === i.ask ? i.askLocal : null;

/** How much they need, in their own money: "₦2m". */
export function askText(i: Pick<Intake, "ask" | "askLocal">): string {
  const own = ownFigure(i);
  return own ? formatMoney(own.amount, own.currency) : formatMoney(i.ask);
}

/** The same, with pounds beside it for Claude and for funders abroad: "₦2m (about £1k)". */
export function askFull(i: Pick<Intake, "ask" | "askLocal">): string {
  return ownFigure(i) ? `${askText(i)} (about ${formatMoney(Number(i.ask.toPrecision(2)))})` : formatMoney(i.ask);
}

/* --------------------------------------------------------------- language */

/** Languages Claude can give the plan and advice in. Buttons and headings stay in English. */
export const LANGUAGES: { id: string; label: string; name: string; from: string[] }[] = [
  { id: "en", label: "English", name: "English", from: [] },
  { id: "pcm", label: "Pidgin", name: "Nigerian Pidgin", from: ["NG", "GH"] },
  { id: "yo", label: "Yorùbá", name: "Yoruba", from: ["NG"] },
  { id: "ig", label: "Igbo", name: "Igbo", from: ["NG"] },
  { id: "ha", label: "Hausa", name: "Hausa", from: ["NG", "GH"] },
  { id: "tw", label: "Twi", name: "Twi", from: ["GH"] },
  { id: "sw", label: "Kiswahili", name: "Swahili", from: ["KE", "TZ", "UG", "RW"] },
  { id: "zu", label: "isiZulu", name: "Zulu", from: ["ZA"] },
  { id: "fr", label: "Français", name: "French", from: ["MA", "RW", "CA"] },
  { id: "ar", label: "العربية", name: "Arabic", from: ["SA", "AE", "EG", "MA"] },
  { id: "hi", label: "हिन्दी", name: "Hindi", from: ["IN"] },
  { id: "ur", label: "اردو", name: "Urdu", from: ["PK"] },
  { id: "bn", label: "বাংলা", name: "Bengali", from: ["BD", "IN"] },
  { id: "es", label: "Español", name: "Spanish", from: ["MX", "CO", "CL"] },
  { id: "pt", label: "Português", name: "Portuguese", from: ["BR"] },
];

/** English first, then the languages spoken where they are, then the rest. */
export function languagesFor(country: string) {
  const near = LANGUAGES.filter((l) => l.from.includes(country));
  return [LANGUAGES[0], ...near, ...LANGUAGES.slice(1).filter((l) => !near.includes(l))];
}

/** The name of the language they chose, or "" for English. Only a language on the list ever reaches Claude. */
export const languageName = (speak?: string) => (speak && speak !== "en" ? LANGUAGES.find((l) => l.id === speak)?.name ?? "" : "");

/** Tells Claude to talk to the founder in their language. Never add it to anything a funder will read. */
export function speakLine(i: Pick<Intake, "speak">, fields: string): string {
  const name = languageName(i.speak);
  return name
    ? `\nLanguage: write ${fields} in ${name}, in the everyday words a business owner uses, warm and respectful, never a caricature. Never guess from a name whether they are a man or a woman: where the language marks it, use the polite or plural form. Keep the names of schemes and organisations, "Funding matches", "Outreach" and "Apply" in English, and explain any money word in ${name}.`
    : "";
}

/* ------------------------------------------------------------------ trade */

export type Trade = "clothes" | "food" | "farm" | "beauty" | "shop" | "service" | "app";

const TRADE_WORDS: [Trade, RegExp][] = [
  ["clothes", /\b(cloth(es|ing)|fashion|tailor\w*|boutique|fabrics?|garments?|ankara|dress(es|maker|making)?|shoes?|footwear|sew(ing|n)?|wears|jewel\w*|bags?)\b/i],
  ["farm", /\b(farm\w*|poultry|livestock|crops?|fish(ery|eries| pond| ponds)|cassava|maize|cattle|goats?|agri\w*)\b/i],
  ["beauty", /\b(salons?|hair\w*|barb(er|ers|ing)|beauty|skincare|cosmetics?|make-?up|nails?|spa|wigs?)\b/i],
  ["food", /\b(foods?|bak(er|ery|eries|ing)|restaurants?|cafes?|cafés?|cater(er|ers|ing)|kitchens?|snacks?|drinks?|sauces?|meals?|cakes?|bread|buka|juice|spices?|chops)\b/i],
  ["service", /\b(clean(er|ers|ing)|clean (offices|homes|houses|schools)|plumb\w*|electric(al|ian|ians)|carpent\w*|builders?|construction|repairs?|mechanics?|laundry|logistics|deliver(y|ies)|transport|driv(er|ers|ing)|gyms?|academy|football|boxing|fitness|event planning|events|photograph\w*|music|film|dance|printing|tours?|hotels?|guest ?house|school|nursery|childcare|care home)\b/i],
  ["shop", /\b(shops?|stores?|retail\w*|market|stall|supermarket|provisions|trad(e|er|ers|ing)|wholesale|import\w*|resell\w*|sell(s|ing)?)\b/i],
];
/** Words that mean the product itself is technology, whatever trade it serves: "an app for salons" is an app. */
const TECH = /\b(apps?|software|saas|platforms?|marketplace|ai|a\.i\.|machine learning|algorithms?|apis?|sensors?|devices?|robot\w*|drones?|biotech\w*|blockchain|crypto|fintech|chatbots?|automation)\b/i;

/** The trade their words describe, or null when it isn't clear yet. */
export function tradeOf(text: string): Trade | null {
  if (TECH.test(text.replace(/whats ?app/gi, " "))) return "app";
  // The first trade named is usually the main one: "a bakery that delivers to schools" is food.
  // "Shop" and "sell" fit every trade, so they only count when nothing more exact is named.
  let best: { t: Trade; at: number } | null = null;
  for (const [t, re] of TRADE_WORDS) {
    const at = text.search(re);
    if (at >= 0 && (!best || (t !== "shop" && at < best.at))) best = { t, at };
  }
  return best?.t ?? null;
}

/** Businesses that grow from sales, such as shops, farms, kitchens and salons. Investment funds almost never back these, so their plan is different. */
export const isEveryday = (i: Pick<Intake, "building">) => {
  const t = tradeOf(i.building);
  return !!t && t !== "app";
};

export interface TradeExample {
  label: string;
  company: string;
  building: string;
  customer: string;
  problem: string;
  results: string;
  /** The rest of "Amaka, founder, ...". */
  team: string;
  spend: string;
  /** A clear amount of something, for "add a number". */
  number: string;
  facts: Partial<Record<keyof PitchFacts, string>>;
}

export const EXAMPLES: Record<Trade, TradeExample> = {
  clothes: {
    label: "Clothes", company: "Amaka Styles",
    building: "I make and sell ready-to-wear clothes for working women. They buy from my shop and on Instagram, and pay for each piece.",
    customer: "Working women aged 25 to 45", problem: "Women with office jobs struggle to find good work clothes that fit them well and don't cost too much.",
    results: "60 orders a month, and half are from people who bought before", team: "founder, 6 years as a tailor",
    spend: "Buy 3 industrial sewing machines and enough fabric for 500 pieces.", number: "3 sewing machines",
    facts: {
      problem: "Working women near me spend weekends going from tailor to tailor, and many clothes come back late or the wrong size.",
      solution: "A customer picks a style in the shop or on Instagram, gives her size, and collects it or gets it delivered in three days.",
      traction: "60 orders a month. Half are from people who bought before.",
      team: "I've been a tailor for 6 years. My sister keeps the accounts.",
      market: "About 4,000 women work in the offices near my shop. Most buy new work clothes every two or three months.",
      model: "Customers pay for each piece. About a third of the price is left after fabric and sewing.",
      competition: "They use a tailor, who is slow, or buy imported clothes that don't fit well.",
      whyNow: "More of my customers are back in the office five days a week and need work clothes.",
      milestone: "150 orders a month, and two more tailors hired.",
    },
  },
  food: {
    label: "Food", company: "Mama's Kitchen",
    building: "I cook and deliver lunch to office workers. They order on WhatsApp and pay for each meal.",
    customer: "Office workers within 3 km of my kitchen", problem: "Office workers have an hour for lunch, and the good places nearby have long queues.",
    results: "80 meals a day, and 5 offices that order every week", team: "founder, 8 years cooking in a hotel kitchen",
    spend: "Buy a second cooker and a freezer, and hire 1 cook for 6 months.", number: "80 more meals a day",
    facts: {
      problem: "Office workers near me wait 30 minutes for lunch, so many skip it or eat snacks.",
      solution: "They order on WhatsApp before 10am. We cook, and a rider brings the food by 1pm.",
      traction: "80 meals a day. 5 offices order every week.",
      team: "I cooked in a hotel kitchen for 8 years. My brother runs the deliveries.",
      market: "About 3,000 people work within 3 km of my kitchen, and most buy lunch every day.",
      model: "Customers pay for each meal. Offices pay every Friday for the week.",
      competition: "They queue at a restaurant or bring food from home. We are quicker than one and fresher than the other.",
      whyNow: "Two new office buildings opened on our street this year.",
      milestone: "200 meals a day, and 3 full-time jobs.",
    },
  },
  farm: {
    label: "Farming", company: "Green Yard Farm",
    building: "I raise chickens and sell eggs to shops and hotels in my town. They pay when I deliver, twice a week.",
    customer: "Shops, hotels and bakeries in my town", problem: "Shops and hotels run out of eggs because they come from far away and arrive late or broken.",
    results: "500 birds, and 12 shops that buy every week", team: "founder, 5 years running the farm",
    spend: "Build a second chicken house and buy 500 young hens and their first 4 months of feed.", number: "500 more birds",
    facts: {
      problem: "Shops in my town run out of eggs most weeks, because supplies come from another state and many arrive broken.",
      solution: "We collect eggs every morning and deliver to each shop twice a week.",
      traction: "500 birds. 12 shops buy every week.",
      team: "I've run the farm for 5 years. A vet visits every month.",
      market: "There are about 90 shops, bakeries and hotels in my town, and most buy eggs every week.",
      model: "Shops pay for each crate when we deliver. We also sell the manure to other farmers.",
      competition: "They buy eggs brought in by lorry. Ours are fresher and fewer are broken.",
      whyNow: "Transport costs have gone up, so eggs from far away now cost shops more.",
      milestone: "1,000 birds, and 25 shops buying every week.",
    },
  },
  beauty: {
    label: "Hair and beauty", company: "Crown Hair",
    building: "I run a hair salon with 4 chairs. Customers pay for each visit, and I also sell hair products.",
    customer: "Women and students who live near the salon", problem: "Customers wait hours at most salons near here, because nobody takes bookings.",
    results: "35 customers a week, and most come back every month", team: "founder, hairdresser for 7 years",
    spend: "Add 3 chairs and 2 dryers, and train 2 new stylists.", number: "3 more chairs",
    facts: {
      problem: "Women near me lose half a Saturday waiting at a salon, because nobody takes bookings.",
      solution: "Customers book by phone or WhatsApp, come at their time and leave within two hours.",
      traction: "35 customers a week. Most come back every month.",
      team: "I've been a hairdresser for 7 years and trained both of my stylists.",
      market: "About 5,000 women live within walking distance, and most visit a salon once a month.",
      model: "Customers pay for each visit. Hair products make up a fifth of my sales.",
      competition: "They go to salons with long waits, or do their hair at home.",
      whyNow: "A new estate has opened nearby, and it has no salon.",
      milestone: "70 customers a week, and two trainees with full-time jobs.",
    },
  },
  shop: {
    label: "Shop or trading", company: "Corner Store",
    building: "I run a shop that sells groceries and household goods to families nearby. They pay when they buy.",
    customer: "Families who live near the shop", problem: "Families nearby have to travel to the main market for everyday things.",
    results: "120 customers a day, open for 3 years", team: "founder, 3 years running the shop",
    spend: "Buy a bigger fridge and 3 months of stock.", number: "3 months of stock",
    facts: {
      problem: "Families near me spend an hour going to the main market for everyday things.",
      solution: "They walk in or send a message, and we pack the order for them to collect.",
      traction: "120 customers a day. We've been open for 3 years.",
      team: "I've run the shop for 3 years. My wife manages the stock.",
      market: "About 800 families live within a 10-minute walk, and each shops for food several times a week.",
      model: "We buy in bulk and sell at a small profit on each item.",
      competition: "They travel to the main market, which is cheaper but takes an hour.",
      whyNow: "Transport costs more now, so families want to buy close to home.",
      milestone: "200 customers a day, and a second shop ready to open.",
    },
  },
  service: {
    label: "Services", company: "Bright Clean",
    building: "We clean offices and schools every evening. Each one pays us monthly.",
    customer: "Offices and schools with 10 to 200 people", problem: "Offices and schools can't rely on their cleaners to turn up every day.",
    results: "9 customers who pay every month, and none has left", team: "founder, 4 years managing cleaning teams",
    spend: "Buy 2 floor machines and hire 4 cleaners for 6 months.", number: "4 new jobs",
    facts: {
      problem: "Office managers have to find a new cleaner at short notice several times a year.",
      solution: "We send the same team every evening, and a supervisor checks the work.",
      traction: "9 customers pay every month. None has left.",
      team: "I managed cleaning teams for 4 years. We now have 6 cleaners.",
      market: "There are about 250 offices and schools in our town, and most pay someone to clean.",
      model: "Each customer pays a fixed price every month.",
      competition: "They hire one person directly. When that person is ill, nobody comes.",
      whyNow: "Two new business parks open in our town next year.",
      milestone: "20 customers and 10 full-time cleaners.",
    },
  },
  app: {
    label: "App or tech", company: "Physiobook",
    building: "A booking app for independent physio clinics. The clinics pay monthly, and it reminds patients so fewer miss appointments.",
    customer: "Independent physio clinics", problem: "Clinics lose about 5 appointments a week because patients forget to come.",
    results: "12 clinics have tried it, and 4 pay every month", team: "founder, 6 years running a physio clinic",
    spend: "Hire a part-time developer for 6 months and run a paid trial with 10 clinics.", number: "10 clinics",
    facts: {
      problem: "Independent physio clinics lose about 5 appointments a week to no-shows, roughly £250.",
      solution: "Patients book online. The app texts them the day before, and offers cancelled slots to a waiting list.",
      traction: "12 clinics have tried it and 4 pay £40 a month.",
      team: "I ran a physio clinic for 6 years. My co-founder has built two booking apps.",
      market: "About 300 independent clinics in our region, most paying £30 to £60 a month for booking software.",
      model: "Each clinic pays £40 a month.",
      competition: "Most use a paper diary or a general booking tool. Neither fills cancelled slots.",
      whyNow: "Since the pandemic, most patients expect to book online.",
      milestone: "100 paying clinics and £4,000 a month in sales.",
    },
  },
};
