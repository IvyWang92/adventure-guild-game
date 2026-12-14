/**
 * 【遊戲核心引擎】
 * 負責：深空當鋪逐位迎客、雙時間軸（期限/工期/派發截止日/遲到扣薪）、
 * 聯絡簿、升階考試任務卡、補給道具、城鎮繁榮度、債務利息與存檔管理。
 */
(function () {
  const CFG = window.GAME_CONFIG;
  const STORAGE_KEY = "GUILD_TYCOON_SAVE_V2";

  const SURNAMES = ["林", "陳", "張", "李", "王", "蘇", "蕭", "許", "鄭", "謝", "葉", "白", "艾", "羅", "雷", "凱", "亞", "諾"];
  const GIVEN_NAMES = ["阿哲", "小雨", "雷歐", "薇薇", "凱恩", "米亞", "賽勒", "露娜", "阿修", "菲娜", "里昂", "伊娃", "巴特", "莉莉", "克里斯", "艾莉", "索爾", "瑪雅"];
  const TITLES = ["見習生", "旅人", "劍士", "斥候", "學者", "老手", "獵手", "行者"];

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getTownById(id) {
    return CFG.towns.find(t => t.id === id) || CFG.towns[0];
  }

  function getGuildLevelCfg(level) {
    return CFG.guildLevels.find(l => l.level === level) || CFG.guildLevels[0];
  }

  function getRankCfg(rank) {
    return CFG.adventurerRanks.find(r => r.rank === rank) || CFG.adventurerRanks[0];
  }

  function getNextRankCfg(rank) {
    const cur = getRankCfg(rank);
    return CFG.adventurerRanks.find(r => r.numericLevel === cur.numericLevel + 1) || null;
  }

  function getItemCfg(itemId) {
    return CFG.items.find(i => i.id === itemId) || null;
  }

  function generateAdventurerName(usedNames = new Set()) {
    for (let i = 0; i < 40; i++) {
      const name = `${pickRandom(SURNAMES)}${pickRandom(GIVEN_NAMES)}`;
      if (!usedNames.has(name)) return name;
    }
    return `${pickRandom(SURNAMES)}${pickRandom(GIVEN_NAMES)}·${pickRandom(TITLES)}`;
  }

  function rollAdventurerStats(rankStr, floorStats = null) {
    const rCfg = getRankCfg(rankStr);
    const combat = randInt(rCfg.combatMin, rCfg.combatMax);
    const reliability = randInt(rCfg.reliabilityMin, rCfg.reliabilityMax);
    const punctuality = randInt(rCfg.punctualityMin, rCfg.punctualityMax);
    const completion = randInt(rCfg.completionMin, rCfg.completionMax);

    if (!floorStats) {
      return { combat, reliability, punctuality, completion };
    }
    return {
      combat: Math.max(floorStats.combat || 0, combat),
      reliability: Math.max(floorStats.reliability || 0, reliability),
      punctuality: Math.max(floorStats.punctuality || 0, punctuality),
      completion: Math.max(floorStats.completion || 0, completion)
    };
  }

  function createAdventurer(rankStr, townLevel, usedNames = new Set(), existingFloor = null, exp = 0) {
    const rCfg = getRankCfg(rankStr);
    const stats = rollAdventurerStats(rankStr, existingFloor);
    const specCount = rCfg.numericLevel >= 4 ? 3 : (rCfg.numericLevel >= 2 ? 2 : 1);
    const pool = [...rCfg.specialties];
    const specialties = [];
    while (specialties.length < specCount && pool.length > 0) {
      const idx = randInt(0, pool.length - 1);
      specialties.push(pool.splice(idx, 1)[0]);
    }
    return {
      id: "ADV_" + Math.random().toString(36).slice(2, 9),
      name: generateAdventurerName(usedNames),
      rank: rCfg.rank,
      combat: stats.combat,
      reliability: stats.reliability,
      punctuality: stats.punctuality,
      completion: stats.completion,
      shareRate: rCfg.shareRate,
      specialties,
      exp,
      status: "AVAILABLE", // AVAILABLE | ON_QUEST | EXAM_QUEST
      assignedQuestId: null,
      inAddressBook: false
    };
  }

  function createQuestInstance(questTpl, day) {
    const totalReward = questTpl.reward;
    const deposit = Math.round(totalReward * CFG.global.depositRate);
    const deadlineDays = questTpl.deadlineDays || 3;
    const durationDays = questTpl.durationDays || 1;
    const dispatchDeadlineDay = day + Math.max(0, deadlineDays - durationDays);

    return {
      instanceId: "QST_" + Math.random().toString(36).slice(2, 9),
      templateId: questTpl.id,
      isExam: false,
      examTargetRank: null,
      name: questTpl.name,
      reqTownLevel: questTpl.reqTownLevel,
      specialty: questTpl.specialty,
      needCombat: questTpl.needCombat,
      recCombat: questTpl.recCombat,
      totalReward,
      deposit,
      prosperityGain: questTpl.prosperityGain,
      fameGain: questTpl.fameGain,
      desc: questTpl.desc,
      dialogue: questTpl.dialogue,
      reqGuildLevel: questTpl.reqGuildLevel,
      reqAdvRank: questTpl.reqAdvRank,
      deadlineDays,
      durationDays,
      acceptedDay: day,
      dueDay: day + deadlineDays,
      dispatchDeadlineDay,
      status: "ACCEPTED", // ACCEPTED | ON_QUEST
      assignedAdvId: null,
      usedItemId: null,
      dispatchedDay: null,
      effectiveDurationDays: durationDays,
      remainingDays: 0,
      extraDelayDays: 0
    };
  }

  function createExamQuest(adv, day) {
    const rCfg = getRankCfg(adv.rank);
    const nextRank = getNextRankCfg(adv.rank);
    const durationDays = rCfg.examDurationDays || 1;
    const deadlineDays = durationDays + 1;
    const totalReward = 0;

    return {
      instanceId: "EXAM_" + Math.random().toString(36).slice(2, 9),
      templateId: `EXAM_${adv.rank}_TO_${nextRank ? nextRank.rank : "S"}`,
      isExam: true,
      examTargetRank: nextRank ? nextRank.rank : adv.rank,
      examAdvId: adv.id,
      name: `【升階考試】${adv.name} 晉升 ${nextRank ? nextRank.rank : "S"} 級測驗`,
      reqTownLevel: 6,
      specialty: adv.specialties[0] || "魔物討伐",
      needCombat: true,
      recCombat: rCfg.examRecCombat || 25,
      totalReward,
      deposit: 0,
      prosperityGain: 0,
      fameGain: 5,
      desc: `為聯絡簿成員 ${adv.name}（${adv.rank} 級）舉辦的正式升階考核。通過後晉升為 ${nextRank ? nextRank.rank : "S"} 級並保底提升能力值。`,
      dialogue: `會長！我已經準備好接受 ${nextRank ? nextRank.rank : "S"} 級升階考試了，請交給我考核任務！`,
      reqGuildLevel: 1,
      reqAdvRank: adv.rank,
      deadlineDays,
      durationDays,
      acceptedDay: day,
      dueDay: day + deadlineDays,
      dispatchDeadlineDay: day + Math.max(0, deadlineDays - durationDays),
      status: "ACCEPTED",
      assignedAdvId: null,
      usedItemId: null,
      dispatchedDay: null,
      effectiveDurationDays: durationDays,
      remainingDays: 0,
      extraDelayDays: 0
    };
  }

  function getAddressBookExpandCost(state) {
    const expansions = state.addressBookExpansions || 0;
    const raw = CFG.global.addressBookExpandBaseCost * Math.pow(CFG.global.addressBookExpandCostMult, expansions);
    return Math.round(raw / 10) * 10;
  }

  function getVisitorLimit(state) {
    const steps = Math.floor(state.fame / CFG.global.visitorFameStep);
    const rawMax = CFG.global.dailyVisitorMaxBase + steps * CFG.global.visitorFameBonusPerStep;
    return Math.max(CFG.global.dailyVisitorMinCap, rawMax);
  }

  function getDailyGuestTotalLimit(state) {
    const steps = Math.floor(state.fame / CFG.global.visitorFameStep);
    const bonus = Math.max(0, steps * CFG.global.visitorFameBonusPerStep);
    return Math.max(CFG.global.dailyGuestMin, CFG.global.dailyGuestMaxBase + bonus);
  }

  function pickWeightedRank(townLevel, guildLevel) {
    const eligible = CFG.adventurerRanks.filter(r => r.minTownLevel >= townLevel && r.numericLevel <= guildLevel + 1);
    const pool = eligible.length > 0 ? eligible : CFG.adventurerRanks.filter(r => r.minTownLevel >= townLevel);
    const candidates = pool.length > 0 ? pool : [CFG.adventurerRanks[0]];
    const totalWeight = candidates.reduce((s, r) => s + r.weight, 0);
    let roll = randInt(1, totalWeight);
    for (const c of candidates) {
      roll -= c.weight;
      if (roll <= 0) return c.rank;
    }
    return candidates[0].rank;
  }

  function pickAvailableQuestTemplate(state, usedTodayIds) {
    const town = getTownById(state.townId);
    const gCfg = getGuildLevelCfg(state.guildLevel);
    const candidates = CFG.quests.filter(q =>
      q.reqTownLevel >= town.level &&
      q.reqGuildLevel <= gCfg.maxQuestLevel &&
      !usedTodayIds.has(q.id)
    );
    if (candidates.length === 0) {
      const fallback = CFG.quests.filter(q => q.reqTownLevel >= town.level);
      return fallback.length > 0 ? pickRandom(fallback) : CFG.quests[0];
    }
    return pickRandom(candidates);
  }

  function buildDailyGuestQueue(state) {
    const town = getTownById(state.townId);
    const totalGuests = randInt(CFG.global.dailyGuestMin, getDailyGuestTotalLimit(state));
    const usedNames = new Set([
      ...state.availableAdventurers.map(a => a.name),
      ...state.addressBook.map(a => a.name)
    ]);
    const usedQuestIds = new Set();
    const queue = [];

    for (let i = 0; i < totalGuests; i++) {
      const roll = Math.random();
      if (roll < CFG.global.merchantChance && state.day >= 1) {
        const shopPool = [...CFG.items].sort(() => Math.random() - 0.5).slice(0, 3);
        queue.push({
          id: "GUEST_" + Math.random().toString(36).slice(2, 9),
          type: "MERCHANT",
          name: "流浪行商·莫里斯",
          greeting: "嘿，會長！跑商路上順便帶了幾樣實用玩意，要挑點路上應急用的補給品嗎？",
          items: shopPool,
          resolved: false
        });
      } else if (roll < CFG.global.merchantChance + 0.45) {
        const tpl = pickAvailableQuestTemplate(state, usedQuestIds);
        usedQuestIds.add(tpl.id);
        queue.push({
          id: "GUEST_" + Math.random().toString(36).slice(2, 9),
          type: "CLIENT_QUEST",
          name: `${tpl.specialty}委託人`,
          greeting: tpl.dialogue,
          questTemplate: tpl,
          resolved: false
        });
      } else {
        const rankStr = pickWeightedRank(town.level, state.guildLevel);
        const adv = createAdventurer(rankStr, town.level, usedNames);
        usedNames.add(adv.name);
        queue.push({
          id: "GUEST_" + Math.random().toString(36).slice(2, 9),
          type: "ADVENTURER",
          name: adv.name,
          greeting: `會長您好，我是 ${adv.rank} 級冒險者「${adv.name}」，請問今天有什麼合適的委託嗎？`,
          adventurer: adv,
          resolved: false
        });
      }
    }

    // Ensure at least 1 quest client and 1 adventurer per day so gameplay never stalls
    if (!queue.some(g => g.type === "CLIENT_QUEST")) {
      const tpl = pickAvailableQuestTemplate(state, usedQuestIds);
      queue[0] = {
        id: "GUEST_" + Math.random().toString(36).slice(2, 9),
        type: "CLIENT_QUEST",
        name: `${tpl.specialty}委託人`,
        greeting: tpl.dialogue,
        questTemplate: tpl,
        resolved: false
      };
    }
    if (!queue.some(g => g.type === "ADVENTURER") && queue.length > 1) {
      const rankStr = pickWeightedRank(town.level, state.guildLevel);
      const adv = createAdventurer(rankStr, town.level, usedNames);
      queue[1] = {
        id: "GUEST_" + Math.random().toString(36).slice(2, 9),
        type: "ADVENTURER",
        name: adv.name,
        greeting: `會長您好，我是 ${adv.rank} 級冒險者「${adv.name}」，想來看看工會今天的委託！`,
        adventurer: adv,
        resolved: false
      };
    }

    return queue;
  }

  function refreshBoardAdventurers(state) {
    const town = getTownById(state.townId);
    const limit = Math.min(CFG.global.boardDailyMaxBase + Math.floor(state.fame / 50), 5);
    const usedNames = new Set([
      ...state.availableAdventurers.map(a => a.name),
      ...state.boardAdventurers.map(a => a.name),
      ...state.addressBook.map(a => a.name)
    ]);
    const list = [];
    for (let i = 0; i < limit; i++) {
      const rankStr = pickWeightedRank(town.level, state.guildLevel);
      const adv = createAdventurer(rankStr, town.level, usedNames);
      usedNames.add(adv.name);
      const fee = CFG.global.boardBaseContactFee * Math.pow(CFG.global.boardFeeMultiplierPerRank, getRankCfg(rankStr).numericLevel - 1);
      list.push({ ...adv, contactFee: fee });
    }
    return list;
  }

  function createInitialState(guildName = CFG.global.defaultGuildName, showTutorialOnStart = true) {
    const startTown = getTownById("T1");
    const state = {
      guildName: (guildName || CFG.global.defaultGuildName).trim(),
      day: 1,
      gold: CFG.global.initialGold,
      debt: CFG.global.initialDebt,
      fame: 0,
      guildLevel: 1,
      townId: startTown.id,
      prosperity: startTown.initialProsperity,
      inventory: {}, // { itemId: count }
      examCards: {}, // { rankStr: count }
      addressBook: [],
      addressBookCap: CFG.global.addressBookInitialCap,
      addressBookExpansions: 0,
      pendingSummons: [], // { advId, arriveDay }
      availableAdventurers: [],
      boardAdventurers: [],
      activeQuests: [], // ACCEPTED | ON_QUEST
      guestQueue: [],
      currentGuestIndex: 0,
      lastDaySummary: null,
      tutorialDone: !showTutorialOnStart,
      tutorialStep: 0,
      gameOver: false,
      victory: false,
      logs: []
    };

    const initAdv = createAdventurer("F", startTown.level, new Set());
    initAdv.name = "林阿哲";
    initAdv.specialties = ["草藥採集", "市鎮雜務"];
    state.availableAdventurers.push(initAdv);
    state.boardAdventurers = refreshBoardAdventurers(state);
    state.guestQueue = buildDailyGuestQueue(state);
    addLog(state, `第 1 天開始！「${state.guildName}」於【${startTown.name}】正式開張，背負 ${state.debt.toLocaleString()} G 債務。`);
    return state;
  }

  function addLog(state, msg) {
    state.logs.unshift({ day: state.day, msg });
    if (state.logs.length > 120) state.logs.length = 120;
  }

  function calculateSuccessChance(adv, quest, itemId = null) {
    const advRank = getRankCfg(adv.rank);
    const reqRank = getRankCfg(quest.reqAdvRank);
    let chance = adv.completion / 100;

    const diff = advRank.numericLevel - reqRank.numericLevel;
    if (diff === 0) chance += CFG.global.sameRankSuccessBonus;
    else if (diff > 0) chance += CFG.global.sameRankSuccessBonus + diff * CFG.global.higherRankSuccessBonusPerLevel;
    else chance += diff * 0.15;

    if (!adv.specialties.includes(quest.specialty)) {
      chance -= 0.15;
    }

    let combatBonus = 0;
    let successBonus = 0;
    if (itemId) {
      const item = getItemCfg(itemId);
      if (item) {
        if (item.effectType === "SUCCESS_BONUS") successBonus += item.effectValue;
        if (item.effectType === "COMBAT_BONUS" && quest.needCombat) combatBonus += item.effectValue;
      }
    }

    if (quest.needCombat && quest.recCombat > 0) {
      const effCombat = adv.combat + combatBonus;
      const ratio = effCombat / quest.recCombat;
      if (ratio < 1) chance -= (1 - ratio) * 0.45;
      else chance += Math.min((ratio - 1) * 0.15, 0.15);
    }

    chance += successBonus;
    return Math.max(0.05, Math.min(0.99, chance));
  }

  function getCurrentGuest(state) {
    if (!state.guestQueue || state.currentGuestIndex >= state.guestQueue.length) return null;
    return state.guestQueue[state.currentGuestIndex];
  }

  function advanceGuestQueue(state) {
    state.currentGuestIndex += 1;
  }

  function acceptCurrentGuestQuest(state) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "CLIENT_QUEST" || guest.resolved) {
      return { ok: false, reason: "目前沒有可承接的委託客人" };
    }
    const gCfg = getGuildLevelCfg(state.guildLevel);
    if (guest.questTemplate.reqGuildLevel > gCfg.maxQuestLevel) {
      return { ok: false, reason: `工會等級不足（需 Lv.${guest.questTemplate.reqGuildLevel}）` };
    }
    const quest = createQuestInstance(guest.questTemplate, state.day);
    state.activeQuests.push(quest);
    state.gold += quest.deposit;
    guest.resolved = true;
    advanceGuestQueue(state);
    addLog(state, `接下委託【${quest.name}】（期限 ${quest.deadlineDays} 天／工期 ${quest.durationDays} 天，第 ${quest.dispatchDeadlineDay} 天前需派發），先收訂金 +${quest.deposit} G。`);
    return { ok: true, quest };
  }

  function recruitCurrentGuestAdventurer(state) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "ADVENTURER" || guest.resolved) {
      return { ok: false, reason: "目前沒有登門冒險者" };
    }
    const adv = { ...guest.adventurer, status: "AVAILABLE", assignedQuestId: null };
    state.availableAdventurers.push(adv);
    guest.resolved = true;
    advanceGuestQueue(state);
    addLog(state, `登門冒險者 ${adv.name}（${adv.rank} 級）加入今日待命名單。`);
    return { ok: true, adventurer: adv };
  }

  function buyMerchantItem(state, itemId) {
    const guest = getCurrentGuest(state);
    if (!guest || guest.type !== "MERCHANT") return { ok: false, reason: "目前沒有行商在場" };
    const item = getItemCfg(itemId);
    if (!item) return { ok: false, reason: "找不到道具" };
    if (state.gold < item.price) return { ok: false, reason: "金幣不足" };
    state.gold -= item.price;
    state.inventory[item.id] = (state.inventory[item.id] || 0) + 1;
    addLog(state, `向流浪行商購入【${item.name}】x1（-${item.price} G）。`);
    return { ok: true };
  }

  function dismissCurrentGuest(state) {
    const guest = getCurrentGuest(state);
    if (!guest) return;
    guest.resolved = true;
    advanceGuestQueue(state);
  }

  function hireBoardAdventurer(state, advId) {
    const idx = state.boardAdventurers.findIndex(a => a.id === advId);
    if (idx === -1) return { ok: false, reason: "布告欄中找不到該冒險者" };
    const cand = state.boardAdventurers[idx];
    if (state.gold < cand.contactFee) return { ok: false, reason: `聯絡費不足（需 ${cand.contactFee} G）` };
    state.gold -= cand.contactFee;
    state.boardAdventurers.splice(idx, 1);
    const adv = {
      id: cand.id,
      name: cand.name,
      rank: cand.rank,
      combat: cand.combat,
      reliability: cand.reliability,
      punctuality: cand.punctuality,
      completion: cand.completion,
      shareRate: cand.shareRate,
      specialties: cand.specialties,
      exp: 0,
      status: "AVAILABLE",
      assignedQuestId: null,
      inAddressBook: false
    };
    state.availableAdventurers.push(adv);
    addLog(state, `支付 ${cand.contactFee} G 聯絡費，請來 ${adv.name}（${adv.rank} 級）前來工會待命。`);
    return { ok: true, adventurer: adv };
  }

  function dispatchQuest(state, questInstanceId, advId, itemId = null) {
    const quest = state.activeQuests.find(q => q.instanceId === questInstanceId && q.status === "ACCEPTED");
    if (!quest) return { ok: false, reason: "找不到可派發的委託" };
    if (state.day > quest.dispatchDeadlineDay) {
      return { ok: false, reason: `已超過派發截止日（第 ${quest.dispatchDeadlineDay} 天）` };
    }
    const adv = state.availableAdventurers.find(a => a.id === advId && a.status === "AVAILABLE");
    if (!adv) return { ok: false, reason: "該冒險者目前無法出勤" };

    let duration = quest.durationDays;
    if (itemId) {
      if ((state.inventory[itemId] || 0) <= 0) return { ok: false, reason: "道具庫存不足" };
      const item = getItemCfg(itemId);
      if (item && item.effectType === "REDUCE_DURATION") {
        duration = Math.max(1, duration - Math.round(item.effectValue));
      }
      state.inventory[itemId] -= 1;
    }

    quest.status = "ON_QUEST";
    quest.assignedAdvId = adv.id;
    quest.usedItemId = itemId || null;
    quest.dispatchedDay = state.day;
    quest.effectiveDurationDays = duration;
    quest.remainingDays = duration;
    quest.extraDelayDays = 0;

    adv.status = quest.isExam ? "EXAM_QUEST" : "ON_QUEST";
    adv.assignedQuestId = quest.instanceId;

    const itemName = itemId ? `（使用【${getItemCfg(itemId)?.name}】）` : "";
    addLog(state, `指派 ${adv.name} 出發執行【${quest.name}】${itemName}，預計工期 ${duration} 天（原期限第 ${quest.dueDay} 天）。`);
    return { ok: true };
  }

  function addToAddressBook(state, advId) {
    const adv = state.availableAdventurers.find(a => a.id === advId) || state.addressBook.find(a => a.id === advId);
    if (!adv) return { ok: false, reason: "找不到該冒險者" };
    if (adv.inAddressBook || state.addressBook.some(a => a.id === adv.id)) {
      return { ok: false, reason: "已在聯絡簿中" };
    }
    if (state.addressBook.length >= state.addressBookCap) {
      return { ok: false, reason: `聯絡簿已滿（上限 ${state.addressBookCap} 人），請先擴充上限` };
    }
    adv.inAddressBook = true;
    state.addressBook.push(adv);
    addLog(state, `將 ${adv.name}（${adv.rank} 級）加入工會聯絡簿（${state.addressBook.length}/${state.addressBookCap}）。`);
    return { ok: true };
  }

  function expandAddressBook(state) {
    const cost = getAddressBookExpandCost(state);
    if (state.gold < cost) return { ok: false, reason: `金幣不足（擴充需 ${cost} G）` };
    state.gold -= cost;
    state.addressBookExpansions = (state.addressBookExpansions || 0) + 1;
    state.addressBookCap += CFG.global.addressBookExpandStep;
    addLog(state, `花費 ${cost} G 擴充聯絡簿上限 +${CFG.global.addressBookExpandStep}（現上限 ${state.addressBookCap} 人）。`);
    return { ok: true };
  }

  function summonFromAddressBook(state, advId) {
    const entry = state.addressBook.find(a => a.id === advId);
    if (!entry) return { ok: false, reason: "聯絡簿中無此人" };
    if (state.availableAdventurers.some(a => a.id === advId)) {
      return { ok: false, reason: `${entry.name} 目前已在待命名單中` };
    }
    if (state.pendingSummons.some(s => s.advId === advId)) {
      return { ok: false, reason: `${entry.name} 已在聯絡途中` };
    }
    const arriveDay = state.day + CFG.global.addressBookSummonWaitDays;
    state.pendingSummons.push({ advId, arriveDay });
    addLog(state, `免費聯絡熟客 ${entry.name}，預計第 ${arriveDay} 天前來工會報到。`);
    return { ok: true };
  }

  function buyExamCard(state, rankStr) {
    const rCfg = getRankCfg(rankStr);
    if (!rCfg.upgradeCardPrice || !getNextRankCfg(rankStr)) {
      return { ok: false, reason: "該等級無法購買升階任務卡" };
    }
    if (state.gold < rCfg.upgradeCardPrice) {
      return { ok: false, reason: `金幣不足（需 ${rCfg.upgradeCardPrice} G）` };
    }
    state.gold -= rCfg.upgradeCardPrice;
    state.examCards[rankStr] = (state.examCards[rankStr] || 0) + 1;
    addLog(state, `購買【${rankStr} 級升階任務卡】x1（-${rCfg.upgradeCardPrice} G），限用於 1 位 ${rankStr} 級冒險者。`);
    return { ok: true };
  }

  function startExamForAdventurer(state, advId) {
    const adv = state.addressBook.find(a => a.id === advId) || state.availableAdventurers.find(a => a.id === advId);
    if (!adv) return { ok: false, reason: "找不到冒險者" };
    if (adv.status !== "AVAILABLE") return { ok: false, reason: "冒險者目前無法參加考試" };
    const rCfg = getRankCfg(adv.rank);
    const nextRank = getNextRankCfg(adv.rank);
    if (!nextRank || !rCfg.upgradeReqExp) return { ok: false, reason: "已達最高階或無升階設定" };
    if ((adv.exp || 0) < rCfg.upgradeReqExp) {
      return { ok: false, reason: `經驗值不足（需 ${rCfg.upgradeReqExp} EXP，目前 ${adv.exp || 0}）` };
    }
    if ((state.examCards[adv.rank] || 0) <= 0) {
      return { ok: false, reason: `缺少【${adv.rank} 級升階任務卡】` };
    }
    if (!state.availableAdventurers.some(a => a.id === adv.id)) {
      state.availableAdventurers.push(adv);
    }

    state.examCards[adv.rank] -= 1;
    const examQuest = createExamQuest(adv, state.day);
    state.activeQuests.push(examQuest);
    addLog(state, `消耗 1 張【${adv.rank} 級升階任務卡】，為 ${adv.name} 建立升階考試委託【${examQuest.name}】（請前往派發）。`);
    return { ok: true, examQuest };
  }

  function investTown(state) {
    const town = getTownById(state.townId);
    if (state.gold < town.investCost) return { ok: false, reason: `金幣不足（需 ${town.investCost} G）` };
    state.gold -= town.investCost;
    state.prosperity += town.investGain;
    addLog(state, `向【${town.name}】投資 ${town.investCost} G，城鎮繁榮度 +${town.investGain}（現為 ${state.prosperity}）。`);
    return { ok: true };
  }

  function moveTown(state, targetTownId) {
    const target = getTownById(targetTownId);
    if (!target || target.id === state.townId) return { ok: false, reason: "已在該城鎮" };
    const cost = target.moveCost || 0;
    if (state.gold < cost) return { ok: false, reason: `搬遷費不足（需 ${cost} G）` };
    state.gold -= cost;
    state.townId = target.id;
    state.prosperity = target.initialProsperity;
    state.boardAdventurers = refreshBoardAdventurers(state);
    addLog(state, `花費 ${cost} G 搬遷至【${target.name}】（城鎮繁榮度重設為 ${target.initialProsperity}）。`);
    return { ok: true };
  }

  function upgradeGuildLevel(state) {
    const nextCfg = getGuildLevelCfg(state.guildLevel + 1);
    if (!nextCfg || nextCfg.level <= state.guildLevel) return { ok: false, reason: "已達最高工會等級" };
    if (state.fame < nextCfg.reqFame) return { ok: false, reason: `名聲不足（需 ${nextCfg.reqFame}）` };
    if (state.gold < nextCfg.reqGold) return { ok: false, reason: `金幣不足（需 ${nextCfg.reqGold} G）` };
    state.gold -= nextCfg.reqGold;
    state.guildLevel = nextCfg.level;
    addLog(state, `工會升級至 Lv.${nextCfg.level}【${nextCfg.title}】！`);
    return { ok: true };
  }

  function payDebt(state, amount) {
    const pay = Math.max(0, Math.min(Math.floor(amount), state.gold, state.debt));
    if (pay <= 0) return { ok: false, reason: "無法還款" };
    state.gold -= pay;
    state.debt -= pay;
    addLog(state, `償還債務 ${pay} G，剩餘債務 ${state.debt.toLocaleString()} G。`);
    if (state.debt <= 0) {
      state.debt = 0;
      addLog(state, `🎉 恭喜！工會已清償全部債務！`);
    }
    return { ok: true, paid: pay };
  }

  function endDay(state) {
    if (state.gameOver) return { ok: false, reason: "遊戲已結束" };

    const finishedDay = state.day;
    const report = {
      day: finishedDay,
      completedQuests: [],
      failedQuests: [],
      breachedQuests: [],
      eligibleForAddressBook: [],
      interestAdded: 0,
      netGoldChange: 0
    };
    const startGold = state.gold;

    // 1. Check undispatched quests past dispatchDeadlineDay -> breach of contract
    const remainingActive = [];
    for (const q of state.activeQuests) {
      if (q.status === "ACCEPTED" && finishedDay >= q.dispatchDeadlineDay) {
        const penalty = Math.round(q.totalReward * CFG.global.penaltyRate);
        const fameLoss = Math.max(2, Math.round(q.fameGain * 0.5));
        state.gold -= penalty;
        state.fame -= fameLoss;
        report.breachedQuests.push({
          name: q.name,
          penalty,
          fameLoss,
          reason: `第 ${q.dispatchDeadlineDay} 天結束前未派發，判定違約`
        });
        addLog(state, `【違約】委託【${q.name}】逾派發截止日未指派人手，賠償 ${penalty} G、名聲 -${fameLoss}。`);
      } else {
        remainingActive.push(q);
      }
    }

    // 2. Advance ON_QUEST tasks & check punctuality delay
    const nextActive = [];
    for (const q of remainingActive) {
      if (q.status !== "ON_QUEST") {
        nextActive.push(q);
        continue;
      }
      const adv = state.availableAdventurers.find(a => a.id === q.assignedAdvId) ||
                  state.addressBook.find(a => a.id === q.assignedAdvId);

      // Punctuality check when reaching final day of current schedule
      if (q.remainingDays <= 1) {
        let guaranteeOntime = false;
        if (q.usedItemId) {
          const usedItem = getItemCfg(q.usedItemId);
          if (usedItem && usedItem.effectType === "GUARANTEE_ONTIME") guaranteeOntime = true;
        }
        const pChance = guaranteeOntime ? 1 : ((adv ? adv.punctuality : 80) / 100);
        if (Math.random() > pChance && q.extraDelayDays < 3) {
          q.extraDelayDays += 1;
          q.remainingDays = 1;
          nextActive.push(q);
          addLog(state, `【拖延】${adv ? adv.name : "冒險者"} 執行【${q.name}】時延遲 1 天，預計明日完成。`);
          continue;
        }
      } else {
        q.remainingDays -= 1;
        nextActive.push(q);
        continue;
      }

      // Quest finishes today
      const finishDay = finishedDay;
      const lateDays = Math.max(0, finishDay - q.dueDay);
      const isLate = lateDays > 0;
      const chance = adv ? calculateSuccessChance(adv, q, q.usedItemId) : 0.7;
      const success = Math.random() <= chance;

      if (adv) {
        adv.status = "AVAILABLE";
        adv.assignedQuestId = null;
      }

      if (q.isExam) {
        if (success && adv) {
          const oldRank = adv.rank;
          const nextRankCfg = getNextRankCfg(oldRank);
          const floorStats = {
            combat: adv.combat,
            reliability: adv.reliability,
            punctuality: adv.punctuality,
            completion: adv.completion
          };
          if (nextRankCfg) {
            adv.rank = nextRankCfg.rank;
            adv.shareRate = nextRankCfg.shareRate;
            const upgraded = rollAdventurerStats(nextRankCfg.rank, floorStats);
            adv.combat = upgraded.combat;
            adv.reliability = upgraded.reliability;
            adv.punctuality = upgraded.punctuality;
            adv.completion = upgraded.completion;
            adv.exp = 0;
            addLog(state, `🎓【升階成功】${adv.name} 通過考試，由 ${oldRank} 級晉升為 ${nextRankCfg.rank} 級（戰力 ${adv.combat}／可靠 ${adv.reliability}%／準時 ${adv.punctuality}%／達成 ${adv.completion}%）！`);
          }
          report.completedQuests.push({
            name: q.name,
            isLate,
            lateDays,
            payout: 0,
            fameGain: q.fameGain,
            prosperityGain: 0,
            advName: adv.name
          });
        } else {
          const penalty = Math.round(CFG.global.initialGold * 0.1);
          state.gold = Math.max(0, state.gold - penalty);
          report.failedQuests.push({
            name: q.name,
            penalty,
            advName: adv ? adv.name : "冒險者"
          });
          addLog(state, `【考試未通過】${adv ? adv.name : "冒險者"} 升階測驗失利，任務卡已消耗，可重新購買任務卡再挑戰。`);
        }
        continue;
      }

      if (success) {
        const remainingPool = Math.max(0, q.totalReward - q.deposit);
        const lateDeductionRate = isLate ? Math.min(1, lateDays * CFG.global.latePenaltyRatePerDay) : 0;
        const afterLateReward = Math.max(0, Math.round(remainingPool * (1 - lateDeductionRate)));
        const advShare = adv ? Math.round(afterLateReward * adv.shareRate) : 0;
        const guildPayout = Math.max(0, afterLateReward - advShare);

        state.gold += guildPayout;

        let fameEarned = 0;
        if (!isLate) {
          let mult = 1;
          if (q.usedItemId) {
            const usedItem = getItemCfg(q.usedItemId);
            if (usedItem && usedItem.effectType === "FAME_MULTIPLIER") mult = usedItem.effectValue;
          }
          fameEarned = Math.round(q.fameGain * mult);
          state.fame += fameEarned;
        }

        const prosperityEarned = q.prosperityGain || 0;
        state.prosperity += prosperityEarned;

        if (adv && (adv.inAddressBook || state.addressBook.some(a => a.id === adv.id))) {
          const bookAdv = state.addressBook.find(a => a.id === adv.id) || adv;
          const levelMult = 1 + (q.reqGuildLevel - 1) * 0.35;
          const expGain = Math.round(CFG.global.baseQuestExp * levelMult * (isLate ? 0.5 : 1));
          bookAdv.exp = (bookAdv.exp || 0) + expGain;
          adv.exp = bookAdv.exp;
        }

        if (adv && !adv.inAddressBook && !state.addressBook.some(a => a.id === adv.id)) {
          report.eligibleForAddressBook.push(adv);
        }

        report.completedQuests.push({
          name: q.name,
          isLate,
          lateDays,
          payout: guildPayout,
          advShare,
          fameGain: fameEarned,
          prosperityGain: prosperityEarned,
          advName: adv ? adv.name : "冒險者"
        });

        addLog(
          state,
          `【${isLate ? "遲到完成" : "準時完成"}】${adv ? adv.name : "冒險者"} 完成【${q.name}】，工會實收 +${guildPayout} G（冒險者分潤 ${advShare} G），名聲 +${fameEarned}，繁榮 +${prosperityEarned}。`
        );
      } else {
        const penalty = Math.round(q.totalReward * CFG.global.penaltyRate);
        const fameLoss = Math.max(2, Math.round(q.fameGain * 0.5));
        state.gold -= penalty;
        state.fame -= fameLoss;
        report.failedQuests.push({
          name: q.name,
          penalty,
          fameLoss,
          advName: adv ? adv.name : "冒險者"
        });
        addLog(state, `【任務失敗】${adv ? adv.name : "冒險者"} 執行【${q.name}】失敗，賠償 ${penalty} G、名聲 -${fameLoss}。`);
      }
    }

    state.activeQuests = nextActive;

    // 3. Daily debt interest
    if (state.debt > 0) {
      const interest = Math.ceil(state.debt * CFG.global.dailyInterestRate);
      state.debt += interest;
      report.interestAdded = interest;
      addLog(state, `今日未還債務利息 +${interest} G（目前總債務 ${state.debt.toLocaleString()} G）。`);
    }

    // 4. Advance to next day & arrive pending summons
    state.day += 1;
    const stillWaiting = [];
    for (const s of state.pendingSummons) {
      if (s.arriveDay <= state.day) {
        const bookAdv = state.addressBook.find(a => a.id === s.advId);
        if (bookAdv && !state.availableAdventurers.some(a => a.id === bookAdv.id)) {
          bookAdv.status = "AVAILABLE";
          bookAdv.assignedQuestId = null;
          state.availableAdventurers.push(bookAdv);
          addLog(state, `聯絡簿熟客 ${bookAdv.name}（${bookAdv.rank} 級）已抵達工會待命！`);
        }
      } else {
        stillWaiting.push(s);
      }
    }
    state.pendingSummons = stillWaiting;

    // Clean non-book available adventurers from previous day's walk-ins so roster stays fresh
    state.availableAdventurers = state.availableAdventurers.filter(a => a.status !== "AVAILABLE" || a.inAddressBook);

    // Refresh board & guest queue for new day
    state.boardAdventurers = refreshBoardAdventurers(state);
    state.guestQueue = buildDailyGuestQueue(state);
    state.currentGuestIndex = 0;

    report.netGoldChange = state.gold - startGold;
    state.lastDaySummary = report;

    // 5. Check victory & bankruptcy
    const maxGuildLv = CFG.guildLevels[CFG.guildLevels.length - 1].level;
    if (state.debt <= 0 && state.guildLevel >= maxGuildLv && state.fame > CFG.global.rivalTargetFame) {
      state.victory = true;
      addLog(state, `🏆 傳說達成！${state.guildName} 還清債務、升至 Lv.${maxGuildLv} 且名聲超越 ${CFG.global.rivalGuildName}（${CFG.global.rivalTargetFame}）！`);
    } else if (state.gold < -1000) {
      state.gameOver = true;
      addLog(state, `💀 工會資金嚴重赤字（${state.gold} G），無法繼續營運。`);
    }

    saveGame(state);
    return { ok: true, report };
  }

  function saveGame(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // ignore storage quota errors
    }
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function clearSave() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      // ignore
    }
  }

  window.GameEngine = {
    CFG,
    getTownById,
    getGuildLevelCfg,
    getRankCfg,
    getNextRankCfg,
    getItemCfg,
    getAddressBookExpandCost,
    getVisitorLimit,
    createInitialState,
    calculateSuccessChance,
    getCurrentGuest,
    acceptCurrentGuestQuest,
    recruitCurrentGuestAdventurer,
    buyMerchantItem,
    dismissCurrentGuest,
    hireBoardAdventurer,
    dispatchQuest,
    addToAddressBook,
    expandAddressBook,
    summonFromAddressBook,
    buyExamCard,
    startExamForAdventurer,
    investTown,
    moveTown,
    upgradeGuildLevel,
    payDebt,
    endDay,
    saveGame,
    loadGame,
    clearSave
  };
})();
