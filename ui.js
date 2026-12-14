/**
 * 【遊戲介面控制器】
 * 負責渲染：深空當鋪式客人佇列、雙時間軸委託派發、聯絡簿與升階考試、道具與城鎮經營、新手教學對話框。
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
      title: "1. 櫃檯逐位迎客（深空當鋪模式）",
      body: "每天會有隨機數量的客人依序上門：可能是「委託客戶」、想找活幹的「登門冒險者」，或是偶爾現身的「流浪行商」。處理完一位，再迎下一位。"
    },
    {
      title: "2. 接單訂金與雙時間軸",
      body: "接下委託先拿 30% 訂金。每筆委託都有「總期限」與「需要工期」：最晚必須在「派發截止日（接單日＋期限−工期）」結束前派人出發，否則算違約；出勤中拖延則算遲到，依延遲天數扣剩餘報酬（最低 0 G）、不加名聲，但繁榮度照加。"
    },
    {
      title: "3. 派發冒險者與補給道具",
      body: "在「委託與派發」分頁中，挑選待命冒險者並可搭配補給道具（如縮短工期、必準時、加成功率等），確認成功率後派出執行。"
    },
    {
      title: "4. 聯絡簿、升階考試與日終結算",
      body: "成功完賽的冒險者可加入「聯絡簿」（免費傳喚、隔日到場）；累積滿經驗值後購買「升階任務卡」參加考試，就能晉升階級並保底提升能力值。準備好就按「結束今日並結算」推進下一天吧！"
    }
  ];

  let state = null;
  let activeTab = "counter";
  let selectedQuestId = null;

  function toast(msg, type = "info") {
    const el = document.getElementById("toast-box");
    if (!el) return;
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => {
      el.className = "toast";
    }, 2800);
  }

  function renderAll() {
    if (!state) return;
    E.saveGame(state);
    renderTopBar();
    renderTutorialModal();
    renderSummaryModal();
    renderEndScreenModal();

    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === activeTab);
    });
    document.querySelectorAll(".tab-panel").forEach(panel => {
      panel.classList.toggle("active", panel.id === `panel-${activeTab}`);
    });

    if (activeTab === "counter") renderCounterPanel();
    if (activeTab === "quests") renderQuestsPanel();
    if (activeTab === "book") renderBookPanel();
    if (activeTab === "town") renderTownPanel();
    if (activeTab === "logs") renderLogsPanel();
  }

  function renderTopBar() {
    const town = E.getTownById(state.townId);
    const gCfg = E.getGuildLevelCfg(state.guildLevel);
    document.getElementById("top-guild-name").textContent = state.guildName;
    document.getElementById("top-day").textContent = `第 ${state.day} 天`;
    document.getElementById("top-gold").textContent = `${state.gold.toLocaleString()} G`;
    document.getElementById("top-debt").textContent = `${state.debt.toLocaleString()} G`;
    document.getElementById("top-fame").textContent = `${state.fame} / ${CFG.global.rivalTargetFame}`;
    document.getElementById("top-guild-lv").textContent = `Lv.${state.guildLevel} ${gCfg.title}`;
    document.getElementById("top-town").textContent = `${town.name}（繁榮 ${state.prosperity}）`;
  }

  function renderTutorialModal() {
    const modal = document.getElementById("tutorial-modal");
    if (!modal) return;
    if (state.tutorialDone) {
      modal.classList.remove("open");
      return;
    }
    modal.classList.add("open");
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

  function renderSummaryModal() {
    const modal = document.getElementById("summary-modal");
    const rep = state.lastDaySummary;
    if (!modal || !rep || rep.dismissed) {
      if (modal) modal.classList.remove("open");
      return;
    }
    modal.classList.add("open");
    const body = document.getElementById("summary-body");

    let html = `<p class="muted">第 ${rep.day} 天結算（當日資金淨變動：<strong>${rep.netGoldChange >= 0 ? "+" : ""}${rep.netGoldChange} G</strong>，利息 +${rep.interestAdded} G）</p>`;

    if (rep.completedQuests.length) {
      html += `<h4>✅ 完成委託</h4><ul>`;
      rep.completedQuests.forEach(c => {
        const lateTag = c.isLate
          ? `<span class="badge warn">遲到 ${c.lateDays} 天（不加名聲）</span>`
          : `<span class="badge ok">準時</span>`;
        html += `<li><strong>${c.name}</strong>（${c.advName}）${lateTag}：實收 +${c.payout} G，名聲 +${c.fameGain}，繁榮 +${c.prosperityGain}</li>`;
      });
      html += `</ul>`;
    }

    if (rep.failedQuests.length) {
      html += `<h4>❌ 執行失敗</h4><ul>`;
      rep.failedQuests.forEach(f => {
        html += `<li><strong>${f.name}</strong>（${f.advName}）：賠償 -${f.penalty} G${f.fameLoss ? `，名聲 -${f.fameLoss}` : ""}</li>`;
      });
      html += `</ul>`;
    }

    if (rep.breachedQuests.length) {
      html += `<h4>⚠️ 逾時未派發違約</h4><ul>`;
      rep.breachedQuests.forEach(b => {
        html += `<li><strong>${b.name}</strong>：${b.reason}，賠償 -${b.penalty} G，名聲 -${b.fameLoss}</li>`;
      });
      html += `</ul>`;
    }

    if (rep.eligibleForAddressBook.length) {
      html += `<div class="book-invite-box"><h4>📒 可收入聯絡簿的冒險者（目前 ${state.addressBook.length}/${state.addressBookCap}）</h4>`;
      rep.eligibleForAddressBook.forEach(adv => {
        const already = adv.inAddressBook || state.addressBook.some(a => a.id === adv.id);
        html += `<div class="row-between mb-sm">
          <span><strong>${adv.name}</strong>（${adv.rank} 級｜戰力 ${adv.combat}｜可靠 ${adv.reliability}%｜準時 ${adv.punctuality}%｜達成 ${adv.completion}%）</span>
          <button class="btn sm primary" data-invite-adv="${adv.id}" ${already ? "disabled" : ""}>${already ? "已加入" : "留下聯絡方式"}</button>
        </div>`;
      });
      html += `</div>`;
    }

    body.innerHTML = html;
    body.querySelectorAll("[data-invite-adv]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.addToAddressBook(state, btn.dataset.inviteAdv);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已加入聯絡簿！", "ok");
        renderAll();
      });
    });
  }

  function renderEndScreenModal() {
    const modal = document.getElementById("end-modal");
    if (!modal) return;
    if (!state.victory && !state.gameOver) {
      modal.classList.remove("open");
      return;
    }
    modal.classList.add("open");
    document.getElementById("end-title").textContent = state.victory
      ? "🏆 稱霸大陸！成為世界第一冒險工會！"
      : "💀 工會破產結算";
    document.getElementById("end-desc").textContent = state.victory
      ? `經過 ${state.day - 1} 天經營，${state.guildName} 清償所有債務並超越 ${CFG.global.rivalGuildName}！`
      : `${state.guildName} 在第 ${state.day - 1} 天資金嚴重透支，未能撐過債務壓力。`;
  }

  function renderCounterPanel() {
    const box = document.getElementById("guest-stage");
    const progressEl = document.getElementById("guest-progress");
    const total = state.guestQueue.length;
    const idx = Math.min(state.currentGuestIndex, total);
    progressEl.textContent = `今日櫃檯客人進度：${Math.min(idx + 1, total)} / ${total}`;

    const guest = E.getCurrentGuest(state);
    if (!guest) {
      box.innerHTML = `<div class="card empty-card">
        <h3>今天的櫃檯客人已全數接待完畢！</h3>
        <p class="muted">你可以前往「委託與派發」安排出勤，或點擊右上角「結束今日並結算」進入下一天。</p>
      </div>`;
      return;
    }

    if (guest.type === "CLIENT_QUEST") {
      const q = guest.questTemplate;
      const gCfg = E.getGuildLevelCfg(state.guildLevel);
      const canTake = q.reqGuildLevel <= gCfg.maxQuestLevel;
      const deposit = Math.round(q.reward * CFG.global.depositRate);
      const dispatchDay = state.day + Math.max(0, q.deadlineDays - q.durationDays);

      box.innerHTML = `<div class="card guest-card">
        <div class="guest-header">
          <span class="badge quest">委託客戶</span>
          <h3>${guest.name} — ${q.name}（${q.id}）</h3>
        </div>
        <blockquote class="dialogue">「${guest.greeting}」</blockquote>
        <p>${q.desc}</p>
        <div class="stat-grid">
          <div><span>所需專業</span><strong>${q.specialty}</strong></div>
          <div><span>戰鬥需求</span><strong>${q.needCombat ? `是（建議戰力 ${q.recCombat}）` : "否"}</strong></div>
          <div><span>基礎報酬</span><strong>${q.reward} G（訂金 +${deposit} G）</strong></div>
          <div><span>總期限 / 工期</span><strong>${q.deadlineDays} 天 / ${q.durationDays} 天</strong></div>
          <div><span>最晚派發日</span><strong>第 ${dispatchDay} 天結束前</strong></div>
          <div><span>名聲 / 繁榮</span><strong>+${q.fameGain} / +${q.prosperityGain}</strong></div>
        </div>
        <div class="btn-row">
          <button id="btn-accept-quest" class="btn primary" ${canTake ? "" : "disabled"}>${canTake ? `接下委託（拿訂金 +${deposit} G）` : `需工會 Lv.${q.reqGuildLevel}`}</button>
          <button id="btn-dismiss-guest" class="btn ghost">婉拒並迎下一位</button>
        </div>
      </div>`;

      document.getElementById("btn-accept-quest")?.addEventListener("click", () => {
        const res = E.acceptCurrentGuestQuest(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast(`已接下【${res.quest.name}】，收到訂金 +${res.quest.deposit} G`, "ok");
        renderAll();
      });
    } else if (guest.type === "ADVENTURER") {
      const a = guest.adventurer;
      box.innerHTML = `<div class="card guest-card">
        <div class="guest-header">
          <span class="badge adv">登門冒險者</span>
          <h3>${a.name}（${a.rank} 級｜抽成 ${Math.round(a.shareRate * 100)}%）</h3>
        </div>
        <blockquote class="dialogue">「${guest.greeting}」</blockquote>
        <div class="stat-grid">
          <div><span>戰鬥力</span><strong>${a.combat}</strong></div>
          <div><span>可靠度</span><strong>${a.reliability}%</strong></div>
          <div><span>準時率</span><strong>${a.punctuality}%</strong></div>
          <div><span>達成率</span><strong>${a.completion}%</strong></div>
          <div><span>擅長專業</span><strong>${a.specialties.join("、")}</strong></div>
        </div>
        <div class="btn-row">
          <button id="btn-recruit-adv" class="btn primary">請入待命名單</button>
          <button id="btn-dismiss-guest" class="btn ghost">目送離開並迎下一位</button>
        </div>
      </div>`;

      document.getElementById("btn-recruit-adv")?.addEventListener("click", () => {
        const res = E.recruitCurrentGuestAdventurer(state);
        if (!res.ok) return toast(res.reason, "warn");
        toast(`${res.adventurer.name} 已加入今日待命名單`, "ok");
        renderAll();
      });
    } else if (guest.type === "MERCHANT") {
      box.innerHTML = `<div class="card guest-card">
        <div class="guest-header">
          <span class="badge merchant">流浪行商</span>
          <h3>${guest.name}</h3>
        </div>
        <blockquote class="dialogue">「${guest.greeting}」</blockquote>
        <div class="item-grid">
          ${guest.items.map(it => {
            const owned = state.inventory[it.id] || 0;
            return `<div class="sub-card">
              <div class="row-between"><strong>${it.name}</strong><span class="badge">庫存 ${owned}</span></div>
              <p class="muted sm">${it.desc}</p>
              <div class="row-between mt-sm">
                <strong>${it.price} G</strong>
                <button class="btn sm primary" data-buy-item="${it.id}" ${state.gold < it.price ? "disabled" : ""}>購買</button>
              </div>
            </div>`;
          }).join("")}
        </div>
        <div class="btn-row">
          <button id="btn-dismiss-guest" class="btn ghost">道別並迎下一位</button>
        </div>
      </div>`;

      box.querySelectorAll("[data-buy-item]").forEach(btn => {
        btn.addEventListener("click", () => {
          const res = E.buyMerchantItem(state, btn.dataset.buyItem);
          if (!res.ok) return toast(res.reason, "warn");
          toast("已購入補給道具！", "ok");
          renderAll();
        });
      });
    }

    document.getElementById("btn-dismiss-guest")?.addEventListener("click", () => {
      E.dismissCurrentGuest(state);
      renderAll();
    });
  }

  function renderQuestsPanel() {
    const qListEl = document.getElementById("active-quests-list");
    const dispatchBox = document.getElementById("dispatch-workbench");
    const boardEl = document.getElementById("board-list");
    const bagEl = document.getElementById("inventory-list");

    const acceptedQuests = state.activeQuests.filter(q => q.status === "ACCEPTED");
    const onQuests = state.activeQuests.filter(q => q.status === "ON_QUEST");

    if (!selectedQuestId && acceptedQuests.length > 0) {
      selectedQuestId = acceptedQuests[0].instanceId;
    }

    let qHtml = `<h3>待派發委託（${acceptedQuests.length}）</h3>`;
    if (acceptedQuests.length === 0) {
      qHtml += `<p class="muted">目前沒有待派發委託，去櫃檯接單或建立升階考試吧。</p>`;
    } else {
      acceptedQuests.forEach(q => {
        const isSel = q.instanceId === selectedQuestId;
        const urgent = state.day >= q.dispatchDeadlineDay;
        qHtml += `<div class="sub-card selectable ${isSel ? "selected" : ""}" data-select-quest="${q.instanceId}">
          <div class="row-between">
            <strong>${q.name}</strong>
            <span class="badge ${urgent ? "warn" : "info"}">派發截止：第 ${q.dispatchDeadlineDay} 天</span>
          </div>
          <div class="muted sm">總期限 ${q.deadlineDays} 天（第 ${q.dueDay} 天到期）｜工期 ${q.durationDays} 天｜報酬 ${q.totalReward} G</div>
        </div>`;
      });
    }

    qHtml += `<h3 class="mt-md">出勤執行中（${onQuests.length}）</h3>`;
    if (onQuests.length === 0) {
      qHtml += `<p class="muted">目前沒有外出中的冒險者。</p>`;
    } else {
      onQuests.forEach(q => {
        const adv = state.availableAdventurers.find(a => a.id === q.assignedAdvId) ||
                    state.addressBook.find(a => a.id === q.assignedAdvId);
        const lateNote = state.day > q.dueDay
          ? ` <span class="badge warn">已逾原期限 ${state.day - q.dueDay} 天（遲到結算）</span>`
          : "";
        qHtml += `<div class="sub-card">
          <div class="row-between"><strong>${q.name}</strong><span class="badge">剩餘 ${q.remainingDays} 天</span></div>
          <div class="muted sm">執行者：${adv ? adv.name : "冒險者"}｜原期限第 ${q.dueDay} 天${lateNote}</div>
        </div>`;
      });
    }
    qListEl.innerHTML = qHtml;

    qListEl.querySelectorAll("[data-select-quest]").forEach(el => {
      el.addEventListener("click", () => {
        selectedQuestId = el.dataset.selectQuest;
        renderQuestsPanel();
      });
    });

    const targetQuest = acceptedQuests.find(q => q.instanceId === selectedQuestId);
    const availableAdvs = state.availableAdventurers.filter(a => {
      if (a.status !== "AVAILABLE") return false;
      if (targetQuest && targetQuest.isExam) return a.id === targetQuest.examAdvId;
      return true;
    });

    if (!targetQuest) {
      dispatchBox.innerHTML = `<h3>派發工作台</h3><p class="muted">請先在左側選擇一筆待派發委託。</p>`;
    } else {
      const itemOptions = Object.entries(state.inventory)
        .filter(([, cnt]) => cnt > 0)
        .map(([id, cnt]) => {
          const it = E.getItemCfg(id);
          return it ? `<option value="${it.id}">${it.name}（剩餘 ${cnt}）— ${it.desc}</option>` : "";
        }).join("");

      const renderAdvCandidates = (chosenItemId) => {
        if (availableAdvs.length === 0) {
          return `<p class="muted">目前沒有可用的待命冒險者。</p>`;
        }
        return availableAdvs.map(a => {
          const rate = Math.round(E.calculateSuccessChance(a, targetQuest, chosenItemId || null) * 100);
          const specMatch = a.specialties.includes(targetQuest.specialty);
          return `<div class="sub-card row-between">
            <div>
              <strong>${a.name}</strong>（${a.rank} 級｜抽成 ${Math.round(a.shareRate * 100)}%）
              <div class="muted sm">戰力 ${a.combat}｜可靠 ${a.reliability}%｜準時 ${a.punctuality}%｜達成 ${a.completion}%｜${specMatch ? "專業吻合" : "非擅長專業"}</div>
              <div class="sm">預估成功率：<strong>${rate}%</strong></div>
            </div>
            <button class="btn sm primary" data-dispatch-adv="${a.id}">派發出發</button>
          </div>`;
        }).join("");
      };

      dispatchBox.innerHTML = `<h3>派發工作台：${targetQuest.name}</h3>
        <p class="muted sm">${targetQuest.desc}</p>
        <div class="stat-grid compact">
          <div><span>專業</span><strong>${targetQuest.specialty}</strong></div>
          <div><span>戰鬥</span><strong>${targetQuest.needCombat ? `需 ${targetQuest.recCombat}` : "不需"}</strong></div>
          <div><span>工期 / 期限</span><strong id="wb-duration-text">${targetQuest.durationDays} 天 / 第 ${targetQuest.dueDay} 天</strong></div>
          <div><span>最晚派發日</span><strong>第 ${targetQuest.dispatchDeadlineDay} 天</strong></div>
        </div>
        <label class="field-label">選擇補給道具（選填，1 趟限用 1 件）</label>
        <select id="dispatch-item-select" class="input">
          <option value="">不使用道具</option>
          ${itemOptions}
        </select>
        <label class="field-label mt-sm">選擇待命冒險者</label>
        <div id="dispatch-adv-list">${renderAdvCandidates(null)}</div>`;

      const itemSelect = document.getElementById("dispatch-item-select");
      const advListEl = document.getElementById("dispatch-adv-list");
      const durTextEl = document.getElementById("wb-duration-text");

      const bindDispatchButtons = () => {
        advListEl.querySelectorAll("[data-dispatch-adv]").forEach(btn => {
          btn.addEventListener("click", () => {
            const chosenItem = itemSelect ? itemSelect.value || null : null;
            const res = E.dispatchQuest(state, targetQuest.instanceId, btn.dataset.dispatchAdv, chosenItem);
            if (!res.ok) return toast(res.reason, "warn");
            toast("已派發冒險者出發！", "ok");
            selectedQuestId = null;
            renderAll();
          });
        });
      };

      itemSelect?.addEventListener("change", () => {
        const chosen = itemSelect.value || null;
        let effDur = targetQuest.durationDays;
        if (chosen) {
          const it = E.getItemCfg(chosen);
          if (it && it.effectType === "REDUCE_DURATION") {
            effDur = Math.max(1, effDur - Math.round(it.effectValue));
          }
        }
        if (durTextEl) {
          durTextEl.textContent = `${effDur} 天 / 第 ${targetQuest.dueDay} 天`;
        }
        advListEl.innerHTML = renderAdvCandidates(chosen);
        bindDispatchButtons();
      });

      bindDispatchButtons();
    }

    boardEl.innerHTML = `<h3>布告欄聯絡</h3>` + state.boardAdventurers.map(b => `
      <div class="sub-card row-between">
        <div>
          <strong>${b.name}</strong>（${b.rank} 級｜抽成 ${Math.round(b.shareRate * 100)}%）
          <div class="muted sm">戰力 ${b.combat}｜可靠 ${b.reliability}%｜準時 ${b.punctuality}%｜達成 ${b.completion}%｜專業：${b.specialties.join("、")}</div>
        </div>
        <button class="btn sm" data-hire-board="${b.id}" ${state.gold < b.contactFee ? "disabled" : ""}>聯絡（${b.contactFee} G）</button>
      </div>
    `).join("");

    boardEl.querySelectorAll("[data-hire-board]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.hireBoardAdventurer(state, btn.dataset.hireBoard);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已請來冒險者待命！", "ok");
        renderAll();
      });
    });

    const invEntries = Object.entries(state.inventory).filter(([, cnt]) => cnt > 0);
    bagEl.innerHTML = `<h3>補給道具庫</h3>` + (invEntries.length === 0
      ? `<p class="muted">目前沒有補給道具，可留意流浪行商客人。</p>`
      : invEntries.map(([id, cnt]) => {
          const it = E.getItemCfg(id);
          return `<div class="sub-card row-between"><div><strong>${it.name}</strong> <span class="muted sm">(${it.desc})</span></div><strong>x${cnt}</strong></div>`;
        }).join(""));
  }

  function renderBookPanel() {
    const el = document.getElementById("address-book-panel");
    const expandCost = E.getAddressBookExpandCost(state);

    const cardShopHtml = CFG.adventurerRanks
      .filter(r => r.upgradeCardPrice && E.getNextRankCfg(r.rank))
      .map(r => {
        const nextR = E.getNextRankCfg(r.rank);
        const owned = state.examCards[r.rank] || 0;
        return `<div class="sub-card row-between">
          <div>
            <strong>${r.rank} → ${nextR.rank} 升階任務卡</strong> <span class="badge">持有 ${owned}</span>
            <div class="muted sm">需達 ${r.upgradeReqExp} EXP｜考試工期 ${r.examDurationDays} 天｜建議戰力 ${r.examRecCombat}（1 卡限 1 人）</div>
          </div>
          <button class="btn sm" data-buy-card="${r.rank}" ${state.gold < r.upgradeCardPrice ? "disabled" : ""}>購買（${r.upgradeCardPrice} G）</button>
        </div>`;
      }).join("");

    const bookListHtml = state.addressBook.length === 0
      ? `<p class="muted">聯絡簿目前空蕩蕩的。讓冒險者成功完成委託後，可在日終結算時邀請加入聯絡簿！</p>`
      : state.addressBook.map(adv => {
          const rCfg = E.getRankCfg(adv.rank);
          const nextR = E.getNextRankCfg(adv.rank);
          const reqExp = rCfg.upgradeReqExp || 0;
          const canExam = nextR && reqExp > 0 && (adv.exp || 0) >= reqExp && (state.examCards[adv.rank] || 0) > 0 && adv.status === "AVAILABLE";
          const isSummoned = state.availableAdventurers.some(a => a.id === adv.id);
          const isPending = state.pendingSummons.some(s => s.advId === adv.id);

          return `<div class="sub-card">
            <div class="row-between">
              <div>
                <strong>${adv.name}</strong>（${adv.rank} 級｜抽成 ${Math.round(adv.shareRate * 100)}%）
                <span class="badge">${adv.status === "ON_QUEST" || adv.status === "EXAM_QUEST" ? "出勤中" : (isPending ? "聯絡途中" : (isSummoned ? "在場待命" : "聯絡簿中"))}</span>
              </div>
              <div class="sm">經驗值：<strong>${adv.exp || 0}${nextR ? ` / ${reqExp}` : "（MAX）"}</strong></div>
            </div>
            <div class="muted sm">戰力 ${adv.combat}｜可靠 ${adv.reliability}%｜準時 ${adv.punctuality}%｜達成 ${adv.completion}%｜專業：${adv.specialties.join("、")}</div>
            <div class="btn-row mt-sm">
              <button class="btn sm" data-summon-adv="${adv.id}" ${adv.status !== "AVAILABLE" || isSummoned || isPending ? "disabled" : ""}>
                ${isSummoned ? "已在待命名單" : (isPending ? "明天報到" : "免費聯絡（隔日到）")}
              </button>
              ${nextR ? `<button class="btn sm primary" data-start-exam="${adv.id}" ${canExam ? "" : "disabled"}>
                ${(adv.exp || 0) < reqExp ? `需 ${reqExp} EXP 才可考 ${nextR.rank} 級` : ((state.examCards[adv.rank] || 0) <= 0 ? `需購買 ${adv.rank} 級任務卡` : `舉辦 ${nextR.rank} 級升階考試`)}
              </button>` : `<span class="badge ok">已達最高 S 級</span>`}
            </div>
          </div>`;
        }).join("");

    el.innerHTML = `<div class="grid-2">
      <div>
        <div class="row-between mb-sm">
          <h3>冒險者聯絡簿（${state.addressBook.length} / ${state.addressBookCap}）</h3>
          <button id="btn-expand-book" class="btn sm primary" ${state.gold < expandCost ? "disabled" : ""}>
            擴充 +${CFG.global.addressBookExpandStep} 格（${expandCost} G）
          </button>
        </div>
        ${bookListHtml}
      </div>
      <div>
        <h3>升階考試任務卡商店</h3>
        <p class="muted sm">每張升階任務卡僅能用於 1 位同階冒險者，通過考試後晉升階級並保證各項能力值不低於升階前。</p>
        ${cardShopHtml}
      </div>
    </div>`;

    document.getElementById("btn-expand-book")?.addEventListener("click", () => {
      const res = E.expandAddressBook(state);
      if (!res.ok) return toast(res.reason, "warn");
      toast("聯絡簿上限已擴充！", "ok");
      renderAll();
    });

    el.querySelectorAll("[data-buy-card]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.buyExamCard(state, btn.dataset.buyCard);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已購入升階任務卡！", "ok");
        renderAll();
      });
    });

    el.querySelectorAll("[data-summon-adv]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.summonFromAddressBook(state, btn.dataset.summonAdv);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已發出聯絡，明天一早報到！", "ok");
        renderAll();
      });
    });

    el.querySelectorAll("[data-start-exam]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.startExamForAdventurer(state, btn.dataset.startExam);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已建立升階考試委託，請前往「委託與派發」安排出勤！", "ok");
        activeTab = "quests";
        selectedQuestId = res.examQuest.instanceId;
        renderAll();
      });
    });
  }

  function renderTownPanel() {
    const el = document.getElementById("town-panel");
    const town = E.getTownById(state.townId);
    const gCfg = E.getGuildLevelCfg(state.guildLevel);
    const nextGLv = E.getGuildLevelCfg(state.guildLevel + 1);
    const canUpGLv = nextGLv && nextGLv.level > state.guildLevel;

    el.innerHTML = `<div class="grid-2">
      <div class="card">
        <h3>城鎮經營：${town.name}</h3>
        <p class="muted">${town.desc}｜城鎮等級 Lv.${town.level}｜目前繁榮度：<strong>${state.prosperity}</strong>${town.upgradeProsperity ? `（目標繁榮 ${town.upgradeProsperity}）` : ""}</p>
        <div class="btn-row mt-sm">
          <button id="btn-invest-town" class="btn primary" ${state.gold < town.investCost ? "disabled" : ""}>
            投資建設（-${town.investCost} G / 繁榮 +${town.investGain}）
          </button>
        </div>
        <h4 class="mt-md">城鎮搬遷</h4>
        <div class="town-list">
          ${CFG.towns.map(t => {
            const isCur = t.id === state.townId;
            const cost = t.moveCost || 0;
            return `<div class="sub-card row-between">
              <div><strong>${t.name}</strong> <span class="muted sm">(${t.desc}｜初始繁榮 ${t.initialProsperity})</span></div>
              <button class="btn sm" data-move-town="${t.id}" ${isCur || state.gold < cost ? "disabled" : ""}>${isCur ? "目前所在地" : `搬遷（${cost} G）`}</button>
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="card">
        <h3>工會晉升與債務償還</h3>
        <p class="muted">目前工會：<strong>Lv.${state.guildLevel} ${gCfg.title}</strong>（可接最高 ${gCfg.maxQuestLevel} 階委託）</p>
        ${canUpGLv ? `<div class="sub-card mb-sm">
          <div>下一階：<strong>Lv.${nextGLv.level} ${nextGLv.title}</strong></div>
          <div class="muted sm">需求：名聲 ${nextGLv.reqFame}（現 ${state.fame}）、金錢 ${nextGLv.reqGold} G</div>
          <button id="btn-upgrade-guild" class="btn sm primary mt-sm" ${state.fame < nextGLv.reqFame || state.gold < nextGLv.reqGold ? "disabled" : ""}>升級工會</button>
        </div>` : `<p class="badge ok">已達最高工會等級</p>`}

        <h4 class="mt-md">償還債務（目前剩餘：<strong>${state.debt.toLocaleString()} G</strong>，每日利息 ${Math.round(CFG.global.dailyInterestRate * 100)}%）</h4>
        <div class="btn-row mt-sm">
          <button class="btn sm" data-pay-debt="500" ${state.gold <= 0 || state.debt <= 0 ? "disabled" : ""}>還 500 G</button>
          <button class="btn sm" data-pay-debt="2000" ${state.gold <= 0 || state.debt <= 0 ? "disabled" : ""}>還 2,000 G</button>
          <button class="btn sm primary" data-pay-debt="${Math.min(state.gold, state.debt)}" ${state.gold <= 0 || state.debt <= 0 ? "disabled" : ""}>全額可還（${Math.min(state.gold, state.debt)} G）</button>
        </div>
      </div>
    </div>`;

    document.getElementById("btn-invest-town")?.addEventListener("click", () => {
      const res = E.investTown(state);
      if (!res.ok) return toast(res.reason, "warn");
      toast("城鎮投資成功！", "ok");
      renderAll();
    });

    el.querySelectorAll("[data-move-town]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.moveTown(state, btn.dataset.moveTown);
        if (!res.ok) return toast(res.reason, "warn");
        toast("已搬遷至新市鎮！", "ok");
        renderAll();
      });
    });

    document.getElementById("btn-upgrade-guild")?.addEventListener("click", () => {
      const res = E.upgradeGuildLevel(state);
      if (!res.ok) return toast(res.reason, "warn");
      toast("工會升級成功！", "ok");
      renderAll();
    });

    el.querySelectorAll("[data-pay-debt]").forEach(btn => {
      btn.addEventListener("click", () => {
        const res = E.payDebt(state, Number(btn.dataset.payDebt));
        if (!res.ok) return toast(res.reason, "warn");
        toast(`已還款 ${res.paid} G`, "ok");
        renderAll();
      });
    });
  }

  function renderLogsPanel() {
    const el = document.getElementById("logs-list");
    el.innerHTML = state.logs.map(l => `<div class="log-item"><span class="badge">第 ${l.day} 天</span> ${l.msg}</div>`).join("");
  }

  function bindGlobalEvents() {
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.tab;
        renderAll();
      });
    });

    document.getElementById("btn-end-day").addEventListener("click", () => {
      const res = E.endDay(state);
      if (!res.ok) return toast(res.reason, "warn");
      renderAll();
    });

    document.getElementById("btn-open-tutorial").addEventListener("click", () => {
      state.tutorialDone = false;
      state.tutorialStep = 1;
      renderAll();
    });

    document.getElementById("tut-prev-btn").addEventListener("click", () => {
      state.tutorialStep = Math.max(0, (state.tutorialStep || 0) - 1);
      renderTutorialModal();
    });

    document.getElementById("tut-next-btn").addEventListener("click", () => {
      if ((state.tutorialStep || 0) >= TUTORIAL_STEPS.length - 1) {
        state.tutorialDone = true;
      } else {
        state.tutorialStep += 1;
      }
      renderAll();
    });

    document.getElementById("tut-skip-btn").addEventListener("click", () => {
      state.tutorialDone = true;
      renderAll();
    });

    document.getElementById("btn-close-summary").addEventListener("click", () => {
      if (state.lastDaySummary) state.lastDaySummary.dismissed = true;
      renderAll();
    });

    document.getElementById("btn-new-game").addEventListener("click", () => {
      if (!confirm("確定要開新局嗎？目前進度將被覆蓋。")) return;
      state = E.createInitialState(state.guildName, true);
      activeTab = "counter";
      selectedQuestId = null;
      renderAll();
    });

    document.getElementById("btn-restart-from-end").addEventListener("click", () => {
      state = E.createInitialState(state.guildName, false);
      activeTab = "counter";
      selectedQuestId = null;
      renderAll();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saved = E.loadGame();
    if (saved) {
      state = saved;
    } else {
      state = E.createInitialState(CFG.global.defaultGuildName, true);
    }
    bindGlobalEvents();
    renderAll();
  });
})();
