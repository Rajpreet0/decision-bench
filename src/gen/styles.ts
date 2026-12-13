export const PERSONAS = [
  "a busy parent texting between errands",
  "a university student",
  "a retiree who writes formally",
  "a non-native English speaker (German, Spanish, Turkish, Polish or Vietnamese background)",
  "a stressed office worker",
  "a teenager who uses slang and emojis",
  "a long-time member who knows the staff",
  "a first-time visitor who is unsure how things work",
  "someone writing on behalf of a partner or friend",
  "a very polite person who over-explains",
  "a blunt person who uses as few words as possible",
  "someone who is clearly in a hurry",
] as const;

export const CHANNELS = ["SMS", "WhatsApp", "Instagram DM", "website chat widget", "email"] as const;

export const LENGTHS = [
  "2 to 5 words",
  "one short sentence",
  "one or two sentences",
  "three to five sentences with some context",
] as const;

export const QUIRKS = [
  "clean writing, no quirks",
  "a few typos",
  "all lowercase, no punctuation",
  "one or two emojis",
  "common abbreviations (pls, tmrw, u, thx)",
  "a greeting and a sign-off with a first name",
  "starts with an irrelevant detail",
  "mentions a short personal reason or context",
  "very enthusiastic tone",
  "indirect: the request is implied, never stated outright (e.g. \"can't make it tonight\" instead of \"cancel\")",
  "indirect: describes the situation and leaves the studio to work out what is needed",
] as const;

export const NAMES = [
  "Aisha", "Ben", "Carlos", "Dana", "Emeka", "Fatima", "Grace", "Hiro", "Ines", "Jonas", "Kemal", "Lena",
  "Mateo", "Nadia", "Olu", "Pia", "Quentin", "Rosa", "Sven", "Tara", "Umar", "Vera", "Wei", "Yara", "Zoltan",
  "Ahmed", "Bianca", "Chidi", "Dmitri", "Elif", "Freya", "Gabriel", "Hana", "Ivan", "Julia", "Kofi", "Lucia",
] as const;

export const DETAILS = {
  classes: ["vinyasa", "yin", "hot yoga", "hatha", "ashtanga", "power yoga", "restorative", "prenatal yoga",
    "kids yoga", "reformer pilates", "mat pilates", "aerial yoga", "meditation", "core flow", "gentle yoga", "sunset flow"],
  teachers: ["Maria", "Anna", "Tom", "Priya", "Lukas", "Sofia", "Kenji", "Amara"],
  plans: ["monthly unlimited", "10-class pass", "5-class pack", "intro month", "annual plan", "single drop-in"],
  events: ["full moon flow", "mobility workshop", "beginners' series", "retreat day", "outdoor yoga in the park"],
};