// ===== Blackjack =====
// You play against the dealer bot: pick a bet, Deal, then Hit / Stand / Double / Split.
// Six-deck shoe, dealer stands on soft 17, blackjack pays 3:2, split up to 4 hands, split aces get one card.
// "Auto" lets the strategy bot play your hands for you. The bank, record and history are saved in this
// browser (localStorage), so progress carries over between visits.
// Mount: Blackjack.mount(element).
window.Blackjack = (function () {
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const DECKS = 6, START = 1000, CHIPS = [10, 25, 50, 100], KEY = 'training-log-blackjack';
  const val = c => (c.r === 'A' ? 11 : 'JQK'.includes(c.r) || c.r === '10' ? 10 : +c.r);
  function total(cards) {
    let t = 0, aces = 0;
    cards.forEach(c => { t += val(c); if (c.r === 'A') aces++; });
    while (t > 21 && aces) { t -= 10; aces--; }
    return { t, soft: aces > 0 };
  }
  const isBJ = cards => cards.length === 2 && total(cards).t === 21;

  // Basic strategy, dealer stands on soft 17. Returns 'H', 'S', 'D' or 'P'.
  function strategy(cards, up, canDouble, canSplit) {
    const d = val(up);
    if (canSplit && cards.length === 2 && val(cards[0]) === val(cards[1])) {
      const p = val(cards[0]);
      if (p === 11 || p === 8) return 'P';
      if ((p === 9 && ![7, 10, 11].includes(d)) || ((p === 2 || p === 3 || p === 7) && d <= 7) ||
        (p === 6 && d <= 6) || (p === 4 && (d === 5 || d === 6))) return 'P';
    }
    const { t, soft } = total(cards);
    if (soft) {
      if (t >= 19) return t === 19 && d === 6 && canDouble ? 'D' : 'S';
      if (t === 18) return d >= 3 && d <= 6 && canDouble ? 'D' : d <= 8 ? 'S' : 'H';
      if (t === 17) return d >= 3 && d <= 6 && canDouble ? 'D' : 'H';
      if (t >= 15) return d >= 4 && d <= 6 && canDouble ? 'D' : 'H';
      return d >= 5 && d <= 6 && canDouble ? 'D' : 'H';
    }
    if (t >= 17) return 'S';
    if (t >= 13) return d <= 6 ? 'S' : 'H';
    if (t === 12) return d >= 4 && d <= 6 ? 'S' : 'H';
    if (t === 11) return canDouble ? 'D' : 'H';
    if (t === 10) return d <= 9 && canDouble ? 'D' : 'H';
    if (t === 9) return d >= 3 && d <= 6 && canDouble ? 'D' : 'H';
    return 'H';
  }
  const WORD = { H: 'Hit', S: 'Stand', D: 'Double', P: 'Split' };

  // ---------- saved bank ----------
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && typeof s.bank === 'number') return s;
    } catch (e) { /* private mode or bad data: start fresh */ }
    return { bank: START, hands: 0, w: 0, l: 0, p: 0, bj: 0, peak: START, best: 0, rebuys: 0, hist: [START], bet: 25 };
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

  function mount(root) {
    const S = load();
    root.innerHTML = `
      <div class="bj-table">
        <div class="bj-row"><span class="bj-who">Dealer</span><div class="bj-cards" data-h="dealer"></div><span class="bj-total" data-t="dealer"></span></div>
        <div class="bj-msg">Place a bet and deal</div>
        <div class="bj-player"></div>
      </div>
      <div class="bj-actions">
        <div class="bj-bet">${CHIPS.map(c => `<button class="chip" data-chip="${c}">$${c}</button>`).join('')}</div>
        <button class="bj-btn primary" data-a="deal">Deal</button>
        <button class="bj-btn" data-a="H">Hit</button>
        <button class="bj-btn" data-a="S">Stand</button>
        <button class="bj-btn" data-a="D">Double</button>
        <button class="bj-btn" data-a="P">Split</button>
        <label class="bj-auto"><input type="checkbox"> Auto</label>
      </div>
      <div class="bj-bankbar">
        <div class="bj-bal"><span>Bank</span><b></b></div>
        <svg class="bj-spark" viewBox="0 0 160 36" preserveAspectRatio="none"><path/></svg>
        <div class="bj-stats"></div>
        <button class="bj-link" data-a="reset">Reset</button>
      </div>`;
    const $ = s => root.querySelector(s);
    const dealerBox = $('[data-h="dealer"]'), dealerTotal = $('[data-t="dealer"]'), playerBox = $('.bj-player');
    const msg = $('.bj-msg'), autoBox = $('.bj-auto input');
    let shoe = [], dealer = [], hole = null, hands = [], cur = 0, phase = 'bet', auto = false, busy = false;

    const wait = ms => new Promise(res => setTimeout(res, ms));
    function shuffle() {
      shoe = [];
      for (let d = 0; d < DECKS; d++) SUITS.forEach(s => RANKS.forEach(r => shoe.push({ r, s })));
      for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
    }
    const draw = () => shoe.pop();
    function cardEl(c, down) {
      const e = document.createElement('span');
      e.className = 'bj-card' + (down ? ' down' : '') + (c.s === '♥' || c.s === '♦' ? ' red' : '');
      e.innerHTML = down ? '' : `<b>${c.r}</b><i>${c.s}</i>`;
      return e;
    }

    // ---------- bank display ----------
    function showBank() {
      $('.bj-bal b').textContent = '$' + S.bank.toLocaleString();
      $('.bj-bal b').className = S.bank >= START ? 'up' : 'down';
      const net = S.bank - START * (1 + S.rebuys);
      $('.bj-stats').innerHTML = `${S.hands} hand${S.hands === 1 ? "" : "s"} · ${S.w}W ${S.l}L ${S.p}P<br>Peak $${S.peak.toLocaleString()} · Best hand +$${S.best}` +
        ` · Net ${net >= 0 ? '+' : '−'}$${Math.abs(net).toLocaleString()}${S.rebuys ? ` · ${S.rebuys} rebuy${S.rebuys > 1 ? 's' : ''}` : ''}`;
      const h = S.hist.slice(-60), lo = Math.min(...h), hi = Math.max(...h), span = Math.max(hi - lo, 1);
      $('.bj-spark path').setAttribute('d', h.map((v, i) =>
        `${i ? 'L' : 'M'}${(i / Math.max(h.length - 1, 1) * 160).toFixed(1)},${(34 - (v - lo) / span * 32).toFixed(1)}`).join(''));
      root.querySelectorAll('.chip').forEach(b => {
        b.classList.toggle('on', +b.dataset.chip === S.bet);
        b.disabled = phase !== 'bet' || +b.dataset.chip > S.bank;
      });
    }
    function buttons() {
      const h = hands[cur];
      const can = {
        deal: phase === 'bet' && !busy,
        H: phase === 'play' && !busy,
        S: phase === 'play' && !busy,
        D: phase === 'play' && !busy && h && h.cards.length === 2 && S.bank >= h.bet,
        P: phase === 'play' && !busy && h && h.cards.length === 2 && val(h.cards[0]) === val(h.cards[1]) && hands.length < 4 && S.bank >= h.bet,
      };
      root.querySelectorAll('.bj-btn').forEach(b => { b.disabled = !can[b.dataset.a]; });
      root.querySelectorAll('.bj-btn').forEach(b => b.classList.remove('hint'));
      if (phase === 'play' && h && !auto) {
        const s = strategy(h.cards, dealer[0], can.D, can.P);
        const hb = root.querySelector(`.bj-btn[data-a="${s}"]`);
        if (hb && !hb.disabled) hb.classList.add('hint');   // a soft glow on the bot's pick
      }
      showBank();
    }
    function drawHands() {
      playerBox.innerHTML = '';
      hands.forEach((h, i) => {
        const row = document.createElement('div');
        row.className = 'bj-hand' + (phase === 'play' && i === cur ? ' active' : '') + (h.result ? ' ' + h.result : '');
        row.innerHTML = `<span class="bj-who">${hands.length > 1 ? 'Hand ' + (i + 1) : 'You'}<small>$${h.bet}</small></span><div class="bj-cards"></div><span class="bj-total">${total(h.cards).t}</span>`;
        h.cards.forEach((c, k) => {
          const e = cardEl(c);
          if (k < h.shown) e.style.animation = 'none';
          row.querySelector('.bj-cards').appendChild(e);
        });
        h.shown = h.cards.length;
        playerBox.appendChild(row);
      });
    }

    // ---------- a hand ----------
    async function deal() {
      if (phase !== 'bet' || busy) return;
      if (S.bank < S.bet) { msg.textContent = 'Not enough in the bank for that bet'; return; }
      busy = true;
      if (shoe.length < 52 * DECKS * 0.25) { shuffle(); msg.textContent = 'Shuffling the shoe'; await wait(600); }
      S.bank -= S.bet;
      hands = [{ cards: [], bet: S.bet, shown: 0 }];
      cur = 0; dealer = []; dealerBox.innerHTML = ''; dealerTotal.textContent = ''; msg.textContent = '';
      phase = 'deal'; buttons();
      hands[0].cards.push(draw()); drawHands(); await wait(300);
      dealer.push(draw()); dealerBox.appendChild(cardEl(dealer[0])); dealerTotal.textContent = total(dealer).t; await wait(300);
      hands[0].cards.push(draw()); drawHands(); await wait(300);
      dealer.push(draw()); hole = cardEl(dealer[1], true); dealerBox.appendChild(hole); await wait(350);
      busy = false;
      if (isBJ(dealer) || isBJ(hands[0].cards)) { await finish(true); return; }
      phase = 'play';
      msg.textContent = 'Your move';
      drawHands(); buttons();
      if (auto) botMove();
    }
    async function act(a) {
      if (phase !== 'play' || busy) return;
      const h = hands[cur];
      if (a === 'D' && !(h.cards.length === 2 && S.bank >= h.bet)) return;
      if (a === 'P' && !(h.cards.length === 2 && val(h.cards[0]) === val(h.cards[1]) && hands.length < 4 && S.bank >= h.bet)) return;
      busy = true; buttons();
      if (a === 'H') { h.cards.push(draw()); drawHands(); await wait(260); }
      if (a === 'D') { S.bank -= h.bet; h.bet *= 2; h.cards.push(draw()); drawHands(); await wait(300); h.done = true; }
      if (a === 'S') h.done = true;
      if (a === 'P') {
        S.bank -= h.bet;
        const aces = h.cards[0].r === 'A';
        const nh = { cards: [h.cards.pop()], bet: h.bet, shown: 0, aces };
        h.aces = aces; h.shown = 0;
        hands.splice(cur + 1, 0, nh);
        h.cards.push(draw()); drawHands(); await wait(300);
        if (aces) h.done = true;   // split aces get one card each
      }
      if (total(h.cards).t >= 21) h.done = true;
      if (h.done) {
        if (total(h.cards).t > 21) { h.result = 'bust'; msg.textContent = 'Bust'; }
        cur++;
        while (cur < hands.length) {   // a split hand waiting for its second card
          const n = hands[cur];
          if (n.cards.length === 1) { n.cards.push(draw()); drawHands(); await wait(300); }
          if (n.aces || total(n.cards).t >= 21) { n.done = true; cur++; continue; }
          break;
        }
      }
      busy = false;
      drawHands();
      if (cur >= hands.length) { await finish(false); return; }
      buttons();
      if (auto) botMove();
    }
    async function botMove() {
      await wait(650);
      if (!auto || phase !== 'play' || busy) return;
      const h = hands[cur];
      const a = strategy(h.cards, dealer[0], h.cards.length === 2 && S.bank >= h.bet,
        h.cards.length === 2 && hands.length < 4 && S.bank >= h.bet);
      msg.textContent = `Bot: ${WORD[a].toLowerCase()} on ${total(h.cards).soft ? 'soft ' : ''}${total(h.cards).t}`;
      act(a);
    }
    async function finish(natural) {
      phase = 'dealer'; busy = true; buttons();
      hole.replaceWith(cardEl(dealer[1])); dealerTotal.textContent = total(dealer).t;
      await wait(450);
      const live = hands.some(h => total(h.cards).t <= 21);
      if (!natural && live) {
        while (total(dealer).t < 17) {
          msg.textContent = 'Dealer draws';
          const c = draw(); dealer.push(c); dealerBox.appendChild(cardEl(c)); dealerTotal.textContent = total(dealer).t;
          await wait(500);
        }
      }
      const dt = total(dealer).t, dBJ = isBJ(dealer);
      let net = 0;
      hands.forEach(h => {
        const pt = total(h.cards).t, pBJ = natural && hands.length === 1 && isBJ(h.cards);
        let back;   // money returned to the bank, stake included
        if (pBJ && dBJ) { back = h.bet; h.result = 'push'; }
        else if (pBJ) { back = h.bet * 2.5; h.result = 'win'; S.bj++; }
        else if (dBJ) { back = 0; h.result = 'lose'; }
        else if (pt > 21) { back = 0; h.result = 'lose'; }
        else if (dt > 21 || pt > dt) { back = h.bet * 2; h.result = 'win'; }
        else if (pt < dt) { back = 0; h.result = 'lose'; }
        else { back = h.bet; h.result = 'push'; }
        S.bank += back;
        net += back - h.bet;
        S.hands++;
        S[h.result === 'win' ? 'w' : h.result === 'lose' ? 'l' : 'p']++;
      });
      S.peak = Math.max(S.peak, S.bank);
      S.best = Math.max(S.best, net);
      S.hist.push(S.bank);
      if (S.hist.length > 200) S.hist = S.hist.slice(-200);
      msg.textContent = (dBJ ? 'Dealer blackjack · ' : dt > 21 ? 'Dealer busts · ' : '') +
        (natural && isBJ(hands[0].cards) && !dBJ ? 'Blackjack! ' : '') +
        (net > 0 ? `You win +$${net}` : net < 0 ? `You lose −$${-net}` : 'Push');
      if (S.bank < CHIPS[0]) {
        msg.textContent += ' · Bank empty: rebuy $1,000';
        S.bank += START; S.rebuys++; S.hist.push(S.bank);
      }
      if (S.bet > S.bank) S.bet = [...CHIPS].reverse().find(c => c <= S.bank) || CHIPS[0];
      save(S);
      phase = 'bet'; busy = false;
      drawHands(); buttons();
      if (auto) { await wait(1400); if (auto && phase === 'bet') deal(); }
    }

    // ---------- controls ----------
    root.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.chip) { S.bet = +b.dataset.chip; save(S); showBank(); return; }
      const a = b.dataset.a;
      if (a === 'deal') deal();
      else if (a === 'reset') {
        if (phase !== 'bet') return;
        Object.assign(S, { bank: START, hands: 0, w: 0, l: 0, p: 0, bj: 0, peak: START, best: 0, rebuys: 0, hist: [START] });
        save(S); msg.textContent = 'Bank reset to $1,000'; showBank();
      } else act(a);
    });
    autoBox.addEventListener('change', () => {
      auto = autoBox.checked;
      buttons();
      if (auto) { if (phase === 'bet') deal(); else if (phase === 'play') botMove(); }
    });
    // keys when the pointer is over the table: Space or D deals; then H hit, S stand, D double, P split
    root.addEventListener('mouseenter', () => { root.dataset.hot = '1'; });
    root.addEventListener('mouseleave', () => { delete root.dataset.hot; });
    addEventListener('keydown', e => {
      if (!root.dataset.hot || e.metaKey || e.ctrlKey) return;
      const k = e.key.toUpperCase();
      if (phase === 'bet' && (k === 'D' || k === ' ' || k === 'ENTER')) { e.preventDefault(); deal(); }
      else if (k.length === 1 && 'HSDP'.includes(k)) { e.preventDefault(); act(k); }
    });

    shuffle();
    buttons();
  }
  return { mount, strategy, total };
})();
