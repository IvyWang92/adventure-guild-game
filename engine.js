/**
 * 【純遊戲邏輯引擎】
 * 負責所有數值計算、任務去重抽樣、30%訂金/50%賠償金流、成功率算式、跨日結算與存讀檔。
 * 完全不依賴 DOM，方便未來任意替換介面！
 */
window.GuildEngine = (function () {
  const STORAGE_KEY = "adventure_guild_save_v1";

  const FIRST_NAMES = ["雷恩", "艾莉絲", "巴爾克", "莉娜", "凱爾", "菲歐娜", "加雷斯", "賽琳娜", "羅蘭", "米婭", "布萊恩", "索菲亞", "奧斯卡", "伊芙", "哈克", "梅琳", "亞瑟", "諾亞", "溫蒂", "里昂"];
  const EPITHETS = ["疾風", "鐵壁", "銀翼", "赤焰", "暗影", "晨星", "橡木", "蒼藍", "霜刃", "烈陽", "夜梟", "岩心", "翠葉", "金瞳"];

  let state = null;
  let uidCounter = 1;

  function nextUid(prefix) {
    uidCounter += 1;
    return `${prefix}_${Date.now()}_${uidCounter}`;
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function getConfig() {
    return window.GAME_CONFIG;
  }

  function getRankMeta(rankLetter) {
    return getConfig().adventurerRanks.find(r => r.rank === rankLetter) || getConfig().adventurerRanks[0];
  }

  function getGuildLevelMeta(lv) {
    const levels = getConfig().guildLevels;
    return levels.find(g => g.level === lv) || levels[levels.length - 1];
  }

  function getTownMeta(townId) {
    return getConfig().towns.find(t => t.id === townId) || getConfig().towns[0];
  }

  // 計算當日登門冒險者人數上限（受名聲增減）
  function getVisitorCap(fame) {
    const g = getConfig().global;
    const steps = Math.floor(fame / g.visitorFameStep);
    const cap = g.dailyVisitorMaxBase + steps * g.visitorFameBonusPerStep;
    return Math.max(g.dailyVisitorMinCap, cap);
  }

  // 計算當日布告欄名片出現上限（與主動登門上限一致，依名聲步長增減）
  function getBoardCap(fame) {
    const g = getConfig().global;
    const base = g.boardDailyMaxBase ?? g.dailyVisitorMaxBase;
    const steps = Math.floor(fame / g.visitorFameStep);
    const cap = base + steps * g.visitorFameBonusPerStep;
    return Math.max(g.dailyVisitorMinCap, cap);
  }

  // 計算布告欄聯絡費（基礎10G，每高一級 *2）
  function getContactFee(rankLetter) {
    const g = getConfig().global;
    const meta = getRankMeta(rankLetter);
    return Math.round(g.boardBaseContactFee * Math.pow(g.boardFeeMultiplierPerRank, meta.numericLevel - 1));
  }

  // 取得當前城鎮等級允許出現的冒險者等級池（minTownLevel >= 當前城鎮等級）
  function getEligibleRanksForCurrentTown() {
    const currentTown = state ? state.towns[state.currentTownId] : getConfig().towns[0];
    const townLevel = currentTown ? currentTown.level : 6;
    const ranks = getConfig().adventurerRanks.filter(r => r.combatMin !== null && r.combatMin !== "");
    const eligible = ranks.filter(r => (r.minTownLevel ?? 6) >= townLevel);
    return eligible.length > 0 ? eligible : [ranks[0]];
  }

  // 依權重與當前城鎮等級隨機生成一位冒險者
  function generateAdventurer(forcedRank = null, forcedSpecialty = null) {
    let chosenRank = forcedRank ? getRankMeta(forcedRank) : null;

    if (!chosenRank) {
      const pool = getEligibleRanksForCurrentTown();
      const totalWeight = pool.reduce((sum, r) => sum + r.weight, 0);
      let roll = Math.random() * totalWeight;
      for (const r of pool) {
        roll -= r.weight;
        if (roll <= 0) {
          chosenRank = r;
          break;
        }
      }
      if (!chosenRank) chosenRank = pool[0];
    }

    const specs = chosenRank.specialties;
    const specialty = (forcedSpecialty && specs.includes(forcedSpecialty))
      ? forcedSpecialty
      : specs[randInt(0, specs.length - 1)];

    const name = `${EPITHETS[randInt(0, EPITHETS.length - 1)]}・${FIRST_NAMES[randInt(0, FIRST_NAMES.length - 1)]}`;

    return {
      uid: nextUid("adv"),
      name,
      rank: chosenRank.rank,
      numericLevel: chosenRank.numericLevel,
      specialty,
      combat: randInt(chosenRank.combatMin, chosenRank.combatMax),
      reliability: randInt(chosenRank.reliabilityMin, chosenRank.reliabilityMax),
      punctuality: randInt(chosenRank.punctualityMin, chosenRank.punctualityMax),
      completion: randInt(chosenRank.completionMin, chosenRank.completionMax),
      shareRate: chosenRank.shareRate,
      busyQuestId: null
    };
  }

  // 生成每日登門冒險者（等級依城鎮等級限制）
  function generateDailyVisitors() {
    const g = getConfig().global;
    const cap = getVisitorCap(state.fame);
    const min = Math.min(g.dailyVisitorMin, cap);
    const count = randInt(min, cap);
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push(generateAdventurer());
    }
    return list;
  }

  // 生成布告欄名片清單（出現上限與主動登門上限一致，且等級依城鎮等級限制）
  function generateBoardPool() {
    const count = getBoardCap(state.fame);
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push(generateAdventurer());
    }
    return list;
  }

  // 刷新今日委託板（同任務 ID 當天最多出現 1 次！）
  function generateDailyQuests() {
    const cfg = getConfig();
    const currentTown = state.towns[state.currentTownId];
    const maxGuildLv = getGuildLevelMeta(state.guildLevel).maxQuestLevel;

    // 篩選符合「工會等級」與「城鎮等級（數字越小城鎮越繁華）」的任務
    let eligible = cfg.quests.filter(q =>
      q.reqGuildLevel <= maxGuildLv &&
      q.reqTownLevel >= currentTown.level
    );

    if (eligible.length === 0) {
      eligible = cfg.quests.filter(q => q.reqGuildLevel <= maxGuildLv);
    }

    // 依任務 ID 去重，確保同一天內同任務 ID 最多只出現 1 次
    const uniqueMap = new Map();
    shuffle(eligible).forEach(q => {
      if (!uniqueMap.has(q.id)) {
        uniqueMap.set(q.id, q);
      }
    });

    const uniqueQuests = Array.from(uniqueMap.values());
    const dailyCount = Math.min(uniqueQuests.length, 6);
    return uniqueQuests.slice(0, dailyCount).map(q => ({
      ...q,
      status: "OPEN", // OPEN | ASSIGNED
      assignedAdvUid: null
    }));
  }

  // 計算任務成功率與詳細拆解
  function calculateSuccessRate(quest, adv) {
    const g = getConfig().global;
    const reqRankMeta = getRankMeta(quest.reqAdvRank || "F");
    const reqLevel = reqRankMeta.numericLevel;

    // 1. 基礎達成率
    const base = adv.completion;

    // 2. 等級加成（相同 +20%，高於任務等級每高 1 級多加 +10%）
    let rankBonus = 0;
    let rankNote = "越級挑戰無加成";
    const diff = adv.numericLevel - reqLevel;
    if (diff === 0) {
      rankBonus = Math.round(g.sameRankSuccessBonus * 100);
      rankNote = `同級相符 +${rankBonus}%`;
    } else if (diff > 0) {
      rankBonus = Math.round((g.sameRankSuccessBonus + diff * g.higherRankSuccessBonusPerLevel) * 100);
      rankNote = `高出 ${diff} 級 +${rankBonus}%`;
    }

    // 3. 專業吻合度
    const profMatch = adv.specialty === quest.specialty;
    const profBonus = profMatch ? 15 : -20;

    // 4. 戰鬥力檢定（僅限需戰鬥任務）
    let combatBonus = 0;
    if (quest.needCombat) {
      const cDiff = adv.combat - quest.recCombat;
      if (cDiff >= 0) {
        combatBonus = Math.min(15, Math.floor(cDiff * 0.5));
      } else {
        combatBonus = Math.round(cDiff * 1.2);
      }
    }

    // 5. 可靠度微調（以 70 為基準）
    const relBonus = Math.floor((adv.reliability - 70) * 0.25);

    const rawTotal = base + rankBonus + profBonus + combatBonus + relBonus;
    const finalRate = Math.max(5, Math.min(99, rawTotal));

    return {
      finalRate,
      base,
      rankBonus,
      rankNote,
      profMatch,
      profBonus,
      combatBonus,
      relBonus
    };
  }

  function addLog(text, type = "info") {
    state.logs.unshift({
      day: state.day,
      text,
      type
    });
    if (state.logs.length > 80) state.logs.pop();
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("無法寫入 localStorage", e);
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      state = JSON.parse(raw);
      return true;
    } catch (e) {
      return false;
    }
  }

  function initNewGame(customGuildName) {
    const cfg = getConfig();
    const g = cfg.global;
    const name = (customGuildName && customGuildName.trim()) ? customGuildName.trim() : g.defaultGuildName;

    const townsMap = {};
    cfg.towns.forEach(t => {
      townsMap[t.id] = {
        ...t,
        prosperity: t.initialProsperity
      };
    });

    state = {
      guildName: name,
      day: 1,
      gold: g.initialGold,
      debt: g.initialDebt,
      fame: 0,
      guildLevel: 1,
      currentTownId: cfg.towns[0].id,
      towns: townsMap,
      dailyQuests: [],
      visitors: [],
      recruitedToday: [],
      boardPool: [],
      logs: [],
      victoryAchieved: false
    };

    state.dailyQuests = generateDailyQuests();
    state.visitors = generateDailyVisitors();
    state.boardPool = generateBoardPool();
    addLog(`「${state.guildName}」在${townsMap[state.currentTownId].name}正式掛牌開業！背負債務 ${g.initialDebt.toLocaleString()} G。`, "info");
    save();
    return state;
  }

  function renameGuild(newName) {
    if (!newName || !newName.trim()) return false;
    state.guildName = newName.trim();
    addLog(`工會正式更名為「${state.guildName}」。`, "info");
    save();
    return true;
  }

  // 透過布告欄聯絡冒險者
  function contactBoardAdventurer(advUid) {
    const idx = state.boardPool.findIndex(a => a.uid === advUid);
    if (idx === -1) return { ok: false, msg: "找不到該冒險者名片。" };
    const adv = state.boardPool[idx];
    const fee = getContactFee(adv.rank);
    if (state.gold < fee) {
      return { ok: false, msg: `資金不足！聯絡 ${adv.rank} 級冒險者需要 ${fee} G。` };
    }
    state.gold -= fee;
    state.boardPool.splice(idx, 1);
    state.recruitedToday.push(adv);
    addLog(`花費 ${fee} G 透過布告欄傳喚了 ${adv.rank} 級冒險者「${adv.name}」（${adv.specialty}）。`, "info");
    save();
    return { ok: true, adv };
  }

  // 手動刷新布告欄
  function refreshBoardPool() {
    const cost = 20;
    if (state.gold < cost) return { ok: false, msg: "資金不足（需要 20 G）。" };
    state.gold -= cost;
    state.boardPool = generateBoardPool();
    addLog(`花費 ${cost} G 更新了工會布告欄的名片清單。`, "info");
    save();
    return { ok: true };
  }

  // 取得今日所有可派單的閒置冒險者
  function getAvailableAdventurers() {
    return [...state.visitors, ...state.recruitedToday].filter(a => !a.busyQuestId);
  }

  // 接取委託並指派冒險者（立刻入帳 30% 訂金）
  function assignQuest(questId, advUid) {
    const quest = state.dailyQuests.find(q => q.id === questId);
    if (!quest || quest.status !== "OPEN") {
      return { ok: false, msg: "該委託無法承接。" };
    }
    const adv = [...state.visitors, ...state.recruitedToday].find(a => a.uid === advUid);
    if (!adv || adv.busyQuestId) {
      return { ok: false, msg: "該冒險者目前無法出勤。" };
    }

    const g = getConfig().global;
    const deposit = Math.round(quest.reward * g.depositRate);
    state.gold += deposit;
    quest.status = "ASSIGNED";
    quest.assignedAdvUid = adv.uid;
    adv.busyQuestId = quest.id;

    addLog(`承接委託【${quest.name}】，預收 30% 訂金 +${deposit} G，指派「${adv.name}」出發執行！`, "info");
    save();
    return { ok: true, deposit };
  }

  // 償還債務
  function repayDebt(amount) {
    if (state.debt <= 0) return { ok: false, msg: "目前已經沒有債務了！" };
    const pay = amount === "ALL" ? Math.min(state.gold, state.debt) : Math.min(Number(amount), state.gold, state.debt);
    if (pay <= 0) return { ok: false, msg: "可用資金不足以還款。" };

    state.gold -= pay;
    state.debt -= pay;
    addLog(`向債權商會償還了 ${pay.toLocaleString()} G 債務，剩餘債務 ${state.debt.toLocaleString()} G。`, "success");
    checkVictory();
    save();
    return { ok: true, pay };
  }

  // 升級工會等級
  function upgradeGuildLevel() {
    const nextLv = state.guildLevel + 1;
    const meta = getConfig().guildLevels.find(g => g.level === nextLv);
    if (!meta) return { ok: false, msg: "工會已達最高等級！" };
    if (state.fame < meta.reqFame) return { ok: false, msg: `名聲不足（需要 ${meta.reqFame}）。` };
    if (state.gold < meta.reqGold) return { ok: false, msg: `資金不足（需要 ${meta.reqGold.toLocaleString()} G）。` };

    state.gold -= meta.reqGold;
    state.guildLevel = nextLv;
    addLog(`🎉 工會正式晉升為 Lv.${nextLv}【${meta.title}】！解鎖更高階委託！`, "success");
    checkVictory();
    save();
    return { ok: true, meta };
  }

  // 投資目前城鎮
  function investCurrentTown() {
    const town = state.towns[state.currentTownId];
    if (state.gold < town.investCost) {
      return { ok: false, msg: `資金不足（需要 ${town.investCost.toLocaleString()} G）。` };
    }
    state.gold -= town.investCost;
    town.prosperity += town.investGain;
    let levelUpMsg = "";
    if (town.upgradeProsperity && town.prosperity >= town.upgradeProsperity && town.level > 1) {
      town.level -= 1;
      levelUpMsg = `！${town.name}繁榮度達標，城鎮等級提升至 Lv.${town.level}！`;
    }
    addLog(`投資「${town.name}」花費 ${town.investCost.toLocaleString()} G，繁榮度 +${town.investGain}${levelUpMsg}`, "success");
    save();
    return { ok: true };
  }

  // 搬遷至其他城鎮
  function moveTown(targetTownId) {
    if (targetTownId === state.currentTownId) return { ok: false, msg: "目前已在此城鎮。" };
    const target = state.towns[targetTownId];
    if (!target) return { ok: false, msg: "無效的城鎮。" };
    if (state.gold < target.moveCost) {
      return { ok: false, msg: `搬遷資金不足（需要 ${target.moveCost.toLocaleString()} G）。` };
    }
    state.gold -= target.moveCost;
    state.currentTownId = targetTownId;
    addLog(`🚚 工會正式搬遷至「${target.name}」（城鎮 Lv.${target.level}），花費 ${target.moveCost.toLocaleString()} G！`, "info");
    save();
    return { ok: true };
  }

  // 檢查是否達成世界第一目標
  function checkVictory() {
    if (state.victoryAchieved) return true;
    const g = getConfig().global;
    const maxGuildLv = getConfig().guildLevels[getConfig().guildLevels.length - 1].level;
    if (state.debt <= 0 && state.guildLevel >= maxGuildLv && state.fame > g.rivalTargetFame) {
      state.victoryAchieved = true;
      addLog(`👑 歷史性的一刻！「${state.guildName}」還清所有債務、晉升傳說殿堂工會，並以 ${state.fame} 名聲正式超越「${g.rivalGuildName}」，成為世界第一冒險工會！`, "success");
      return true;
    }
    return false;
  }

  // 結束今日並結算所有任務與利息
  function endDayAndSettle() {
    const g = getConfig().global;
    const town = state.towns[state.currentTownId];
    const allAdvs = [...state.visitors, ...state.recruitedToday];
    const assignedQuests = state.dailyQuests.filter(q => q.status === "ASSIGNED");

    const reportLines = [];
    let netGoldChange = 0;
    let netFameChange = 0;

    // 1. 結算已指派的委託
    assignedQuests.forEach(q => {
      const adv = allAdvs.find(a => a.uid === q.assignedAdvUid);
      if (!adv) return;

      const calc = calculateSuccessRate(q, adv);
      const roll = Math.random() * 100;
      const isSuccess = roll < calc.finalRate;

      if (isSuccess) {
        // 準時率檢定
        const onTime = (Math.random() * 100) < adv.punctuality;
        const deposit = Math.round(q.reward * g.depositRate);
        const balance = q.reward - deposit; // 剩餘 70% 尾款
        const advCut = Math.round(q.reward * adv.shareRate); // 冒險者抽成
        const guildNetTail = balance - advCut;

        const fameGain = onTime ? q.fameGain : Math.max(1, Math.floor(q.fameGain * 0.5));
        const prospGain = onTime ? q.prosperityGain : Math.max(1, Math.floor(q.prosperityGain * 0.5));

        state.gold += guildNetTail;
        state.fame += fameGain;
        town.prosperity += prospGain;
        netGoldChange += guildNetTail;
        netFameChange += fameGain;

        const timeNote = onTime ? "準時完成" : "略微超時（名聲與繁榮減半）";
        const msg = `✅【${q.name}】成功（${timeNote}）｜尾款 +${balance} G，扣除 ${adv.name} 抽成 -${advCut} G，淨入帳 ${guildNetTail >= 0 ? "+" : ""}${guildNetTail} G，名聲 +${fameGain}，繁榮 +${prospGain}`;
        reportLines.push({ type: "success", text: msg });
        addLog(msg, "success");
      } else {
        // 任務失敗：賠償總報酬 50%（因已預收 30% 訂金，結算時直接扣除 50% 報酬，合計淨虧 20%）
        const penalty = Math.round(q.reward * g.penaltyRate);
        const fameLoss = Math.max(2, Math.round(q.fameGain * 0.8));
        state.gold -= penalty;
        state.fame = Math.max(0, state.fame - fameLoss);
        netGoldChange -= penalty;
        netFameChange -= fameLoss;

        const msg = `❌【${q.name}】失敗（${adv.name} 失手）｜依約賠償 50% 違約金 -${penalty} G（含訂金淨虧 ${Math.round(q.reward * (g.penaltyRate - g.depositRate))} G），名聲 -${fameLoss}`;
        reportLines.push({ type: "fail", text: msg });
        addLog(msg, "fail");
      }
    });

    if (assignedQuests.length === 0) {
      reportLines.push({ type: "info", text: "今日沒有承接任何委託，工會平靜地度過了一天。" });
    }

    // 2. 檢查城鎮是否因委託繁榮度達標而升級
    if (town.upgradeProsperity && town.prosperity >= town.upgradeProsperity && town.level > 1) {
      town.level -= 1;
      const upMsg = `🏙️「${town.name}」繁榮度達到 ${town.prosperity}，城鎮等級提升至 Lv.${town.level}！`;
      reportLines.push({ type: "success", text: upMsg });
      addLog(upMsg, "success");
    }

    // 3. 債務每日利息結算
    let interest = 0;
    if (state.debt > 0) {
      interest = Math.ceil(state.debt * g.dailyInterestRate);
      state.debt += interest;
      const debtMsg = `📉 債務每日利息（${(g.dailyInterestRate * 100).toFixed(1)}%）：+${interest.toLocaleString()} G，目前總債務 ${state.debt.toLocaleString()} G。`;
      reportLines.push({ type: "fail", text: debtMsg });
      addLog(debtMsg, "info");
    }

    // 4. 推進至隔日並刷新每日委託、登門客與布告欄
    const settledDay = state.day;
    state.day += 1;
    state.recruitedToday = [];
    state.visitors = generateDailyVisitors();
    state.boardPool = generateBoardPool();
    state.dailyQuests = generateDailyQuests();

    const justWon = checkVictory();
    save();

    return {
      settledDay,
      newDay: state.day,
      reportLines,
      netGoldChange,
      netFameChange,
      interest,
      justWon
    };
  }

  function clearLogs() {
    state.logs = [];
    save();
  }

  // 支援從發佈成 CSV 的 Google 試算表動態覆蓋數值
  async function syncFromCsvUrls(urls) {
    // 預留擴充接口：可傳入全域設定 / 任務庫 CSV 網址進行解析
    console.info("CSV 同步接口就緒", urls);
  }

  return {
    getState: () => state,
    getConfig,
    getRankMeta,
    getGuildLevelMeta,
    getTownMeta,
    getVisitorCap,
    getBoardCap,
    getContactFee,
    getAvailableAdventurers,
    calculateSuccessRate,
    load,
    save,
    initNewGame,
    renameGuild,
    contactBoardAdventurer,
    refreshBoardPool,
    assignQuest,
    repayDebt,
    upgradeGuildLevel,
    investCurrentTown,
    moveTown,
    endDayAndSettle,
    clearLogs,
    syncFromCsvUrls
  };
})();
