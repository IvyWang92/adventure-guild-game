/**
 * 【遊戲核心引擎】
 * 支援 window.GAME_CONFIG 欄位自動對接、每日旅行商人上限 1 位 (20%)、
 * 雙時間軸委託結算、補給道具、聯絡簿邀請與升階考試。
 */
(function () {
  const RAW_CFG = window.GAME_CONFIG || window.GameConfig || {};
  const G_RAW = RAW_CFG.global || {};

  const DEFAULT_ITEMS = [
    { id: "ITEM_POTION", name: "精靈治癒藥水", price: 120, desc: "任務成功率 +12%", effectType: "SUCCESS_BONUS", effectValue: 0.12 },
    { id: "ITEM_BOOTS", name: "疾風行軍靴", price: 180, desc: "縮短任務工期 1 天（最低 1 天）", effectType: "REDUCE_DURATION", effectValue: 1 },
    { id: "ITEM_COMPASS", name: "矮人精準羅盤", price: 150, desc: "保證本次出勤不延誤（必準時）", effectType: "GUARANTEE_ONTIME", effectValue: 1 }
  ];

  const DEFAULT_RANKS = [
    { rank: "F", combatMin: 10, combatMax: 25, relMin: 60, relMax: 80, puncMin: 60, puncMax: 80, compMin: 60, compMax: 80, shareRate: 0.1, weight: 35, specialties: ["草藥採集", "市鎮雜務", "商隊護衛", "城鎮建設"], minTownLevel: 6, upgradeReqExp: 100, upgradeCardPrice: 300, examDurationDays: 1, examRecCombat: 22 },
    { rank: "E", combatMin: 25, combatMax: 45, relMin: 75, relMax: 85, puncMin: 75, puncMax: 90, compMin: 75, compMax: 85, shareRate: 0.2, weight: 25, specialties: ["草藥採集", "商隊護衛", "魔物討伐", "城鎮建設", "魔物資源採集"], minTownLevel: 6, upgradeReqExp: 220, upgradeCardPrice: 800, examDurationDays: 1, examRecCombat: 40 },
    { rank: "D", combatMin: 45, combatMax: 70, relMin: 80, relMax: 90, puncMin: 80, puncMax: 90, compMin: 80, compMax: 90, shareRate: 0.3, weight: 18, specialties: ["魔物討伐", "商隊護衛", "遺跡探索", "寶物鑑定", "魔物資源採集"], minTownLevel: 5, upgradeReqExp: 400, upgradeCardPrice: 2000, examDurationDays: 2, examRecCombat: 65 },
    { rank: "C", combatMin: 70, combatMax: 95, relMin: 85, relMax: 95, puncMin: 85, puncMax: 95, compMin: 85, compMax: 95, shareRate: 0.4, weight: 10, specialties: ["魔物討伐", "遺跡探索", "古代鑑定", "商隊護衛", "寶物鑑定", "魔物資源採集"], minTownLevel: 4, upgradeReqExp: 650, upgradeCardPrice: 5000, examDurationDays: 2, examRecCombat: 90 },
    { rank: "B", combatMin: 95, combatMax: 130, relMin: 90, relMax: 98, puncMin: 90, puncMax: 98, compMin: 90, compMax: 98, shareRate: 0.45, weight: 8, specialties: ["魔物討伐", "遺跡探索", "高階護衛", "古代鑑定", "寶物鑑定", "魔物資源採集"], minTownLevel: 3, upgradeReqExp: 1000, upgradeCardPrice: 12000, examDurationDays: 3, examRecCombat: 120 },
    { rank: "A", combatMin: 130, combatMax: 150, relMin: 95, relMax: 100, puncMin: 95, puncMax: 100, compMin: 95, compMax: 100, shareRate: 0.5, weight: 3, specialties: ["魔物討伐", "遺跡探索", "高階護衛", "古代鑑定", "寶物鑑定", "魔物資源採集"], minTownLevel: 2, upgradeReqExp: 1500, upgradeCardPrice: 25000, examDurationDays: 3, examRecCombat: 145 },
    { rank: "S", combatMin: 150, combatMax: 180, relMin: 99, relMax: 100, puncMin: 99, puncMax: 100, compMin: 99, compMax: 100, shareRate: 0.55, weight: 1, specialties: ["魔物討伐", "遺跡探索", "高階護衛", "古代鑑定", "王族護衛", "寶物鑑定", "魔王討伐"], minTownLevel: 1, upgradeReqExp: 0, upgradeCardPrice: 0, examDurationDays: 0, examRecCombat: 0 }
  ];

  const rawRanks = RAW_CFG.adventurerRanks || RAW_CFG.ranks || DEFAULT_RANKS;
  const normalizedRanks = rawRanks.map((r, idx) => {
    const fb = DEFAULT_RANKS[idx] || DEFAULT_RANKS[0];
    return {
      rank: r.rank || fb.rank,
      combatMin: r.combatMin ?? r.minCombat ?? fb.combatMin,
      combatMax: r.combatMax ?? r.maxCombat ?? fb.combatMax,
      relMin: r.relMin ?? r.reliabilityMin ?? fb.relMin,
      relMax: r.relMax ?? r.reliabilityMax ?? fb.relMax,
      puncMin: r.puncMin ?? r.punctualityMin ?? fb.puncMin,
      puncMax: r.puncMax ?? r.punctualityMax ?? fb.puncMax,
      compMin: r.compMin ?? r.completionMin ?? fb.compMin,
      compMax: r.compMax ?? r.completionMax ?? fb.compMax,
      shareRate: r.shareRate ?? r.commissionRate ?? fb.shareRate,
      weight: r.weight ?? r.dailyWeight ?? fb.weight,
      specialties: Array.isArray(r.specialties) && r.specialties.length ? r.specialties : fb.specialties,
      minTownLevel: r.minTownLevel ?? fb.minTownLevel,
      upgradeReqExp: r.upgradeReqExp ?? r.reqExp ?? r.expToPromote ?? fb.upgradeReqExp,
      upgradeCardPrice: r.upgradeCardPrice ?? r.cardPrice ?? r.examCardPrice ?? fb.upgradeCardPrice,
      examDurationDays: r.examDurationDays ?? r.examDays ?? fb.examDurationDays,
      examRecCombat: r.examRecCombat ?? r.examCombat ?? fb.examRecCombat
    };
  });

  const rawGuildLevels = RAW_CFG.guildLevels || RAW_CFG.levels || [
    { level: 1, title: "無名小工會", reqFame: 0, reqGold: 0, maxQuestLevel: 1 },
    { level: 2, title: "鄉村新秀工會", reqFame: 50, reqGold: 1500, maxQuestLevel: 2 },
    { level: 3, title: "地方知名工會", reqFame: 200, reqGold: 5000, maxQuestLevel: 3 },
    { level: 4, title: "區域大型工會", reqFame: 600, reqGold: 15000, maxQuestLevel: 4 },
    { level: 5, title: "王國頂尖工會", reqFame: 1500, reqGold: 40000, maxQuestLevel: 5 },
    { level: 6, title: "傳說級世界工會", reqFame: 3000, reqGold: 100000, maxQuestLevel: 6 }
  ];

  const normalizedGuildLevels = rawGuildLevels.map((g, idx) => ({
    level: g.level ?? (idx + 1),
    title: g.title || g.name || `Lv.${idx + 1} 工會`,
    reqFame: g.reqFame ?? 0,
    reqGold: g.reqGold ?? 0,
    maxQuestLevel: g.maxQuestLevel ?? g.level ?? (idx + 1)
  }));

  const rawTowns = RAW_CFG.towns || [
    { id: "T1", name: "不知名的小漁村", level: 6, initialProsperity: -5, upgradeProsperity: 30, investCost: 500, investGain: 2, moveCost: 0, desc: "偏遠鄉村起點" },
    { id: "T2", name: "隔壁的鐵礦村", level: 5, initialProsperity: 30, upgradeProsperity: 100, investCost: 1500, investGain: 8, moveCost: 5000, desc: "隔壁的小村子" },
    { id: "T3", name: "有希望的小鎮", level: 4, initialProsperity: 100, upgradeProsperity: 300, investCost: 4000, investGain: 25, moveCost: 15000, desc: "人來人往的小鎮" },
    { id: "T4", name: "混亂的城市", level: 3, initialProsperity: 300, upgradeProsperity: 800, investCost: 6500, investGain: 40, moveCost: 40000, desc: "繁榮但混亂的城市" },
    { id: "T5", name: "繁榮的城市", level: 2, initialProsperity: 800, upgradeProsperity: 1500, investCost: 9000, investGain: 80, moveCost: 75000, desc: "安逸繁榮的城市" },
    { id: "T6", name: "世界的中心", level: 1, initialProsperity: 1500, upgradeProsperity: null, investCost: 12000, investGain: 100, moveCost: 150000, desc: "世界的中心" }
  ];

  const normalizedTowns = rawTowns.map((t, idx) => ({
    id: t.id || `T${idx + 1}`,
    name: t.name || `城鎮 ${idx + 1}`,
    level: t.level ?? (6 - idx),
    initialProsperity: t.initialProsperity ?? t.prosperity ?? 0,
    upgradeProsperity: t.upgradeProsperity ?? t.nextProsperity ?? null,
    investCost: t.investCost ?? 500,
    investGain: t.investGain ?? 2,
    moveCost: t.moveCost ?? 0,
    desc: t.desc || ""
  }));

  const rawQuests = RAW_CFG.quests || [];
  const normalizedQuests = rawQuests.map((q, idx) => ({
    id: q.id || `Q${String(idx + 1).padStart(3, "0")}`,
    name: q.name || "一般委託",
    reqTownLevel: q.reqTownLevel ?? 6,
    specialty: q.specialty || q.reqSpecialty || "市鎮雜務",
    needCombat: q.needCombat === true || q.needCombat === "是" || q.needCombat === 1,
    recCombat: q.recCombat ?? 0,
    reward: q.reward ?? q.baseReward ?? 200,
    prosperityGain: q.prosperityGain ?? q.prosperity ?? 0,
    fameGain: q.fameGain ?? q.fame ?? 2,
    desc: q.desc || "",
    dialogue: q.dialogue || "",
    reqGuildLevel: q.reqGuildLevel ?? 1,
    reqAdvRank: q.reqAdvRank || "F",
    deadlineDays: q.deadlineDays ?? 2,
    durationDays: q.durationDays ?? 1
  }));

  const rawItems = Array.isArray(RAW_CFG.items) && RAW_CFG.items.length
    ? RAW_CFG.items
    : (Array.isArray(RAW_CFG.supplies) && RAW_CFG.supplies.length ? RAW_CFG.supplies : DEFAULT_ITEMS);

  const CFG = {
    global: {
      defaultGuildName: G_RAW.defaultGuildName || "兩袖清風冒險工會",
      initialGold: G_RAW.initialGold ?? 500,
      initialDebt: G_RAW.initialDebt ?? 10000,
      dailyInterestRate: G_RAW.dailyInterestRate ?? 0.01,
      depositRate: G_RAW.depositRate ?? 0.3,
      penaltyRate: G_RAW.penaltyRate ?? 0.5,
      latePenaltyPerDay: G_RAW.latePenaltyRatePerDay ?? G_RAW.latePenaltyPerDay ?? 0.4,
      minDailyGuests: G_RAW.dailyGuestMin ?? G_RAW.minDailyGuests ?? 4,
      maxDailyGuests: G_RAW.dailyGuestMaxBase ?? G_RAW.maxDailyGuests ?? 7,
      fameStepForVisitor: G_RAW.visitorFameStep ?? G_RAW.fameStepForVisitor ?? 20,
      visitorBonusPerStep: G_RAW.visitorFameBonusPerStep ?? G_RAW.visitorBonusPerStep ?? 1,
      minVisitorCapFloor: G_RAW.dailyVisitorMinCap ?? G_RAW.minVisitorCapFloor ?? 1,
      baseContactFee: G_RAW.boardBaseContactFee ?? G_RAW.baseContactFee ?? 10,
      boardFeeMult: G_RAW.boardFeeMultiplierPerRank ?? 2,
      boardDailyRefreshCap: G_RAW.boardDailyMaxBase ?? G_RAW.boardDailyRefreshCap ?? 2,
      rivalGuildName: G_RAW.rivalGuildName || "皇家聖輝冒險團",
      rivalTargetFame: G_RAW.rivalTargetFame ?? 3000,
      sameRankBonus: G_RAW.sameRankSuccessBonus ?? G_RAW.sameRankBonus ?? 0.2,
      higherRankBonusPerLevel: G_RAW.higherRankSuccessBonusPerLevel ?? G_RAW.higherRankBonusPerLevel ?? 0.1,
      maxSameQuestPerDay: G_RAW.maxSameQuestPerDay ?? 1,
      addressBookInitCap: G_RAW.addressBookInitialCap ?? G_RAW.addressBookInitCap ?? 3,
      addressBookExpandStep: G_RAW.addressBookExpandStep ?? 2,
      addressBookExpandBaseCost: G_RAW.addressBookExpandBaseCost ?? 500,
      addressBookExpandMult: G_RAW.addressBookExpandCostMult ?? G_RAW.addressBookExpandMult ?? 1.8,
      addressBookSummonDays: G_RAW.addressBookSummonWaitDays ?? G_RAW.addressBookSummonDays ?? 1,
      baseQuestExp: G_RAW.baseQuestExp ?? 25,
      merchantDailyChance: G_RAW.merchantDailyChance ?? G_RAW.merchantChance ?? 0.2,
      maxDailyMerchants: G_RAW.maxDailyMerchants ?? 1
    },
    towns: normalizedTowns,
    adventurerRanks: normalizedRanks,
    guildLevels: normalizedGuildLevels,
    quests: normalizedQuests,
    items: rawItems
  };

  const SAVE_KEY = "adventure_guild_save_v3";

  const FIRST_NAMES = ["艾倫", "莉娜", "巴爾克", "米菈", "索倫", "菲歐娜", "雷歐", "克蕾雅", "加雷斯", "尤莉", "凱恩", "塞西莉亞", "羅蘭", "蒂娜", "哈克", "阿爾文", "休", "諾亞", "布蘭登", "托比", "奧斯卡", "賽巴斯", "尤里", "戴蒙", "吉爾", "馬庫斯", "伊恩", "艾琳", "薇薇安", "諾拉", "伊芙", "梅芙", "克洛伊", "海倫娜", "溫蒂", "蘇菲", "艾瑪", "露西", "莎拉"];
  const LAST_NAMES = ["鐵盾", "疾風", "星辰", "銀刃", "橡木", "赤焰", "晨曦", "灰狼", "岩錘", "白羽", "影步", "青藤", "霍克", "萊恩", "貝克", "格雷", "莫里斯", "芬奇", "諾頓", "卡特", "布萊克", "維斯", "奧爾登", "法蘭克"];
  const CLIENT_NAMES = ["老藥師葛林", "村長巴頓", "商隊領隊霍克", "鐵匠老王", "酒館老闆娘瑪莎", "礦場工頭狄克", "草藥學徒小梅", "行腳書商亞瑟"];
  const MERCHANT_NAMES = ["行商巴布", "神秘女子薇薇安", "矮人補給商銅鬚", "遠方行商卡洛斯"];

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function genId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function randomAdvName() {
    return `${pickOne(FIRST_NAMES)}・${pickOne(LAST_NAMES)}`;
  }

  function getTownById(id) {
    return CFG.towns.find(t => t.id === id) || CFG.towns[0];
  }

  function getGuildLevelCfg(level) {
    return CFG.guildLevels.find(g => g.level === level) || CFG.guildLevels[0];
  }

  function getRankCfg(rank) {
    return CFG.adventurerRanks.find(r => r.rank === rank) || CFG.adventurerRanks[0];
  }

  function getNextRankCfg(rank) {
    const idx = CFG.adventurerRanks.findIndex(r => r.rank === rank);
    if (idx < 0 || idx >= CFG.adventurerRanks.length - 1) return null;
    return CFG.adventurerRanks[idx + 1];
  }

  function getItemCfg(id) {
    return (CFG.items || []).find(it => it.id === id) || null;
  }

  function getAddressBookExpandCost(state) {
    const base = CFG.global.addressBookExpandBaseCost;
    const mult = CFG.global.addressBookExpandMult;
    const times = state.addressBookExpandCount || 0;
    return Math.round(base * Math.pow(mult, times));
  }

  function rollAdventurerByRank(rankCfg) {
    const rankIdx = Math.max(0, CFG.adventurerRanks.findIndex(r => r.rank === rankCfg.rank));
    const baseFee = CFG.global.baseContactFee;
    const feeMult = CFG.global.boardFeeMult;
    const specsPool = [...rankCfg.specialties];
    const specCount = Math.min(specsPool.length, rankIdx >= 2 ? 2 : 1);
    const specialties = [];
    while (specialties.length < specCount && specsPool.length > 0) {
      const i = Math.floor(Math.random() * specsPool.length);
      specialties.push(specsPool.splice(i, 1)[0]);
    }

    return {
      id: genId("ADV"),
      name: randomAdvName(),
      rank: rankCfg.rank,
      combat: randInt(rankCfg.combatMin, rankCfg.combatMax),
      reliability: randInt(rankCfg.relMin, rankCfg.relMax),
      punctuality: randInt(rankCfg.puncMin, rankCfg.puncMax),
      completion: randInt(rankCfg.compMin, rankCfg.compMax),
      shareRate: rankCfg.shareRate,
      specialties,
      contactFee: baseFee * Math.pow(feeMult, rankIdx),
      status: "AVAILABLE",
      exp: 0,
      inAddressBook: false
    };
  }

  function pickWeightedRank(townLevel) {
    const eligible = CFG.adventurerRanks.filter(r => r.minTownLevel >= townLevel);
    const pool = eligible.length > 0 ? eligible : [CFG.adventurerRanks[0]];
    const totalW = pool.reduce((sum, r) => sum + (r.weight || 1), 0);
    let roll = Math.random() * totalW;
    for (const r of pool) {
      roll -= (r.weight || 1);
      if (roll <= 0) return r;
    }
    return pool[0];
  }

  function createQuestClientGuest(state, usedQuestIds) {
    if (!CFG.quests || CFG.quests.length === 0) return null;
    const town = getTownById(state.townId);
    const gCfg = getGuildLevelCfg(state.guildLevel);
    const maxCap = CFG.global.maxSameQuestPerDay;

    const candidates = CFG.quests.filter(q =>
      q.reqTownLevel >= town.level &&
      q.reqGuildLevel <= (gCfg.maxQuestLevel || state.guildLevel) &&
      (usedQuestIds[q.id] || 0) < maxCap
    );
    const pool = candidates.length > 0 ? candidates : CFG.quests.filter(q => (usedQuestIds[q.id] || 0) < maxCap);
    if (pool.length === 0) return null;

    const tpl = pickOne(pool);
    usedQuestIds[tpl.id] = (usedQuestIds[tpl.id] || 0) + 1;

    return {
      type: "CLIENT_QUEST",
      name: pickOne(CLIENT_NAMES),
      greeting: tpl.dialogue || `你好，我這裡有一份「${tpl.name}」的委託想請貴工會幫忙！`,
      questTemplate: { ...tpl }
    };
  }

  function createWalkInAdventurerGuest(state) {
    const town = getTownById(state.townId);
    const rCfg = pickWeightedRank(town.level);
    const adv = rollAdventurerByRank(rCfg);
    return {
      type: "ADVENTURER",
      name: adv.name,
      greeting: `會長好！我是 ${adv.rank} 級冒險者${adv.name}，擅長${adv.specialties.join("、")}，今天有適合我的活嗎？`,
      adventurer: adv
    };
  }

  function createMerchantGuest() {
    const allItems = [...(CFG.items || [])];
    const picked = [];
    const count = Math.min(3, allItems.length);
    while (picked.length < count && allItems.length > 0) {
      const idx = Math.floor(Math.random() * allItems.length);
      picked.push(allItems.splice(idx, 1)[0]);
    }
    return {
      type: "MERCHANT",
      name: pickOne(MERCHANT_NAMES),
      greeting: "路過貴寶地！我這兒有些跑腿冒險最實用的補給道具，會長要挑幾件嗎？",
      items: picked
    };
  }

  function generateDailyGuests(state) {
    const fameBonus = Math.floor(state.fame / CFG.global.fameStepForVisitor) * CFG.global.visitorBonusPerStep;
    const minG = CFG.global.minDailyGuests;
    const maxG = Math.max(minG, CFG.global.maxDailyGuests + fameBonus);
    const totalGuests = randInt(minG, maxG);

    const queue = [];
    const dailyChance = CFG.global.merchantDailyChance;
    const maxMerchants = CFG.global.maxDailyMerchants;

    // 每天最多出現 1 位旅行商人，且整體出現率為 20%
    if (maxMerchants > 0 && Math.random() < dailyChance && Array.isArray(CFG.items) && CFG.items.length > 0) {
      queue.push(createMerchantGuest());
    }

    const usedQuestIds = {};
    while (queue.length < totalGuests) {
      if (Math.random() < 0.65) {
        const qGuest = createQuestClientGuest(state, usedQuestIds);
        if (qGuest) {
          queue.push(qGuest);
          continue;
        }
      }
      queue.push(createWalkInAdventurerGuest(state));
    }

    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    return queue;
  }

  function generateBoardAdventurers(state) {
    const town = getTownById(state.townId);
    const fameBonus = Math.floor(state.fame / CFG.global.fameStepForVisitor) * CFG.global.visitorBonusPerStep;
    const cap = Math.max(CFG.global.minVisitorCapFloor, CFG.global.boardDailyRefreshCap + fameBonus);
    const list = [];
    for (let i = 0; i < cap; i++) {
      const rCfg = pickWeightedRank(town.level);
      list.push(rollAdventurerByRank(rCfg));
    }
    return list;
  }

  function createInitialState(guildName, showTutorial = true) {
    const startTown = CFG.towns[0];
    const state = {
      hasStarted: false,
      guildName: guildName || CFG.global.defaultGuildName,
      day: 1,
      gold: CFG.global.initialGold,
      debt: CFG.global.initialDebt,
      fame: 0,
      guildLevel: 1,
      townId: startTown.id,
      prosperity: startTown.initialProsperity,
      guestQueue: [],
      currentGuestIndex: 0,
      activeQuests: [],
      availableAdventurers: [],
      boardAdventurers: [],
      addressBook: [],
      addressBookCap: CFG.global.addressBookInitCap,
      addressBookExpandCount: 0,
      pendingSummons: [],
      examCards: {},
      inventory: {},
      logs: [],
      lastDaySummary: null,
      tutorialDone: !showTutorial,
      tutorialStep: 0,
      victory: false,
      gameOver: false
    };

    state.guestQueue = generateDailyGuests(state);
    state.boardAdventurers = generateBoardAdventurers(state);
    state.logs.push({
      day: 1,
      type: "info",
      msg: `【${state.guildName}】在${startTown.name}正式掛牌營業！背負 ${state.debt.toLocaleString()} G 債務，目標成為世界第一冒險工會！`
    });
    return state;
  }

  function saveGame(state) {
    try {
      if (!state || !state.hasStarted) return;
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.hasStarted || !Array.isArray(parsed.guestQueue)) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function getCurrentGuest(state) {
    if (!state.guestQueue || state.currentGuestIndex >= state.guestQueue.length) return null;
    return state.guestQueue[state.currentGuestIndex];
  }

  function advanceGuest(state) {
    state.currentGuestIndex += 1;
  }

  function acceptCurrentGuestQuest(state) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "CLIENT_QUEST") return { ok: false, reason: "目前櫃檯不是委託客戶" };

    const tpl = guest.questTemplate;
    const gCfg = getGuildLevelCfg(state.guildLevel);
    if (tpl.reqGuildLevel > (gCfg.maxQuestLevel || state.guildLevel)) {
      return { ok: false, reason: `工會等級不足（需 Lv.${tpl.reqGuildLevel}）` };
    }

    const deposit = Math.round(tpl.reward * CFG.global.depositRate);
    const deadlineDays = tpl.deadlineDays || 2;
    const durationDays = tpl.durationDays || 1;
    const dueDay = state.day + deadlineDays;
    const dispatchDeadlineDay = state.day + Math.max(0, deadlineDays - durationDays);

    const questInstance = {
      instanceId: genId("QINST"),
      id: tpl.id,
      name: tpl.name,
      specialty: tpl.specialty,
      needCombat: !!tpl.needCombat,
      recCombat: tpl.recCombat || 0,
      totalReward: tpl.reward,
      deposit,
      prosperityGain: tpl.prosperityGain || 0,
      fameGain: tpl.fameGain || 0,
      desc: tpl.desc,
      reqGuildLevel: tpl.reqGuildLevel,
      reqAdvRank: tpl.reqAdvRank,
      acceptedDay: state.day,
      deadlineDays,
      durationDays,
      dueDay,
      dispatchDeadlineDay,
      remainingDays: durationDays,
      status: "ACCEPTED",
      assignedAdvId: null,
      usedItemId: null,
      isExam: false
    };

    state.gold += deposit;
    state.activeQuests.push(questInstance);
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `接下委託【${questInstance.name}】，先領取訂金 +${deposit} G（最晚第 ${dispatchDeadlineDay} 天結束前需派發）。`
    });
    advanceGuest(state);
    return { ok: true, quest: questInstance };
  }

  function recruitCurrentGuestAdventurer(state) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "ADVENTURER") return { ok: false, reason: "目前櫃檯不是登門冒險者" };
    state.availableAdventurers.push(guest.adventurer);
    state.logs.unshift({
      day: state.day,
      type: "info",
      msg: `接待了登門冒險者【${guest.adventurer.rank}級 ${guest.adventurer.name}】進入今日待命名單。`
    });
    advanceGuest(state);
    return { ok: true, adventurer: guest.adventurer };
  }

  function buyMerchantItem(state, itemId) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "MERCHANT") return { ok: false, reason: "目前櫃檯沒有行商" };
    const item = guest.items.find(it => it.id === itemId);
    if (!item) return { ok: false, reason: "行商沒有販售此道具" };
    if (state.gold < item.price) return { ok: false, reason: "資金不足" };

    state.gold -= item.price;
    state.inventory[item.id] = (state.inventory[item.id] || 0) + 1;
    state.logs.unshift({
      day: state.day,
      type: "info",
      msg: `向流浪行商購買了【${item.name}】（-${item.price} G）。`
    });
    return { ok: true };
  }

  function dismissCurrentGuest(state) {
    const guest = getCurrentGuest(state);
    if (!guest) return;
    advanceGuest(state);
  }

  function calculateSuccessChance(adv, quest, itemId) {
    const rankOrder = CFG.adventurerRanks.map(r => r.rank);
    const advRankIdx = Math.max(0, rankOrder.indexOf(adv.rank));
    const reqRankIdx = Math.max(0, rankOrder.indexOf(quest.reqAdvRank || "F"));
    const rankDiff = advRankIdx - reqRankIdx;

    let rate = (adv.completion / 100) * 0.55 + (adv.reliability / 100) * 0.25;

    if (rankDiff === 0) {
      rate += CFG.global.sameRankBonus;
    } else if (rankDiff > 0) {
      rate += CFG.global.sameRankBonus + rankDiff * CFG.global.higherRankBonusPerLevel;
    } else {
      rate += rankDiff * 0.15;
    }

    if (adv.specialties.includes(quest.specialty)) {
      rate += 0.15;
    } else {
      rate -= 0.15;
    }

    if (quest.needCombat && quest.recCombat > 0) {
      const ratio = adv.combat / quest.recCombat;
      if (ratio >= 1) {
        rate += Math.min(0.15, (ratio - 1) * 0.2);
      } else {
        rate -= (1 - ratio) * 0.45;
      }
    }

    if (itemId) {
      const it = getItemCfg(itemId);
      if (it && it.effectType === "SUCCESS_BONUS") {
        rate += it.effectValue;
      }
    }

    return Math.max(0.05, Math.min(0.99, rate));
  }

  function dispatchQuest(state, questInstanceId, advId, itemId) {
    const quest = state.activeQuests.find(q => q.instanceId === questInstanceId && q.status === "ACCEPTED");
    if (!quest) return { ok: false, reason: "找不到可派發的委託" };

    const adv = state.availableAdventurers.find(a => a.id === advId && a.status === "AVAILABLE");
    if (!adv) return { ok: false, reason: "該冒險者目前無法派發" };

    if (quest.isExam && adv.id !== quest.examAdvId) {
      return { ok: false, reason: "升階考試僅限指定考生本人參加" };
    }

    let duration = quest.durationDays;
    if (itemId) {
      if ((state.inventory[itemId] || 0) <= 0) return { ok: false, reason: "道具庫存不足" };
      const it = getItemCfg(itemId);
      state.inventory[itemId] -= 1;
      quest.usedItemId = itemId;
      if (it && it.effectType === "REDUCE_DURATION") {
        duration = Math.max(1, duration - Math.round(it.effectValue));
      }
    }

    quest.status = "ON_QUEST";
    quest.assignedAdvId = adv.id;
    quest.remainingDays = duration;
    adv.status = quest.isExam ? "EXAM_QUEST" : "ON_QUEST";

    state.logs.unshift({
      day: state.day,
      type: "info",
      msg: `派發【${adv.rank}級 ${adv.name}】執行委託【${quest.name}】（預計工期 ${duration} 天）。`
    });
    return { ok: true };
  }

  function hireBoardAdventurer(state, advId) {
    const idx = state.boardAdventurers.findIndex(a => a.id === advId);
    if (idx < 0) return { ok: false, reason: "布告欄找不到此冒險者" };
    const adv = state.boardAdventurers[idx];
    if (state.gold < adv.contactFee) return { ok: false, reason: "資金不足支付聯絡費" };

    state.gold -= adv.contactFee;
    state.boardAdventurers.splice(idx, 1);
    state.availableAdventurers.push(adv);
    state.logs.unshift({
      day: state.day,
      type: "info",
      msg: `支付聯絡費 ${adv.contactFee} G，從布告欄傳喚了【${adv.rank}級 ${adv.name}】前來待命。`
    });
    return { ok: true };
  }

  function addToAddressBook(state, advId) {
    if (state.addressBook.some(a => a.id === advId)) {
      return { ok: false, reason: "該冒險者已在聯絡簿中" };
    }
    if (state.addressBook.length >= state.addressBookCap) {
      return { ok: false, reason: "聯絡簿已滿，請先擴充上限" };
    }

    const eligibleList = state.lastDaySummary?.eligibleForAddressBook || [];
    const adv = state.availableAdventurers.find(a => a.id === advId) ||
                eligibleList.find(a => a.id === advId);
    if (!adv) return { ok: false, reason: "找不到該冒險者" };

    adv.inAddressBook = true;
    const inSummary = eligibleList.find(a => a.id === advId);
    if (inSummary) inSummary.inAddressBook = true;

    state.addressBook.push({
      ...adv,
      status: "AVAILABLE",
      inAddressBook: true,
      exp: adv.exp || 0
    });
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `將【${adv.rank}級 ${adv.name}】加入了冒險者聯絡簿。`
    });
    return { ok: true };
  }

  function expandAddressBook(state) {
    const cost = getAddressBookExpandCost(state);
    if (state.gold < cost) return { ok: false, reason: "資金不足" };
    state.gold -= cost;
    state.addressBookExpandCount = (state.addressBookExpandCount || 0) + 1;
    state.addressBookCap += CFG.global.addressBookExpandStep;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `花費 ${cost} G 擴充聯絡簿上限至 ${state.addressBookCap} 人。`
    });
    return { ok: true };
  }

  function buyExamCard(state, rank) {
    const rCfg = getRankCfg(rank);
    const nextR = getNextRankCfg(rank);
    if (!rCfg || !nextR || !rCfg.upgradeCardPrice) return { ok: false, reason: "此階級無法購買升階任務卡" };
    if (state.gold < rCfg.upgradeCardPrice) return { ok: false, reason: "資金不足" };

    state.gold -= rCfg.upgradeCardPrice;
    state.examCards[rank] = (state.examCards[rank] || 0) + 1;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `購買了【${rank} → ${nextR.rank} 升階任務卡】（-${rCfg.upgradeCardPrice} G）。`
    });
    return { ok: true };
  }

  function summonFromAddressBook(state, advId) {
    const adv = state.addressBook.find(a => a.id === advId);
    if (!adv) return { ok: false, reason: "聯絡簿找不到此人" };
    if (adv.status !== "AVAILABLE") return { ok: false, reason: "該冒險者目前正忙" };
    if (state.availableAdventurers.some(a => a.id === advId)) return { ok: false, reason: "已在今日待命名單中" };
    if (state.pendingSummons.some(s => s.advId === advId)) return { ok: false, reason: "已預約聯絡，明天就會到場" };

    const waitDays = CFG.global.addressBookSummonDays;
    state.pendingSummons.push({ advId, arriveDay: state.day + waitDays });
    state.logs.unshift({
      day: state.day,
      type: "info",
      msg: `透過聯絡簿免費傳喚了【${adv.rank}級 ${adv.name}】，預計第 ${state.day + waitDays} 天報到。`
    });
    return { ok: true };
  }

  function startExamForAdventurer(state, advId) {
    const adv = state.addressBook.find(a => a.id === advId);
    if (!adv) return { ok: false, reason: "僅限聯絡簿熟客參加升階考試" };
    const rCfg = getRankCfg(adv.rank);
    const nextR = getNextRankCfg(adv.rank);
    if (!nextR) return { ok: false, reason: "已達最高 S 級" };
    if ((adv.exp || 0) < (rCfg.upgradeReqExp || 0)) return { ok: false, reason: "經驗值尚未達標" };
    if ((state.examCards[adv.rank] || 0) <= 0) return { ok: false, reason: `缺少 ${adv.rank} 級升階任務卡` };
    if (adv.status !== "AVAILABLE") return { ok: false, reason: "冒險者目前不在待命狀態" };

    state.examCards[adv.rank] -= 1;
    if (!state.availableAdventurers.some(a => a.id === adv.id)) {
      state.availableAdventurers.push(adv);
    }

    const dur = rCfg.examDurationDays || 1;
    const examQuest = {
      instanceId: genId("EXAM"),
      id: `EXAM_${adv.rank}_TO_${nextR.rank}`,
      name: `【升階考試】${adv.name}（${adv.rank} → ${nextR.rank}）`,
      specialty: adv.specialties[0] || "魔物討伐",
      needCombat: true,
      recCombat: rCfg.examRecCombat || 20,
      totalReward: 0,
      deposit: 0,
      prosperityGain: 0,
      fameGain: 5,
      desc: `${adv.name} 的 ${nextR.rank} 級工會認證升階試煉。`,
      reqGuildLevel: 1,
      reqAdvRank: adv.rank,
      acceptedDay: state.day,
      deadlineDays: dur + 2,
      durationDays: dur,
      dueDay: state.day + dur + 2,
      dispatchDeadlineDay: state.day + 2,
      remainingDays: dur,
      status: "ACCEPTED",
      assignedAdvId: null,
      usedItemId: null,
      isExam: true,
      examAdvId: adv.id,
      targetRank: nextR.rank
    };

    state.activeQuests.push(examQuest);
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `為【${adv.name}】開啟了 ${nextR.rank} 級升階考試委託！`
    });
    return { ok: true, examQuest };
  }

  function payDebt(state, amount) {
    const pay = Math.min(state.gold, state.debt, Math.max(0, Math.floor(amount)));
    if (pay <= 0) return { ok: false, reason: "無可用資金或已無債務" };
    state.gold -= pay;
    state.debt -= pay;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `償還債務 ${pay.toLocaleString()} G，剩餘債務 ${state.debt.toLocaleString()} G。`
    });
    checkVictory(state);
    return { ok: true, paid: pay };
  }

  function upgradeGuildLevel(state) {
    const next = getGuildLevelCfg(state.guildLevel + 1);
    if (!next || next.level === state.guildLevel) return { ok: false, reason: "已達最高工會等級" };
    if (state.fame < next.reqFame) return { ok: false, reason: "名聲不足" };
    if (state.gold < next.reqGold) return { ok: false, reason: "資金不足" };

    state.gold -= next.reqGold;
    state.guildLevel = next.level;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `工會正式晉升為 Lv.${next.level}【${next.title}】！`
    });
    checkVictory(state);
    return { ok: true };
  }

  function investTown(state) {
    const town = getTownById(state.townId);
    if (state.gold < town.investCost) return { ok: false, reason: "資金不足" };
    state.gold -= town.investCost;
    state.prosperity += town.investGain;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `投資建設${town.name}（-${town.investCost} G），繁榮度提升 +${town.investGain}（現 ${state.prosperity}）。`
    });
    return { ok: true };
  }

  function moveTown(state, targetTownId) {
    const target = getTownById(targetTownId);
    if (!target || target.id === state.townId) return { ok: false, reason: "無法搬遷至此城鎮" };
    const cost = target.moveCost || 0;
    if (state.gold < cost) return { ok: false, reason: "搬遷資金不足" };

    state.gold -= cost;
    state.townId = target.id;
    state.prosperity = target.initialProsperity;
    state.logs.unshift({
      day: state.day,
      type: "ok",
      msg: `花費 ${cost.toLocaleString()} G 將工會搬遷至【${target.name}】！`
    });
    return { ok: true };
  }

  function checkVictory(state) {
    const maxLv = CFG.guildLevels[CFG.guildLevels.length - 1].level;
    if (state.debt <= 0 && state.guildLevel >= maxLv && state.fame > CFG.global.rivalTargetFame) {
      state.victory = true;
    }
  }

  function endDay(state) {
    if (state.gameOver) return { ok: false, reason: "遊戲已結束" };

    const goldBefore = state.gold;
    const report = {
      day: state.day,
      completedQuests: [],
      failedQuests: [],
      breachedQuests: [],
      eligibleForAddressBook: [],
      interestAdded: 0,
      netGoldChange: 0,
      dismissed: false
    };

    const remainingActive = [];
    for (const q of state.activeQuests) {
      if (q.status === "ACCEPTED") {
        if (state.day >= q.dispatchDeadlineDay) {
          const penalty = Math.round(q.totalReward * CFG.global.penaltyRate);
          const fameLoss = Math.max(1, Math.round((q.fameGain || 2) * 0.5));
          state.gold -= penalty;
          state.fame = Math.max(0, state.fame - fameLoss);
          report.breachedQuests.push({
            name: q.name,
            reason: "超過最晚派發期限未出勤",
            penalty,
            fameLoss
          });
          state.logs.unshift({
            day: state.day,
            type: "danger",
            msg: `違約！委託【${q.name}】逾期未派人出發，賠償 -${penalty} G，名聲 -${fameLoss}。`
          });
        } else {
          remainingActive.push(q);
        }
      } else if (q.status === "ON_QUEST") {
        const adv = state.availableAdventurers.find(a => a.id === q.assignedAdvId) ||
                    state.addressBook.find(a => a.id === q.assignedAdvId);
        const usedItem = q.usedItemId ? getItemCfg(q.usedItemId) : null;

        let progress = 1;
        const guaranteedOnTime = usedItem && usedItem.effectType === "GUARANTEE_ONTIME";
        if (!guaranteedOnTime && adv && Math.random() > (adv.punctuality / 100)) {
          progress = 0;
        }
        q.remainingDays -= progress;

        if (q.remainingDays <= 0) {
          const chance = adv ? calculateSuccessChance(adv, q, q.usedItemId) : 0.5;
          const success = Math.random() <= chance;

          if (success) {
            const lateDays = Math.max(0, state.day - q.dueDay);
            const isLate = lateDays > 0;
            const grossRemaining = Math.max(0, q.totalReward - q.deposit);
            const advShare = adv ? Math.round(q.totalReward * adv.shareRate) : 0;
            let payout = Math.max(0, grossRemaining - advShare);

            if (isLate) {
              const lateDeduction = Math.round(q.totalReward * CFG.global.latePenaltyPerDay * lateDays);
              payout = Math.max(0, payout - lateDeduction);
            }

            const fameGain = isLate ? 0 : (q.fameGain || 0);
            const prosperityGain = q.prosperityGain || 0;

            state.gold += payout;
            state.fame += fameGain;
            state.prosperity += prosperityGain;

            if (q.isExam && adv && q.targetRank) {
              const nextRCfg = getRankCfg(q.targetRank);
              adv.rank = q.targetRank;
              adv.exp = 0;
              adv.combat = Math.max(adv.combat, nextRCfg.combatMin);
              adv.reliability = Math.max(adv.reliability, nextRCfg.relMin);
              adv.punctuality = Math.max(adv.punctuality, nextRCfg.puncMin);
              adv.completion = Math.max(adv.completion, nextRCfg.compMin);
              adv.shareRate = nextRCfg.shareRate;
              state.logs.unshift({
                day: state.day,
                type: "ok",
                msg: `恭喜！【${adv.name}】通過升階考試，正式晉升為 ${adv.rank} 級冒險者！`
              });
            } else if (adv) {
              const baseExp = CFG.global.baseQuestExp * (q.reqGuildLevel || 1);
              const expGain = isLate ? Math.round(baseExp * 0.5) : baseExp;
              adv.exp = (adv.exp || 0) + expGain;
              const inBook = state.addressBook.find(a => a.id === adv.id);
              if (inBook) inBook.exp = adv.exp;
            }

            report.completedQuests.push({
              name: q.name,
              advName: adv ? adv.name : "冒險者",
              isLate,
              lateDays,
              payout,
              fameGain,
              prosperityGain
            });

            state.logs.unshift({
              day: state.day,
              type: "ok",
              msg: `委託【${q.name}】完成（${adv ? adv.name : "冒險者"}）${isLate ? `，遲到 ${lateDays} 天` : ""}：實收 +${payout} G，名聲 +${fameGain}，繁榮 +${prosperityGain}。`
            });

            if (adv && !q.isExam && !adv.inAddressBook && !state.addressBook.some(a => a.id === adv.id)) {
              if (!report.eligibleForAddressBook.some(e => e.id === adv.id)) {
                report.eligibleForAddressBook.push({ ...adv, status: "AVAILABLE" });
              }
            }
          } else {
            const penalty = q.isExam ? 0 : Math.round(q.totalReward * CFG.global.penaltyRate);
            const fameLoss = q.isExam ? 0 : Math.max(1, Math.round((q.fameGain || 2) * 0.5));
            state.gold -= penalty;
            state.fame = Math.max(0, state.fame - fameLoss);

            report.failedQuests.push({
              name: q.name,
              advName: adv ? adv.name : "冒險者",
              penalty,
              fameLoss
            });

            state.logs.unshift({
              day: state.day,
              type: "danger",
              msg: `委託【${q.name}】執行失敗（${adv ? adv.name : "冒險者"}）：賠償 -${penalty} G，名聲 -${fameLoss}。`
            });
          }

          if (adv) {
            adv.status = "AVAILABLE";
            const inBook = state.addressBook.find(a => a.id === adv.id);
            if (inBook) inBook.status = "AVAILABLE";
          }
        } else {
          remainingActive.push(q);
        }
      }
    }
    state.activeQuests = remainingActive;

    if (state.debt > 0) {
      const interest = Math.ceil(state.debt * CFG.global.dailyInterestRate);
      state.debt += interest;
      report.interestAdded = interest;
    }

    state.day += 1;
    state.availableAdventurers = state.availableAdventurers.filter(a => a.status !== "AVAILABLE");

    const stillPending = [];
    for (const s of state.pendingSummons) {
      if (s.arriveDay <= state.day) {
        const bookAdv = state.addressBook.find(a => a.id === s.advId);
        if (bookAdv && !state.availableAdventurers.some(a => a.id === bookAdv.id)) {
          bookAdv.status = "AVAILABLE";
          state.availableAdventurers.push(bookAdv);
          state.logs.unshift({
            day: state.day,
            type: "info",
            msg: `聯絡簿熟客【${bookAdv.rank}級 ${bookAdv.name}】依約前來工會報到！`
          });
        }
      } else {
        stillPending.push(s);
      }
    }
    state.pendingSummons = stillPending;

    state.guestQueue = generateDailyGuests(state);
    state.currentGuestIndex = 0;
    state.boardAdventurers = generateBoardAdventurers(state);

    report.netGoldChange = state.gold - goldBefore;
    state.lastDaySummary = report;

    if (state.gold < -2000) {
      state.gameOver = true;
    }
    checkVictory(state);

    return { ok: true, report };
  }

  window.GameEngine = {
    CFG,
    saveGame,
    loadGame,
    createInitialState,
    getTownById,
    getGuildLevelCfg,
    getRankCfg,
    getNextRankCfg,
    getItemCfg,
    getAddressBookExpandCost,
    getCurrentGuest,
    acceptCurrentGuestQuest,
    recruitCurrentGuestAdventurer,
    buyMerchantItem,
    dismissCurrentGuest,
    calculateSuccessChance,
    dispatchQuest,
    hireBoardAdventurer,
    addToAddressBook,
    expandAddressBook,
    buyExamCard,
    summonFromAddressBook,
    startExamForAdventurer,
    payDebt,
    upgradeGuildLevel,
    investTown,
    moveTown,
    endDay
  };
})();
