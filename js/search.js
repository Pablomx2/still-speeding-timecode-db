// Fuzzy search and relevance ranking for camera catalog records.

const TIER = { EXACT: 4, PREFIX: 3, SUBSTRING: 2, TYPO: 1, CONTAINS: 0 };
const TIER_SCORE = [20, 40, 60, 80, 100];

export function normalize(str) {
  return String(str)
    .toLowerCase()
    .replace(/[\/\-(),"'`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a, b) {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  const d = Array.from({ length: al + 1 }, () => new Array(bl + 1).fill(0));
  for (let i = 0; i <= al; i++) d[i][0] = i;
  for (let j = 0; j <= bl; j++) d[0][j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, d[i - 2][j - 2] + 1);
      }
      d[i][j] = val;
    }
  }
  return d[al][bl];
}

function typoBudget(len) {
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  return 2;
}

const onlyDigits = (s) => s.replace(/\D/g, "");

function charsContained(token, word) {
  if (word.length < token.length) return false;
  const counts = {};
  for (const ch of word) counts[ch] = (counts[ch] || 0) + 1;
  for (const ch of token) {
    if (!counts[ch]) return false;
    counts[ch]--;
  }
  return true;
}

function wordMatch(token, word, allowFuzzy) {
  if (token === word) return { tier: TIER.EXACT, score: TIER_SCORE[TIER.EXACT] };
  if (token.length >= 2 && word.length >= 2) {
    if (word.startsWith(token) || (word.length >= 3 && token.startsWith(word))) {
      return { tier: TIER.PREFIX, score: TIER_SCORE[TIER.PREFIX] };
    }
    if (word.includes(token)) {
      return { tier: TIER.SUBSTRING, score: TIER_SCORE[TIER.SUBSTRING] };
    }
  }
  if (!allowFuzzy || token.length < 3) return null;
  if (onlyDigits(token) !== onlyDigits(word)) return null;
  const budget = typoBudget(token.length);
  if (budget > 0 && Math.abs(word.length - token.length) <= budget) {
    const dist = editDistance(token, word);
    if (dist <= budget) return { tier: TIER.TYPO, score: TIER_SCORE[TIER.TYPO] - dist * 5 };
  }
  if (Math.abs(word.length - token.length) <= 2 && charsContained(token, word)) {
    return { tier: TIER.CONTAINS, score: TIER_SCORE[TIER.CONTAINS] };
  }
  return null;
}

function tokenMatch(token, camera) {
  let best = null;
  for (const word of camera._words) {
    const m = wordMatch(token, word, true);
    if (m && (!best || m.score > best.score)) best = m;
  }
  for (const bigram of camera._bigrams) {
    const m = wordMatch(token, bigram, false);
    if (m && (!best || m.score > best.score)) best = m;
  }
  return best;
}

function queryMatch(tokens, camera) {
  let score = 0;
  let tier = Infinity;
  for (const t of tokens) {
    const m = tokenMatch(t, camera);
    if (!m) return null;
    score += m.score;
    if (m.tier < tier) tier = m.tier;
  }
  return { score, tier };
}

function betterMatch(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.tier !== a.tier) return b.tier > a.tier ? b : a;
  return b.score > a.score ? b : a;
}

export function indexCamera(cam) {
  const norm = normalize([cam.brand, cam.model, cam.tc, cam.audio].join(" "));
  const wordList = norm.split(" ").filter(Boolean);
  cam._words = [...new Set(wordList)];
  cam._bigrams = wordList.slice(0, -1).map((w, i) => w + wordList[i + 1]);
  return cam;
}

export function filterCameras(cameras, query, brand = "All") {
  const inBrand = brand === "All" ? cameras : cameras.filter((c) => c.brand === brand);
  const tokens = normalize(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return inBrand;

  const joinedQuery = tokens.length > 1 ? tokens.join("") : null;
  const joinedMatch = (camera) =>
    joinedQuery && (camera._words.includes(joinedQuery) || camera._bigrams.includes(joinedQuery))
      ? { tier: TIER.EXACT, score: TIER_SCORE[TIER.EXACT] }
      : null;

  const matches = inBrand
    .map((c) => ({ c, m: betterMatch(queryMatch(tokens, c), joinedMatch(c)) }))
    .filter((x) => x.m);

  const bestTier = matches.reduce((best, x) => Math.max(best, x.m.tier), -1);
  const minTier = bestTier >= TIER.PREFIX ? TIER.SUBSTRING : -1;

  return matches
    .filter((x) => x.m.tier >= minTier)
    .sort((a, b) => b.m.score - a.m.score)
    .map((x) => x.c);
}
