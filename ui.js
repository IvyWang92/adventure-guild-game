/**
 * 【介面橋接層】
 * 負責將 GameEngine 狀態渲染至 HTML 畫面，處理開局命名、新手導覽、櫃檯迎客、委託派發與聯絡簿升階。
 */
(function () {
  const E = window.GameEngine;
  const CFG = E.CFG;

  const TUTORIAL_STEPS = [
    {
      title: "歡迎來到冒險工會經營模擬！",
      body: "需要為你介紹操作方式嗎？點選「開始教學」可逐步了解四大核心玩法，也可以隨時按「跳過教學」直接開始經營。"
    },
    {
      title: "1. 櫃檯逐位迎客",
      body: "每天會有隨機數量的客人依序上門：可能是「委託客戶」、想找活幹的「登門冒險者」，或是偶爾現身的「流浪行商」。處理完一位，再迎下一位。"
    },
    {
      title: "2. 接單訂金與雙時間軸",
      body: "接下委託先拿 30% 訂金。每筆委託都有「總期限」與「需要工期」：最晚必須在「派發截止日（接單日＋期限−工期）」結束前派人出發，否則算違約；出勤中拖延則算遲到，依延遲天數扣剩餘報酬（最低 0 G）、不加名聲，但繁榮度照加。"
    },
    {
      title: "3. 指派冒險者與補給道具",
      body: "在已承接委託卡片上點擊「指派冒險者出發」，可搭配補給道具（如縮短工期、必準時、加成功率等），確認成功率後派出執行。"
    },
    {
      title: "4. 聯絡簿、升階考試與日終結算",
      body: "成功完賽的冒險者可在結算時加入「聯絡簿」（免費傳喚、隔日到場）；累積滿經驗值後購買「升階任務卡」參加考試，就能晉升階級並保底提升能力值。準備好就按右上角「結束今日並結算」吧！"
    }
  ];

  let state = null;
  let currentAssignQuestId = null;

  function setBind(key, val) {
    document.querySelectorAll(`[data-bind="${key}"]`).forEach(el => {
      el.textContent = val;
    });
  }

  function toast(msg, type = "info") {
    const el = document.getElementById("toast-box");
    if (!el) return;
    el.textContent = msg;
    el.className = `toast-banner show ${type}`;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      el.className = "toast-banner";
    }, 2800);
  }

  function populateSpecialtyFilter() {
    const select = document.getElementById("board-prof-filter");
    if (!select) return;
    const set = new Set();
    (CFG.adventurerRanks || []).forEach(r => (r.specialties || []).forEach(s => set.add(s)));
    select.innerHTML = `<option value="ALL">全部專業</option>` +
      Array.from(set).map(s => `<option value="${s}">${s}</option>`).join("");
  }

  function renderHeader() {
    const town = E.getTownById(state.townId);
    const gMeta = E.getGuildLevelCfg(state.guildLevel);

    setBind("guildName", state.guildName);
    setBind("guildLevel", state.guildLevel);
    setBind("guildTitle", gMeta.title);
    setBind("townName", town.name);
    setBind("townLevel", town.level);
    setBind("townProsperity", state.prosperity);
    setBind("day", state.day);
    setBind("gold", state.gold.toLocaleString());
    setBind("debt", state.debt.toLocaleString());
    setBind("fame", state.fame.toLocaleString());
    setBind("nextInterest", Math.ceil(state.debt * CFG.global.dailyInterestRate).toLocaleString());

    setBind("rivalName", CFG.global.rivalGuildName);
    setBind("rivalFame", CFG.global.rivalTargetFame.toLocaleString());

    const pct = Math.min(100, Math.max(0, Math.round((state.fame / CFG.global.rivalTargetFame) * 100)));
    setBind("rivalProgressText", `${state.fame.toLocaleString()} / ${CFG.global.rivalTargetFame.toLocaleString()} (${pct}%)`);
    const fill = document.getElementById("rival-progress-fill");
    if (fill) fill.style.width = `${pct}%`;

    const acceptedQuests = state.activeQuests.filter(q => q.status === "ACCEPTED");
    const onQuests = state.activeQuests.filter(q => q.status === "ON_QUEST");
    const availAdvs = state.availableAdventurers.filter(a => a.status === "AVAILABLE");

    setBind("questCount", acceptedQuests.length);
    setBind("activeMissionCount", onQuests.length);
    setBind("rosterCount", availAdvs.length);
  }

  function renderTutorialModal() {
    const modal = document.getElementById("tutorial-modal");
    const startModal = document.getElementById("start-modal");
    if (!modal) return;
    if (!state.hasStarted || state.tutorialDone || (startModal && !startModal.classList.contains("hidden"))) {
      modal.classList.add("hidden");
      return;
    }
    modal.classList.remove("hidden");
    const stepIdx = Math.max(0, Math.min(state.tutorialStep || 0, TUTORIAL_STEPS.length - 1));
    const step = TUTORIAL_STEPS[stepIdx];
    document.getElementById("tut-step-badge").textContent = stepIdx === 0
      ? "新手導覽確認"
      : `操作導覽 ${stepIdx} / ${TUTORIAL_STEPS.length - 1}`;
    document.getElementById("tut-title").textContent = step.title;
    document.getElementById("tut-body").textContent = step.body;

    const prevBtn = document.getElementById("tut-prev-btn");
    const nextBtn = document.getElementById("tut-next-btn");
    prevBtn.disabled = stepIdx === 0;
    if (stepIdx === 0) {
      nextBtn.textContent = "開始教學 →";
    } else if (stepIdx === TUTORIAL_STEPS.length - 1) {
      nextBtn.textContent = "完成導覽";
    } else {
      nextBtn.textContent = "下一步 →";
    }
  }

  function renderCounterAndQuests() {
    const stage = document.getElementById("guest-stage");
    const progressEl = document.getElementById("guest-progress");
    const total = state.guestQueue.length;
    const idx = Math.min(state.currentGuestIndex, total);
    progressEl.textContent = `🚪 今日櫃檯客人進度：第 ${Math.min(idx + 1, total)} / ${total} 位`;

    const guest = E.getCurrentGuest(state);
    if (!guest) {
      stage.innerHTML = `<div class="info-card">今天的櫃檯客人已全數接待完畢！請安排下方已承接委託出發，或點擊右上角「🌙 結束今日並結算」。</div>`;
    } else if (guest.type === "CLIENT_QUEST") {
      const q = guest.questTemplate;
      const gCfg = E.getGuildLevelCfg(state.guildLevel);
      const canTake = q.reqGuildLevel <= gCfg.maxQuestLevel;
      const deposit = Math.round(q.reward * CFG.global.depositRate);
      const penalty = Math.round(q.reward * CFG.global.penaltyRate);
      const dispatchDay = state.day + Math.max(0, q.deadlineDays - q.durationDays);

      stage.innerHTML = `
        <article class="quest-card">
          <div>
            <div class="quest-card-top">
              <span class="quest-id">【委託客戶】${guest.name}・${q.id}（需工會 Lv.${q.reqGuildLevel}）</span>
              <span class="tag tag-rank">建議 ${q.reqAdvRank} 級</span>
            </div>
            <div class="quest-title">${q.name}</div>
            <div class="tag-row">
              <span class="tag tag-prof">專業：${q.specialty}</span>
              ${q.needCombat
                ? `<span class="tag tag-combat">⚔️ 需戰鬥（建議戰力 ${q.recCombat}）</span>`
                : `<span class="tag tag-peace">🌿 非戰鬥委託</span>`}
              <span class="tag tag-rank">期限 ${q.deadlineDays} 天 / 工期 ${q.durationDays} 天（最晚第 ${dispatchDay} 天派發）</span>
            </div>
            <p class="panel-hint" style="margin-top:8px;">${q.desc}</p>
            <div class="dialogue-box" style="margin-top:8px;">「${guest.greeting}」</div>
          </div>

          <div>
            <div class="quest-metrics">
              <div><span>總報酬 / 30%訂金</span><strong class="text-gold">${q.reward.toLocaleString()} / +${deposit} G</strong></div>
              <div><span>違約 / 失敗賠償</span><strong class="text-danger">-${penalty} G</strong></div>
              <div><span>繁榮 / 名聲</span><strong class="text-success">+${q.prosperityGain} / +${q.fameGain}</strong></div>
            </div>
            <div style="display:flex; gap:8px; margin-top:10px;">
              <button type="button" class="btn btn-primary" style="flex:1;" data-action="accept-guest-quest" ${canTake ? "" : "disabled"}>
                ${canTake ? `接下委託（先領訂金 +${deposit} G）` : `需工會 Lv.${q.reqGuildLevel} 才可承接`}
              </button>
              <button type="button" class="btn btn-outline" data-action="dismiss-guest">婉拒並迎下一位</button>
            </div>
          </div>
        </article>
      `;
    } else if (guest.type === "ADVENTURER") {
      const a = guest.adventurer;
      stage.innerHTML = `
        <div class="adv-card">
          <div class="adv-header">
            <div>
              <span class="tag tag-rank">${a.rank} 級登門冒險者</span>
              <span class="adv-name">${a.name}</span>
              ${a.specialties.map(s => `<span class="tag tag-prof">${s}</span>`).join(" ")}
            </div>
            <span class="tag tag-peace">抽成 ${Math.round(a.shareRate * 100)}%</span>
          </div>
          <div class="dialogue-box" style="margin:8px 0;">「${guest.greeting}」</div>
          <div class="adv-stats-row">
            <span>⚔️ 戰鬥力：<strong>${a.combat}</strong></span>
            <span>🤝 可靠度：<strong>${a.reliability}%</strong></span>
            <span>⏱️ 準時率：<strong>${a.punctuality}%</strong></span>
            <span>🎯 達成率：<strong>${a.completion}%</strong></span>
          </div>
          <div style="display:flex; gap:8px; margin-top:10px;">
            <button type="button" class="btn btn-primary" data-action="recruit-guest-adv">請入今日待命名單</button>
            <button type="button" class="btn btn-outline" data-action="dismiss-guest">目送離開並迎下一位</button>
          </div>
        </div>
      `;
    } else if (guest.type === "MERCHANT") {
      stage.innerHTML = `
        <div class="info-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h3>🎒 流浪行商：${guest.name}</h3>
            <span class="tag tag-rank">限時補給販售</span>
          </div>
          <div class="dialogue-box" style="margin:8px 0;">「${guest.greeting}」</div>
          <div class="quest-grid">
            ${guest.items.map(it => {
              const owned = state.inventory[it.id] || 0;
              return `
                <div class="quest-card">
                  <div>
                    <div class="quest-card-top">
                      <span class="quest-title">${it.name}</span>
                      <span class="tag tag-prof">持有 ${owned}</span>
                    </div>
                    <p class="panel-hint">${it.desc}</p>
                  </div>
                  <button type="button" class="btn btn-sm btn-primary" style="width:100%; margin-top:8px;"
                    data-action="buy-item" data-item-id="${it.id}" ${state.gold < it.price ? "disabled" : ""}>
                    購買補給（${it.price} G）
                  </button>
                </div>
              `;
            }).join("")}
          </div>
          <div style="margin-top:10px; text-align:right;">
            <button type="button" class="btn btn-outline" data-action="dismiss-guest">道別並迎下一位</button>
          </div>
        </div>
      `;
    }

    const activeArea = document.getElementById("active-missions-area");
    const onQuests = state.activeQuests.filter(q => q.status === "ON_QUEST");
    if (onQuests.length > 0) {
      activeArea.classList.remove("hidden");
      activeArea.innerHTML = `<h3>⚔️ 出勤執行中的委託</h3>` +
        onQuests.map(q => {
          const adv = state.availableAdventurers.find(a => a.id === q.assignedAdvId) ||
                      state.addressBook.find(a => a.id === q.assignedAdvId);
          const isOverdue = state.day > q.dueDay;
          return `
            <div class="active-mission-item">
              <div>
                <strong>[${q.id}] ${q.name}</strong>（${q.specialty}）
                → 執行者：<strong>${adv ? `${adv.rank}級 ${adv.name}` : "冒險者"}</strong>
                ${isOverdue ? `<span class="tag tag-combat">已逾原期限 ${state.day - q.dueDay} 天（遲到結算）</span>` : ""}
              </div>
              <div>剩餘工期：<strong class="text-gold">${q.remainingDays} 天</strong>（原期限第 ${q.dueDay} 天）</div>
            </div>
          `;
        }).join("");
    } else {
      activeArea.classList.add("hidden");
      activeArea.innerHTML = "";
    }

    const grid = document.getElementById("quest-board-grid");
    const acceptedQuests = state.activeQuests.filter(q => q.status === "ACCEPTED");
    if (acceptedQuests.length === 0) {
      grid.innerHTML = `<div class="info-card">目前沒有待派發的委託，先在上方櫃檯接待客人接單吧！</div>`;
    } else {
      grid.innerHTML = acceptedQuests.map(q => {
        const urgent = state.day >= q.dispatchDeadlineDay;
        return `
          <article class="quest-card">
            <div>
              <div class="quest-card-top">
                <span class="quest-id">${q.id}・期限 ${q.deadlineDays} 天 / 工期 ${q.durationDays} 天</span>
                <span class="tag ${urgent ? "tag-combat" : "tag-rank"}">最晚第 ${q.dispatchDeadlineDay} 天派發</span>
              </div>
              <div class="quest-title">${q.name}</div>
              <div class="tag-row">
                <span class="tag tag-prof">專業：${q.specialty}</span>
                ${q.needCombat
                  ? `<span class="tag tag-combat">⚔️ 建議戰力 ${q.recCombat}</span>`
                  : `<span class="tag tag-peace">🌿 非戰鬥委託</span>`}
              </div>
              <p class="panel-hint" style="margin-top:8px;">${q.desc}</p>
            </div>
            <div>
              <div class="quest-metrics">
                <div><span>總報酬（已領訂金 ${q.deposit} G）</span><strong class="text-gold">${q.totalReward.toLocaleString()} G</strong></div>
                <div><span>繁榮 / 名聲</span><strong class="text-success">+${q.prosperityGain} / +${q.fameGain}</strong></div>
              </div>
              <button type="button" class="btn btn-primary" style="width:100%; margin-top:10px;" data-action="open-assign" data-quest-id="${q.instanceId}">
                指派冒險者出發
              </button>
            </div>
          </article>
        `;
      }).join("");
    }
  }

  function renderAdventurerCard(adv, mode) {
    const busyBadge = adv.status !== "AVAILABLE"
      ? `<span class="tag tag-combat">出勤中</span>`
      : `<span class="tag tag-peace">待機可派單</span>`;

    let actionHtml = "";
    if (mode === "BOARD") {
      actionHtml = `
        <button type="button" class="btn btn-sm btn-primary" data-action="contact-board" data-adv-id="${adv.id}" ${state.gold < adv.contactFee ? "disabled" : ""}>
          傳喚前來（聯絡費 ${adv.contactFee} G）
        </button>
      `;
    }

    return `
      <div class="adv-card">
        <div class="adv-header">
          <div>
            <span class="tag tag-rank">${adv.rank} 級</span>
            <span class="adv-name">${adv.name}</span>
            ${adv.specialties.map(s => `<span class="tag tag-prof">${s}</span>`).join(" ")}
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
    const visitorsEl = document.getElementById("visitors-list");
    if (state.availableAdventurers.length === 0) {
      visitorsEl.innerHTML = `<div class="info-card">今日暫無在場冒險者，可在櫃檯接待登門冒險者或從右側布告欄傳喚！</div>`;
    } else {
      visitorsEl.innerHTML = state.availableAdventurers.map(a => renderAdventurerCard(a, "ROSTER")).join("");
    }

    const invEl = document.getElementById("inventory-list");
    const invEntries = Object.entries(state.inventory).filter(([, cnt]) => cnt > 0);
    if (invEntries.length === 0) {
      invEl.innerHTML = `<div class="info-card">目前沒有補給道具，可留意櫃檯上門的流浪行商。</div>`;
    } else {
      invEl.innerHTML = invEntries.map(([id, cnt]) => {
        const it = E.getItemCfg(id);
        return `<div class="info-card" style="margin-bottom:8px;">
          <strong>${it ? it.name : id}</strong> × <strong class="text-gold">${cnt}</strong>
          <div class="panel-hint">${it ? it.desc : ""}</div>
        </div>`;
      }).join("");
    }

    const rankFilter = document.getElementById("board-rank-filter")?.value || "ALL";
    const profFilter = document.getElementById("board-prof-filter")?.value || "ALL";
    let filtered = state.boardAdventurers;
    if (rankFilter !== "ALL") filtered = filtered.filter(a => a.rank === rankFilter);
    if (profFilter !== "ALL") filtered = filtered.filter(a => a.specialties.includes(profFilter));

    const boardEl = document.getElementById("board-list");
    if (filtered.length === 0) {
      boardEl.innerHTML = `<div class="info-card">沒有符合篩選條件的名片，請調整篩選條件。</div>`;
    } else {
      boardEl.innerHTML = filtered.map(a => renderAdventurerCard(a, "BOARD")).join("");
    }
  }

  function renderBookTab() {
    const el = document.getElementById("address-book-panel");
    const expandCost = E.getAddressBookExpandCost(state);

    const cardShopHtml = CFG.adventurerRanks
      .filter(r => r.upgradeCardPrice && E.getNextRankCfg(r.rank))
      .map(r => {
        const nextR = E.getNextRankCfg(r.rank);
        const owned = state.examCards[r.rank] || 0;
        return `
          <div class="adv-card">
            <div class="adv-header">
              <div>
                <span class="tag tag-rank">${r.rank} → ${nextR.rank}</span>
                <span class="adv-name">升階考試任務卡</span>
                <span class="tag tag-prof">持有 ${owned} 張</span>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-action="buy-exam-card" data-rank="${r.rank}" ${state.gold < r.upgradeCardPrice ? "disabled" : ""}>
                購買（${r.upgradeCardPrice.toLocaleString()} G）
              </button>
            </div>
            <div class="panel-hint">需達 ${r.upgradeReqExp} EXP｜考試工期 ${r.examDurationDays} 天｜建議戰力 ${r.examRecCombat}（1 卡限 1 人）</div>
          </div>
        `;
      }).join("");

    const bookListHtml = state.addressBook.length === 0
      ? `<div class="info-card">聯絡簿目前空蕩蕩的。讓冒險者成功完成委託後，可在日終結算報告中邀請加入聯絡簿！</div>`
      : state.addressBook.map(adv => {
          const rCfg = E.getRankCfg(adv.rank);
          const nextR = E.getNextRankCfg(adv.rank);
          const reqExp = rCfg.upgradeReqExp || 0;
          const canExam = nextR && reqExp > 0 && (adv.exp || 0) >= reqExp && (state.examCards[adv.rank] || 0) > 0 && adv.status === "AVAILABLE";
          const isSummoned = state.availableAdventurers.some(a => a.id === adv.id);
          const isPending = state.pendingSummons.some(s => s.advId === adv.id);

          return `
            <div class="adv-card">
              <div class="adv-header">
                <div>
                  <span class="tag tag-rank">${adv.rank} 級</span>
                  <span class="adv-name">${adv.name}</span>
                  ${adv.specialties.map(s => `<span class="tag tag-prof">${s}</span>`).join(" ")}
                </div>
                <span class="tag tag-peace">經驗值 ${adv.exp || 0}${nextR ? ` / ${reqExp}` : "（MAX）"}</span>
              </div>
              <div class="adv-stats-row">
                <span>⚔️ 戰鬥力：<strong>${adv.combat}</strong></span>
                <span>🤝 可靠度：<strong>${adv.reliability}%</strong></span>
                <span>⏱️ 準時率：<strong>${adv.punctuality}%</strong></span>
                <span>🎯 達成率：<strong>${adv.completion}%</strong></span>
                <span>💰 抽成：<strong>${Math.round(adv.shareRate * 100)}%</strong></span>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
                <button type="button" class="btn btn-sm btn-outline" data-action="summon-book-adv" data-adv-id="${adv.id}"
                  ${adv.status !== "AVAILABLE" || isSummoned || isPending ? "disabled" : ""}>
                  ${isSummoned ? "已在今日待命名單" : (isPending ? "已預約（明天報到）" : "免費聯絡前來（隔日到）")}
                </button>
                ${nextR
                  ? `<button type="button" class="btn btn-sm btn-primary" data-action="start-exam" data-adv-id="${adv.id}" ${canExam ? "" : "disabled"}>
                      ${(adv.exp || 0) < reqExp ? `需 ${reqExp} EXP 才可考 ${nextR.rank} 級` : ((state.examCards[adv.rank] || 0) <= 0 ? `需購買 ${adv.rank} 級任務卡` : `舉辦 ${nextR.rank} 級升階考試`)}
                    </button>`
                  : `<span class="tag tag-rank">已達最高 S 級</span>`}
              </div>
            </div>
          `;
        }).join("");

    el.innerHTML = `
      <div class="grid-2-col">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3>📒 冒險者聯絡簿（${state.addressBook.length} / ${state.addressBookCap}）</h3>
            <button type="button" class="btn btn-sm btn-primary" data-action="expand-book" ${state.gold < expandCost ? "disabled" : ""}>
              擴充 +${CFG.global.addressBookExpandStep} 格（${expandCost.toLocaleString()} G）
            </button>
          </div>
          ${bookListHtml}
        </div>
        <div>
          <h3>🎓 升階考試任務卡商店</h3>
          <p class="panel-hint" style="margin-bottom:10px;">每張任務卡僅供 1 位同階熟客使用，通過考試後晉升階級並保證能力值不低於升階前。</p>
          ${cardShopHtml}
        </div>
      </div>
    `;
  }

  function renderManageTab() {
    const curMeta = E.getGuildLevelCfg(state.guildLevel);
    const nextMeta = CFG.guildLevels.find(g => g.level === state.guildLevel + 1);

    const upgradeBox = document.getElementById("guild-upgrade-box");
    if (nextMeta) {
      const canUpgrade = state.fame >= nextMeta.reqFame && state.gold >= nextMeta.reqGold;
      upgradeBox.innerHTML = `
        <div class="kv-row"><span>目前等級</span><strong>Lv.${state.guildLevel} ${curMeta.title}</strong></div>
        <div class="kv-row"><span>下一等級</span><strong>Lv.${nextMeta.level} ${nextMeta.title}</strong></div>
        <div class="kv-row"><span>晉升名聲需求</span><strong class="${state.fame >= nextMeta.reqFame ? "text-success" : "text-danger"}">${state.fame} / ${nextMeta.reqFame}</strong></div>
        <div class="kv-row"><span>晉升資金需求</span><strong class="${state.gold >= nextMeta.reqGold ? "text-success" : "text-danger"}">${state.gold.toLocaleString()} / ${nextMeta.reqGold.toLocaleString()} G</strong></div>
        <button type="button" class="btn btn-primary" style="width:100%; margin-top:10px;" ${canUpgrade ? "" : "disabled"} data-action="upgrade-guild">
          申請晉升至 Lv.${nextMeta.level}
        </button>
      `;
    } else {
      upgradeBox.innerHTML = `<div class="text-gold"><strong>🎉 已達最高工會等級 Lv.${state.guildLevel}【${curMeta.title}】！</strong></div>`;
    }

    const tableWrap = document.getElementById("guild-levels-table");
    tableWrap.innerHTML = `
      <table class="mini-table">
        <thead>
          <tr><th>等級</th><th>稱號</th><th>名聲</th><th>費用</th></tr>
        </thead>
        <tbody>
          ${CFG.guildLevels.map(g => `
            <tr class="${g.level === state.guildLevel ? "current-row" : ""}">
              <td>Lv.${g.level}</td>
              <td>${g.title}</td>
              <td>${g.reqFame}</td>
              <td>${g.reqGold.toLocaleString()}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    const townBox = document.getElementById("town-manage-box");
    townBox.innerHTML = CFG.towns.map(t => {
      const isCurrent = t.id === state.townId;
      const curPros = isCurrent ? state.prosperity : t.initialProsperity;
      const cost = t.moveCost || 0;
      return `
        <div class="town-item ${isCurrent ? "active-town" : ""}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${t.name}（城鎮 Lv.${t.level}）</strong>
            ${isCurrent ? `<span class="tag tag-rank">目前駐地</span>` : ""}
          </div>
          <div class="panel-hint">${t.desc}｜繁榮度：<strong>${curPros}</strong>${t.upgradeProsperity ? ` / 目標 ${t.upgradeProsperity}` : "（最高繁榮）"}</div>
          <div style="margin-top:8px; display:flex; gap:8px;">
            ${isCurrent
              ? `<button type="button" class="btn btn-sm btn-accent" data-action="invest-town" ${state.gold < t.investCost ? "disabled" : ""}>投資城鎮（${t.investCost.toLocaleString()} G → 繁榮 +${t.investGain}）</button>`
              : `<button type="button" class="btn btn-sm btn-outline" data-action="move-town" data-town-id="${t.id}" ${state.gold < cost ? "disabled" : ""}>搬遷至此（${cost.toLocaleString()} G）</button>`
            }
          </div>
        </div>
      `;
    }).join("");
  }

  function renderLogs() {
    const list = document.getElementById("log-list");
    if (!state.logs.length) {
      list.innerHTML = `<div class="info-card">尚無經營紀錄。</div>`;
      return;
    }
    list.innerHTML = state.logs.map(l => `
      <div class="log-item ${l.type || ""}">
        <strong>[第 ${l.day} 天]</strong> ${l.msg}
      </div>
    `).join("");
  }

  function renderAll() {
    if (!state) return;
    E.saveGame(state);
    renderHeader();
    renderTutorialModal();
    renderCounterAndQuests();
    renderRecruitTab();
    renderBookTab();
    renderManageTab();
    renderLogs();
  }

  function confirmStartNewGame() {
    const input = document.getElementById("guild-name-input");
    const name = input && input.value.trim() ? input.value.trim() : CFG.global.defaultGuildName;
    state = E.createInitialState(name, true);
    state.hasStarted = true;
    document.getElementById("start-modal")?.classList.add("hidden");
    renderAll();
  }

  function openAssignModal(questInstanceId) {
    const quest = state.activeQuests.find(q => q.instanceId === questInstanceId && q.status === "ACCEPTED");
    if (!quest) return;
    currentAssignQuestId = questInstanceId;

    document.getElementById("assign-quest-title").textContent = `[${quest.id}] ${quest.name}`;
    const summaryEl = document.getElementById("assign-quest-summary");
    const supplyBox = document.getElementById("assign-supply-box");
    const listEl = document.getElementById("assign-adventurer-list");

    const itemOptions = Object.entries(state.inventory)
      .filter(([, cnt]) => cnt > 0)
      .map(([id, cnt]) => {
        const it = E.getItemCfg(id);
        return it ? `<option value="${it.id}">${it.name}（庫存 ${cnt}）— ${it.desc}</option>` : "";
      }).join("");

    supplyBox.innerHTML = `
      <label class="panel-hint">選擇補給道具（選填，每趟限用 1 件）：</label>
      <select id="assign-supply-select" class="supply-select">
        <option value="">不使用道具</option>
        ${itemOptions}
      </select>
    `;

    const avail = state.availableAdventurers.filter(a => {
      if (a.status !== "AVAILABLE") return false;
      if (quest.isExam) return a.id === quest.examAdvId;
      return true;
    });

    const renderCandidates = (chosenItemId) => {
      let effDur = quest.durationDays;
      if (chosenItemId) {
        const it = E.getItemCfg(chosenItemId);
        if (it && it.effectType === "REDUCE_DURATION") {
          effDur = Math.max(1, effDur - Math.round(it.effectValue));
        }
      }
      summaryEl.innerHTML = `
        所需專業：<strong>${quest.specialty}</strong> ｜
        ${quest.needCombat ? `⚔️ 建議戰力：<strong>${quest.recCombat}</strong>` : "🌿 無戰鬥需求"} ｜
        預計工期：<strong>${effDur} 天</strong>（總期限第 ${quest.dueDay} 天）｜
        總報酬：<strong>${quest.totalReward.toLocaleString()} G</strong>
      `;

      if (avail.length === 0) {
        listEl.innerHTML = `<div class="info-card">目前沒有閒置的可用冒險者！請先至櫃檯接待或從「冒險者與道具」布告欄傳喚。</div>`;
        return;
      }

      listEl.innerHTML = avail.map(adv => {
        const rate = Math.round(E.calculateSuccessChance(adv, quest, chosenItemId || null) * 100);
        const profMatch = adv.specialties.includes(quest.specialty);
        return `
          <div class="assign-option">
            <div>
              <div>
                <span class="tag tag-rank">${adv.rank} 級</span>
                <strong>${adv.name}</strong>
                ${adv.specialties.map(s => `<span class="tag tag-prof">${s}</span>`).join(" ")}
                （戰力 ${adv.combat}・抽成 ${Math.round(adv.shareRate * 100)}%）
              </div>
              <div class="rate-breakdown">
                可靠度 ${adv.reliability}% ｜ 準時率 ${adv.punctuality}% ｜ 達成率 ${adv.completion}% ｜
                專業${profMatch ? "吻合" : "不符"}
              </div>
            </div>
            <div style="text-align:right; min-width:120px;">
              <div class="rate-highlight">成功率 ${rate}%</div>
              <button type="button" class="btn btn-sm btn-primary" style="margin-top:4px;" data-action="confirm-assign" data-adv-id="${adv.id}">
                派他出任務
              </button>
            </div>
          </div>
        `;
      }).join("");
    };

    renderCandidates(null);
    document.getElementById("assign-supply-select")?.addEventListener("change", (e) => {
      renderCandidates(e.target.value || null);
    });

    document.getElementById("assign-modal").classList.remove("hidden");
  }

  function showReportModal(rep) {
    document.getElementById("report-title").textContent = `第 ${rep.day} 日 結算報告`;
    const body = document.getElementById("report-body");

    let html = `<div class="log-item" style="margin-bottom:10px;">
      當日資金淨變動：<strong class="${rep.netGoldChange >= 0 ? "text-success" : "text-danger"}">${rep.netGoldChange >= 0 ? "+" : ""}${rep.netGoldChange.toLocaleString()} G</strong>
      （債務利息 +${rep.interestAdded.toLocaleString()} G）
    </div>`;

    rep.completedQuests.forEach(c => {
      const lateNote = c.isLate ? `<span class="tag tag-combat">遲到 ${c.lateDays} 天（不加名聲）</span>` : `<span class="tag tag-peace">準時完成</span>`;
      html += `<div class="log-item" style="margin-bottom:8px;">
        ✅ <strong>${c.name}</strong>（${c.advName}）${lateNote}：實收 +${c.payout} G，名聲 +${c.fameGain}，繁榮 +${c.prosperityGain}
      </div>`;
    });

    rep.failedQuests.forEach(f => {
      html += `<div class="log-item" style="margin-bottom:8px;">
        ❌ <strong>${f.name}</strong>（${f.advName}）任務失敗：賠償 -${f.penalty} G${f.fameLoss ? `，名聲 -${f.fameLoss}` : ""}
      </div>`;
    });

    rep.breachedQuests.forEach(b => {
      html += `<div class="log-item" style="margin-bottom:8px;">
        ⚠️ <strong>${b.name}</strong>（${b.reason}）：賠償 -${b.penalty} G，名聲 -${b.fameLoss}
      </div>`;
    });

    if (rep.eligibleForAddressBook.length > 0) {
      html += `<div class="info-card" style="margin-top:12px;">
        <h4>📒 可收入聯絡簿的冒險者（${state.addressBook.length} / ${state.addressBookCap}）</h4>
        ${rep.eligibleForAddressBook.map(adv => {
          const already = adv.inAddressBook || state.addressBook.some(a => a.id === adv.id);
          return `<div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
            <span><strong>${adv.name}</strong>（${adv.rank} 級｜戰力 ${adv.combat}｜可靠 ${adv.reliability}%）</span>
            <button type="button" class="btn btn-sm btn-primary" data-action="invite-book" data-adv-id="${adv.id}" ${already ? "disabled" : ""}>
              ${already ? "已加入" : "留下聯絡方式"}
            </button>
          </div>`;
        }).join("")}
      </div>`;
    }

    body.innerHTML = html;
    document.getElementById("report-modal").classList.remove("hidden");
  }

  function checkEndModals() {
    if (state.victory) {
      document.getElementById("victory-title").textContent = "🏆 世界第一冒險工會誕生！";
      document.getElementById("victory-desc").textContent =
        `「${state.guildName}」在第 ${state.day - 1} 天清償所有債務並正式超越「${CFG.global.rivalGuildName}」，成為世界第一冒險工會！`;
      document.getElementById("victory-modal").classList.remove("hidden");
    } else if (state.gameOver) {
      document.getElementById("victory-title").textContent = "💀 工會破產結算";
      document.getElementById("victory-desc").textContent =
        `「${state.guildName}」在第 ${state.day - 1} 天資金嚴重透支，無力償還債務而宣告破產。`;
      document.getElementById("victory-modal").classList.remove("hidden");
    }
  }

  document.addEventListener("click", (e) => {
    try {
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
        confirmStartNewGame();
      } else if (action === "open-new-game") {
        document.getElementById("victory-modal")?.classList.add("hidden");
        document.getElementById("tutorial-modal")?.classList.add("hidden");
        const input = document.getElementById("guild-name-input");
        if (input) input.value = "";
        document.getElementById("start-modal")?.classList.remove("hidden");
      } else if (action === "rename-guild") {
        const next = prompt("請輸入新的工會名稱：", state.guildName);
        if (next && next.trim()) {
          state.guildName = next.trim();
          renderAll();
        }
      } else if (action === "open-tutorial") {
        state.tutorialDone = false;
        state.tutorialStep = 1;
        renderAll();
      } else if (action === "accept-guest-quest") {
        const res = E.acceptCurrentGuestQuest(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast(`已接下【${res.quest.name}】，收到訂金 +${res.quest.deposit} G`, "ok");
        renderAll();
      } else if (action === "recruit-guest-adv") {
        const res = E.recruitCurrentGuestAdventurer(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast(`${res.adventurer.name} 已加入今日待命名單`, "ok");
        renderAll();
      } else if (action === "buy-item") {
        const res = E.buyMerchantItem(state, actionEl.getAttribute("data-item-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已購入補給道具！", "ok");
        renderAll();
      } else if (action === "dismiss-guest") {
        E.dismissCurrentGuest(state);
        renderAll();
      } else if (action === "open-assign") {
        openAssignModal(actionEl.getAttribute("data-quest-id"));
      } else if (action === "close-assign") {
        document.getElementById("assign-modal")?.classList.add("hidden");
        currentAssignQuestId = null;
      } else if (action === "confirm-assign") {
        const advId = actionEl.getAttribute("data-adv-id");
        const chosenItem = document.getElementById("assign-supply-select")?.value || null;
        const res = E.dispatchQuest(state, currentAssignQuestId, advId, chosenItem);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已派發冒險者出發！", "ok");
        document.getElementById("assign-modal")?.classList.add("hidden");
        currentAssignQuestId = null;
        renderAll();
      } else if (action === "contact-board") {
        const res = E.hireBoardAdventurer(state, actionEl.getAttribute("data-adv-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已傳喚冒險者前來待命！", "ok");
        renderAll();
      } else if (action === "expand-book") {
        const res = E.expandAddressBook(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast("聯絡簿容量已擴充！", "ok");
        renderAll();
      } else if (action === "buy-exam-card") {
        const res = E.buyExamCard(state, actionEl.getAttribute("data-rank"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已購買升階任務卡！", "ok");
        renderAll();
      } else if (action === "summon-book-adv") {
        const res = E.summonFromAddressBook(state, actionEl.getAttribute("data-adv-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已發出聯絡，明天一早報到！", "ok");
        renderAll();
      } else if (action === "start-exam") {
        const res = E.startExamForAdventurer(state, actionEl.getAttribute("data-adv-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已建立升階考試委託，請回到「櫃檯迎客」的待派委託中指派本人出發！", "ok");
        renderAll();
      } else if (action === "invite-book") {
        const res = E.addToAddressBook(state, actionEl.getAttribute("data-adv-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已加入聯絡簿！", "ok");
        if (state.lastDaySummary) showReportModal(state.lastDaySummary);
        renderAll();
      } else if (action === "repay-debt") {
        const raw = actionEl.getAttribute("data-amount");
        const amt = raw === "ALL" ? Math.min(state.gold, state.debt) : Number(raw);
        const res = E.payDebt(state, amt);
        if (!res.ok) return toast(res.reason, "warn");
        toast(`已還款 ${res.paid.toLocaleString()} G`, "ok");
        renderAll();
        checkEndModals();
      } else if (action === "upgrade-guild") {
        const res = E.upgradeGuildLevel(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast("工會晉升成功！", "ok");
        renderAll();
        checkEndModals();
      } else if (action === "invest-town") {
        const res = E.investTown(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast("城鎮投資成功！", "ok");
        renderAll();
      } else if (action === "move-town") {
        const res = E.moveTown(state, actionEl.getAttribute("data-town-id"));
        if (!res.ok) return toast(res.reason, "warn");
        toast("已搬遷至新市鎮！", "ok");
        renderAll();
      } else if (action === "next-day") {
        const res = E.endDay(state);
        if (!res.ok) return toast(res.reason, "warn");
        renderAll();
        showReportModal(res.report);
      } else if (action === "close-report") {
        if (state.lastDaySummary) state.lastDaySummary.dismissed = true;
        document.getElementById("report-modal")?.classList.add("hidden");
        renderAll();
        checkEndModals();
      } else if (action === "close-victory") {
        document.getElementById("victory-modal")?.classList.add("hidden");
      }
    } catch (err) {
      console.error(err);
      toast(`操作發生錯誤：${err.message}`, "warn");
    }
  });

  document.getElementById("guild-name-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      confirmStartNewGame();
    }
  });

  document.getElementById("tut-prev-btn")?.addEventListener("click", () => {
    state.tutorialStep = Math.max(0, (state.tutorialStep || 0) - 1);
    renderTutorialModal();
  });
  document.getElementById("tut-next-btn")?.addEventListener("click", () => {
    if ((state.tutorialStep || 0) >= TUTORIAL_STEPS.length - 1) {
      state.tutorialDone = true;
    } else {
      state.tutorialStep += 1;
    }
    renderAll();
  });
  document.getElementById("tut-skip-btn")?.addEventListener("click", () => {
    state.tutorialDone = true;
    renderAll();
  });

  document.getElementById("board-rank-filter")?.addEventListener("change", renderRecruitTab);
  document.getElementById("board-prof-filter")?.addEventListener("change", renderRecruitTab);

  // 初始化入口：無有效進度時自動彈出開局命名視窗
  populateSpecialtyFilter();
  const saved = E.loadGame();
  if (saved) {
    state = saved;
    renderAll();
  } else {
    state = E.createInitialState(CFG.global.defaultGuildName, true);
    document.getElementById("start-modal")?.classList.remove("hidden");
    renderAll();
  }
})();
