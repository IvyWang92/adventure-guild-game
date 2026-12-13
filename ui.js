/**
 * 【介面橋接層】
 * 負責將 GuildEngine 的狀態渲染至 HTML 畫面（透過 data-bind 與 data-action 綁定）。
 * 未來若重新設計版面，只要保留對應的 data-bind / data-action 屬性即可無痛對接！
 */
(function () {
  const E = window.GuildEngine;
  let currentAssignQuestId = null;

  function setBind(key, val) {
    document.querySelectorAll(`[data-bind="${key}"]`).forEach(el => {
      el.textContent = val;
    });
  }

  function populateSpecialtyFilter() {
    const select = document.getElementById("board-prof-filter");
    if (!select) return;
    const set = new Set();
    E.getConfig().adventurerRanks.forEach(r => r.specialties.forEach(s => set.add(s)));
    select.innerHTML = `<option value="ALL">全部專業</option>` +
      Array.from(set).map(s => `<option value="${s}">${s}</option>`).join("");
  }

  function renderHeader() {
    const st = E.getState();
    const cfg = E.getConfig();
    const gMeta = E.getGuildLevelMeta(st.guildLevel);
    const town = st.towns[st.currentTownId];

    setBind("guildName", st.guildName);
    setBind("guildLevel", st.guildLevel);
    setBind("guildTitle", gMeta.title);
    setBind("townName", town.name);
    setBind("townLevel", town.level);
    setBind("townProsperity", town.prosperity);
    setBind("day", st.day);
    setBind("gold", st.gold.toLocaleString());
    setBind("debt", st.debt.toLocaleString());
    setBind("fame", st.fame.toLocaleString());
    setBind("nextInterest", Math.ceil(st.debt * cfg.global.dailyInterestRate).toLocaleString());

    setBind("rivalName", cfg.global.rivalGuildName);
    setBind("rivalFame", cfg.global.rivalTargetFame.toLocaleString());

    const pct = Math.min(100, Math.max(0, Math.round((st.fame / cfg.global.rivalTargetFame) * 100)));
    setBind("rivalProgressText", `${st.fame.toLocaleString()} / ${cfg.global.rivalTargetFame.toLocaleString()} (${pct}%)`);
    const fill = document.getElementById("rival-progress-fill");
    if (fill) fill.style.width = `${pct}%`;

    const openQuests = st.dailyQuests.filter(q => q.status === "OPEN");
    const activeQuests = st.dailyQuests.filter(q => q.status === "ASSIGNED");
    const availAdvs = E.getAvailableAdventurers();

    setBind("questCount", openQuests.length);
    setBind("activeMissionCount", activeQuests.length);
    setBind("rosterCount", availAdvs.length);
    setBind("visitorCap", E.getVisitorCap(st.fame));
  }

  function renderQuestBoard() {
    const st = E.getState();
    const g = E.getConfig().global;
    const allAdvs = [...st.visitors, ...st.recruitedToday];

    // 1. 執行中委託區
    const activeArea = document.getElementById("active-missions-area");
    const assigned = st.dailyQuests.filter(q => q.status === "ASSIGNED");
    if (assigned.length > 0) {
      activeArea.classList.remove("hidden");
      activeArea.innerHTML = `<h3>⚔️ 今日已派出執行中的委託（點擊「結束今日並結算」查看結果）</h3>` +
        assigned.map(q => {
          const adv = allAdvs.find(a => a.uid === q.assignedAdvUid);
          const calc = adv ? E.calculateSuccessRate(q, adv) : { finalRate: 0 };
          return `
            <div class="active-mission-item">
              <div>
                <strong>[${q.id}] ${q.name}</strong>（${q.specialty}）
                → 指派：<strong>${adv ? `${adv.rank}級 ${adv.name}` : "未知"}</strong>
              </div>
              <div>預估成功率：<strong class="text-gold">${calc.finalRate}%</strong></div>
            </div>
          `;
        }).join("");
    } else {
      activeArea.classList.add("hidden");
      activeArea.innerHTML = "";
    }

    // 2. 可承接委託卡片
    const grid = document.getElementById("quest-board-grid");
    const openQuests = st.dailyQuests.filter(q => q.status === "OPEN");

    if (openQuests.length === 0) {
      grid.innerHTML = `<div class="info-card">今日櫃檯的委託已全數承接完畢！請點擊右上角「🌙 結束今日並結算」。</div>`;
      return;
    }

    grid.innerHTML = openQuests.map(q => {
      const deposit = Math.round(q.reward * g.depositRate);
      const penalty = Math.round(q.reward * g.penaltyRate);
      return `
        <article class="quest-card">
          <div>
            <div class="quest-card-top">
              <span class="quest-id">${q.id}・需工會 Lv.${q.reqGuildLevel}</span>
              <span class="tag tag-rank">建議 ${q.reqAdvRank} 級</span>
            </div>
            <div class="quest-title">${q.name}</div>
            <div class="tag-row">
              <span class="tag tag-prof">專業：${q.specialty}</span>
              ${q.needCombat
                ? `<span class="tag tag-combat">⚔️ 需戰鬥（建議戰力 ${q.recCombat}）</span>`
                : `<span class="tag tag-peace">🌿 非戰鬥委託</span>`}
            </div>
            <p class="panel-hint" style="margin-top:8px;">${q.desc}</p>
            <div class="dialogue-box" style="margin-top:8px;">「${q.dialogue}」</div>
          </div>

          <div>
            <div class="quest-metrics">
              <div><span>總報酬 / 30%訂金</span><strong class="text-gold">${q.reward.toLocaleString()} / +${deposit} G</strong></div>
              <div><span>失敗賠償 (50%)</span><strong class="text-danger">-${penalty} G</strong></div>
              <div><span>繁榮 / 名聲</span><strong class="text-success">+${q.prosperityGain} / +${q.fameGain}</strong></div>
            </div>
            <button class="btn btn-primary" style="width:100%; margin-top:10px;" data-action="open-assign" data-quest-id="${q.id}">
              接取委託並指派冒險者（先領 ${deposit} G）
            </button>
          </div>
        </article>
      `;
    }).join("");
  }

  function renderAdventurerCard(adv, mode) {
    const busyBadge = adv.busyQuestId
      ? `<span class="tag tag-combat">出勤中</span>`
      : `<span class="tag tag-peace">待機可派單</span>`;

    let actionHtml = "";
    if (mode === "BOARD") {
      const fee = E.getContactFee(adv.rank);
      actionHtml = `
        <button class="btn btn-sm btn-primary" data-action="contact-board" data-adv-uid="${adv.uid}">
          傳喚前來（聯絡費 ${fee} G）
        </button>
      `;
    }

    return `
      <div class="adv-card">
        <div class="adv-header">
          <div>
            <span class="tag tag-rank">${adv.rank} 級</span>
            <span class="adv-name">${adv.name}</span>
            <span class="tag tag-prof">${adv.specialty}</span>
          </div>
          ${mode === "BOARD" ? actionHtml : busyBadge}
        </div>
        <div class="adv-stats-row">
          <span>⚔️ 戰鬥力：<strong>${adv.combat}</strong></span>
          <span>🤝 可靠度：<strong>${adv.reliability}%</strong></span>
          <span>⏱️ 準時率：<strong>${adv.punctuality}%</strong></span>
          <span>🎯 達成率：<strong>${adv.completion}%</strong></span>
          <span>💰 抽成：<strong>${Math.round(adv.shareRate * 100)}%</strong></span>
        </div>
      </div>
    `;
  }

  function renderRecruitTab() {
    const st = E.getState();

    // 左欄：今日登門 + 今日已傳喚
    const visitorsEl = document.getElementById("visitors-list");
    const roster = [
      ...st.visitors.map(a => ({ ...a, source: "登門散客" })),
      ...st.recruitedToday.map(a => ({ ...a, source: "布告欄傳喚" }))
    ];

    if (roster.length === 0) {
      visitorsEl.innerHTML = `<div class="info-card">今日暫無可用冒險者，可從右側布告欄傳喚！</div>`;
    } else {
      visitorsEl.innerHTML = roster.map(a => renderAdventurerCard(a, "ROSTER")).join("");
    }

    // 右欄：布告欄名片
    const rankFilter = document.getElementById("board-rank-filter")?.value || "ALL";
    const profFilter = document.getElementById("board-prof-filter")?.value || "ALL";

    let filtered = st.boardPool;
    if (rankFilter !== "ALL") filtered = filtered.filter(a => a.rank === rankFilter);
    if (profFilter !== "ALL") filtered = filtered.filter(a => a.specialty === profFilter);

    const boardEl = document.getElementById("board-list");
    if (filtered.length === 0) {
      boardEl.innerHTML = `<div class="info-card">沒有符合篩選條件的名片，請調整篩選或點擊「刷新名片」。</div>`;
    } else {
      boardEl.innerHTML = filtered.map(a => renderAdventurerCard(a, "BOARD")).join("");
    }
  }

  function renderManageTab() {
    const st = E.getState();
    const cfg = E.getConfig();
    const curMeta = E.getGuildLevelMeta(st.guildLevel);
    const nextMeta = cfg.guildLevels.find(g => g.level === st.guildLevel + 1);

    // 工會晉升區塊
    const upgradeBox = document.getElementById("guild-upgrade-box");
    if (nextMeta) {
      const canUpgrade = st.fame >= nextMeta.reqFame && st.gold >= nextMeta.reqGold;
      upgradeBox.innerHTML = `
        <div class="kv-row"><span>目前等級</span><strong>Lv.${st.guildLevel} ${curMeta.title}</strong></div>
        <div class="kv-row"><span>下一等級</span><strong>Lv.${nextMeta.level} ${nextMeta.title}</strong></div>
        <div class="kv-row"><span>晉升名聲需求</span><strong class="${st.fame >= nextMeta.reqFame ? "text-success" : "text-danger"}">${st.fame} / ${nextMeta.reqFame}</strong></div>
        <div class="kv-row"><span>晉升資金需求</span><strong class="${st.gold >= nextMeta.reqGold ? "text-success" : "text-danger"}">${st.gold.toLocaleString()} / ${nextMeta.reqGold.toLocaleString()} G</strong></div>
        <button class="btn btn-primary" style="width:100%; margin-top:10px;" ${canUpgrade ? "" : "disabled"} data-action="upgrade-guild">
          申請晉升至 Lv.${nextMeta.level}
        </button>
      `;
    } else {
      upgradeBox.innerHTML = `<div class="text-gold"><strong>🎉 已達最高工會等級 Lv.${st.guildLevel}【${curMeta.title}】！</strong></div>`;
    }

    // 工會等級一覽表
    const tableWrap = document.getElementById("guild-levels-table");
    tableWrap.innerHTML = `
      <table class="mini-table">
        <thead>
          <tr><th>等級</th><th>稱號</th><th>名聲</th><th>費用</th></tr>
        </thead>
        <tbody>
          ${cfg.guildLevels.map(g => `
            <tr class="${g.level === st.guildLevel ? "current-row" : ""}">
              <td>Lv.${g.level}</td>
              <td>${g.title}</td>
              <td>${g.reqFame}</td>
              <td>${g.reqGold.toLocaleString()}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    // 城鎮投資與搬遷
    const townBox = document.getElementById("town-manage-box");
    townBox.innerHTML = cfg.towns.map(tCfg => {
      const t = st.towns[tCfg.id];
      const isCurrent = t.id === st.currentTownId;
      return `
        <div class="town-item ${isCurrent ? "active-town" : ""}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${t.name}（城鎮 Lv.${t.level}）</strong>
            ${isCurrent ? `<span class="tag tag-rank">目前駐地</span>` : ""}
          </div>
          <div class="panel-hint">${t.desc}｜繁榮度：<strong>${t.prosperity}</strong>${t.upgradeProsperity ? ` / 升級需 ${t.upgradeProsperity}` : "（最高繁榮）"}</div>
          <div style="margin-top:8px; display:flex; gap:8px;">
            ${isCurrent
              ? `<button class="btn btn-sm btn-accent" data-action="invest-town">投資城鎮（${t.investCost.toLocaleString()} G → 繁榮 +${t.investGain}）</button>`
              : `<button class="btn btn-sm btn-outline" data-action="move-town" data-town-id="${t.id}">搬遷至此（${t.moveCost.toLocaleString()} G）</button>`
            }
          </div>
        </div>
      `;
    }).join("");
  }

  function renderLogs() {
    const st = E.getState();
    const list = document.getElementById("log-list");
    if (!st.logs.length) {
      list.innerHTML = `<div class="info-card">尚無經營紀錄。</div>`;
      return;
    }
    list.innerHTML = st.logs.map(l => `
      <div class="log-item ${l.type}">
        <strong>[第 ${l.day} 天]</strong> ${l.text}
      </div>
    `).join("");
  }

  function renderAll() {
    renderHeader();
    renderQuestBoard();
    renderRecruitTab();
    renderManageTab();
    renderLogs();
  }

  // 開啟指派冒險者彈窗
  function openAssignModal(questId) {
    const st = E.getState();
    const quest = st.dailyQuests.find(q => q.id === questId);
    if (!quest) return;
    currentAssignQuestId = questId;

    document.getElementById("assign-quest-title").textContent = `[${quest.id}] ${quest.name}`;
    document.getElementById("assign-quest-summary").innerHTML = `
      所需專業：<strong>${quest.specialty}</strong> ｜
      建議冒險者等級：<strong>${quest.reqAdvRank} 級</strong> ｜
      ${quest.needCombat ? `⚔️ 建議戰鬥力：<strong>${quest.recCombat}</strong>` : "🌿 無戰鬥需求"} ｜
      報酬：<strong>${quest.reward} G</strong>（接單先領 30% = ${Math.round(quest.reward * E.getConfig().global.depositRate)} G）
    `;

    const avail = E.getAvailableAdventurers();
    const listEl = document.getElementById("assign-adventurer-list");
    if (avail.length === 0) {
      listEl.innerHTML = `
        <div class="info-card">
          目前沒有閒置的冒險者！請先前往「🧭 冒險者招募」分頁從布告欄傳喚好手。
        </div>
      `;
    } else {
      listEl.innerHTML = avail.map(adv => {
        const calc = E.calculateSuccessRate(quest, adv);
        return `
          <div class="assign-option">
            <div>
              <div>
                <span class="tag tag-rank">${adv.rank} 級</span>
                <strong>${adv.name}</strong>
                <span class="tag tag-prof">${adv.specialty}</span>
                （戰力 ${adv.combat}・抽成 ${Math.round(adv.shareRate * 100)}%）
              </div>
              <div class="rate-breakdown">
                算式：基礎達成 ${calc.base}% ｜ ${calc.rankNote} ｜
                專業${calc.profMatch ? "吻合 +15%" : "不符 -20%"} ｜
                戰力 ${calc.combatBonus >= 0 ? "+" : ""}${calc.combatBonus}% ｜
                可靠度 ${calc.relBonus >= 0 ? "+" : ""}${calc.relBonus}%
              </div>
            </div>
            <div style="text-align:right; min-width:120px;">
              <div class="rate-highlight">成功率 ${calc.finalRate}%</div>
              <button class="btn btn-sm btn-primary" style="margin-top:4px;" data-action="confirm-assign" data-adv-uid="${adv.uid}">
                派他出任務
              </button>
            </div>
          </div>
        `;
      }).join("");
    }

    document.getElementById("assign-modal").classList.remove("hidden");
  }

  // 全域事件委派
  document.addEventListener("click", (e) => {
    // 分頁切換
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) {
      const targetTab = tabBtn.getAttribute("data-tab");
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      tabBtn.classList.add("active");
      document.getElementById(`tab-${targetTab}`)?.classList.add("active");
      return;
    }

    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;
    const action = actionEl.getAttribute("data-action");

    if (action === "start-new-game") {
      const input = document.getElementById("guild-name-input");
      E.initNewGame(input ? input.value : "");
      document.getElementById("start-modal").classList.add("hidden");
      renderAll();
    } else if (action === "open-new-game") {
      document.getElementById("victory-modal").classList.add("hidden");
      document.getElementById("guild-name-input").value = "";
      document.getElementById("start-modal").classList.remove("hidden");
    } else if (action === "rename-guild") {
      const cur = E.getState().guildName;
      const next = prompt("請輸入新的工會名稱：", cur);
      if (next && E.renameGuild(next)) renderAll();
    } else if (action === "open-assign") {
      openAssignModal(actionEl.getAttribute("data-quest-id"));
    } else if (action === "close-assign") {
      document.getElementById("assign-modal").classList.add("hidden");
      currentAssignQuestId = null;
    } else if (action === "confirm-assign") {
      const advUid = actionEl.getAttribute("data-adv-uid");
      const res = E.assignQuest(currentAssignQuestId, advUid);
      if (!res.ok) alert(res.msg);
      document.getElementById("assign-modal").classList.add("hidden");
      currentAssignQuestId = null;
      renderAll();
    } else if (action === "contact-board") {
      const res = E.contactBoardAdventurer(actionEl.getAttribute("data-adv-uid"));
      if (!res.ok) alert(res.msg);
      renderAll();
    } else if (action === "refresh-board") {
      const res = E.refreshBoardPool();
      if (!res.ok) alert(res.msg);
      renderAll();
    } else if (action === "repay-debt") {
      const res = E.repayDebt(actionEl.getAttribute("data-amount"));
      if (!res.ok) alert(res.msg);
      renderAll();
      if (E.getState().victoryAchieved) showVictoryModal();
    } else if (action === "upgrade-guild") {
      const res = E.upgradeGuildLevel();
      if (!res.ok) alert(res.msg);
      renderAll();
      if (E.getState().victoryAchieved) showVictoryModal();
    } else if (action === "invest-town") {
      const res = E.investCurrentTown();
      if (!res.ok) alert(res.msg);
      renderAll();
    } else if (action === "move-town") {
      const res = E.moveTown(actionEl.getAttribute("data-town-id"));
      if (!res.ok) alert(res.msg);
      renderAll();
    } else if (action === "next-day") {
      const summary = E.endDayAndSettle();
      renderAll();
      showReportModal(summary);
    } else if (action === "close-report") {
      document.getElementById("report-modal").classList.add("hidden");
      if (E.getState().victoryAchieved) showVictoryModal();
    } else if (action === "close-victory") {
      document.getElementById("victory-modal").classList.add("hidden");
    } else if (action === "clear-log") {
      E.clearLogs();
      renderLogs();
    } else if (action === "sync-sheet-prompt") {
      alert("提示：要直接修改數值，只要打開專案中的 js/config.js 即可對照你的 Google 試算表修改！若未來將試算表發佈為 CSV，也可透過 GuildEngine.syncFromCsvUrls() 載入。");
    }
  });

  document.getElementById("board-rank-filter")?.addEventListener("change", renderRecruitTab);
  document.getElementById("board-prof-filter")?.addEventListener("change", renderRecruitTab);

  function showReportModal(summary) {
    document.getElementById("report-title").textContent = `第 ${summary.settledDay} 日 結算報告`;
    const body = document.getElementById("report-body");
    body.innerHTML = summary.reportLines.map(line => `
      <div class="log-item ${line.type}" style="margin-bottom:8px;">${line.text}</div>
    `).join("");
    document.getElementById("report-modal").classList.remove("hidden");
  }

  function showVictoryModal() {
    const st = E.getState();
    const g = E.getConfig().global;
    document.getElementById("victory-desc").textContent =
      `「${st.guildName}」在第 ${st.day} 天清償了所有債務、晉升至最高 Lv.6 傳說殿堂工會，並以 ${st.fame.toLocaleString()} 點知名度正式超越「${g.rivalGuildName}」，成為名副其實的世界第一冒險工會！`;
    document.getElementById("victory-modal").classList.remove("hidden");
  }

  // 初始化入口
  populateSpecialtyFilter();
  const hasSave = E.load();
  if (hasSave && E.getState()) {
    renderAll();
  } else {
    E.initNewGame("");
    renderAll();
    document.getElementById("start-modal").classList.remove("hidden");
  }
})();
