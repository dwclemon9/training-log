// ===== Auto blackjack =====
// A bot plays blackjack by itself in its tile: six-deck shoe, dealer stands on soft 17, blackjack pays 3:2,
// flat $25 bets, and the bot follows basic strategy (hit, stand, double, split).
// Mount: Blackjack.mount(element). Pause and speed buttons are in the tile.
window.Blackjack = (function () {
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const BET = 25, DECKS = 6;
  const val = c => (c.r === 'A' ? 11 : 'JQK'.includes(c.r) || c.r === '10' ? 10 : +c.r);
  function total(cards) {
    let t = 0, aces = 0;
    cards.forEach(c => { t += val(c); if (c.r === 'A') aces++; });
    while (t > 21 && aces) { t -= 10; aces--; }
    return { t, soft: aces > 0 };
  }
  const isBJ = cards => cards.length === 2 && total(cards).t === 21;

  // Basic strategy, dealer stands on soft 17. Returns 'H', 'S', 'D' or 'P' (split).
  function strategy(cards, up, canDouble, canSplit) {
    const d = val(up) === 11 ? 11 : val(up);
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
  const WORD = { H: 'hits', S: 'stands', D: 'doubles', P: 'splits' };

  function mount(root) {
    root.innerHTML = `
      <div class="bj-table">
        <div class="bj-row"><span class="bj-who">Dealer</span><div class="bj-cards" data-h="dealer"></div><span class="bj-total" data-t="dealer"></span></div>
        <div class="bj-msg"></div>
        <div class="bj-row bj-player"></div>
      </div>
      <div class="bj-foot">
        <span class="bj-bank"></span>
        <span class="bj-rec"></span>
        <span class="bj-ctrl"><button data-a="pause">Pause</button><button data-a="speed">1×</button></span>
      </div>`;
    const $ = s => root.querySelector(s);
    const dealerBox = $('[data-h="dealer"]'), dealerTotal = $('[data-t="dealer"]'), playerRow = $('.bj-player');
    const msg = $('.bj-msg'), bankEl = $('.bj-bank'), recEl = $('.bj-rec');
    let shoe = [], bank = 1000, rec = { w: 0, l: 0, p: 0 }, paused = false, speed = 1, hands = 0;

    function shuffle() {
      shoe = [];
      for (let d = 0; d < DECKS; d++) SUITS.forEach(s => RANKS.forEach(r => shoe.push({ r, s })));
      for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
      msg.textContent = 'Shuffling the shoe';
    }
    const draw = () => shoe.pop();
    const wait = ms => new Promise(res => {
      const tick = () => (paused || document.hidden ? setTimeout(tick, 200) : setTimeout(res, ms / speed));
      tick();
    });
    function cardEl(c, hidden) {
      const e = document.createElement('span');
      e.className = 'bj-card' + (hidden ? ' down' : '') + (c.s === '♥' || c.s === '♦' ? ' red' : '');
      e.innerHTML = hidden ? '' : `<b>${c.r}</b><i>${c.s}</i>`;
      return e;
    }
    function showStats() {
      bankEl.textContent = `Bank $${bank.toLocaleString()}`;
      bankEl.classList.toggle('down', bank < 1000);
      recEl.textContent = `${hands} hands · ${rec.w}W ${rec.l}L ${rec.p}P`;
    }

    async function play() {
      if (shoe.length < 52 * DECKS * 0.25) { shuffle(); await wait(900); }
      dealerBox.innerHTML = ''; dealerTotal.textContent = ''; playerRow.innerHTML = ''; msg.textContent = '';
      const dealer = [];
      const hand = { cards: [], bet: BET, el: null, done: false };
      const hs = [hand];
      function handEl(h) {
        const row = document.createElement('div');
        row.className = 'bj-hand';
        row.innerHTML = `<span class="bj-who">Bot</span><div class="bj-cards"></div><span class="bj-total"></span>`;
        playerRow.appendChild(row);
        h.el = row;
      }
      const putP = (h, c) => { h.cards.push(c); h.el.querySelector('.bj-cards').appendChild(cardEl(c)); h.el.querySelector('.bj-total').textContent = total(h.cards).t; };
      handEl(hand);
      // deal
      putP(hand, draw()); await wait(380);
      dealer.push(draw()); dealerBox.appendChild(cardEl(dealer[0])); dealerTotal.textContent = total(dealer).t; await wait(380);
      putP(hand, draw()); await wait(380);
      dealer.push(draw()); const hole = cardEl(dealer[1], true); dealerBox.appendChild(hole); await wait(500);

      const reveal = () => { hole.replaceWith(cardEl(dealer[1])); dealerTotal.textContent = total(dealer).t; };
      if (isBJ(dealer) || isBJ(hand.cards)) {
        reveal(); await wait(500);
        if (isBJ(dealer) && isBJ(hand.cards)) { msg.textContent = 'Both blackjack · push'; rec.p++; }
        else if (isBJ(hand.cards)) { msg.textContent = 'Blackjack! +$' + BET * 1.5; bank += BET * 1.5; rec.w++; }
        else { msg.textContent = 'Dealer blackjack'; bank -= BET; rec.l++; }
        hands++; showStats(); await wait(1600); return;
      }

      // bot plays each hand
      for (let i = 0; i < hs.length; i++) {
        const h = hs[i];
        h.el.classList.add('active');
        if (h.cards.length === 1) { putP(h, draw()); await wait(400); }
        while (true) {
          const { t } = total(h.cards);
          if (t >= 21) break;
          const splitAces = h.fromAces;
          if (splitAces) break;   // split aces get one card each
          const a = strategy(h.cards, dealer[0], h.cards.length === 2, h.cards.length === 2 && hs.length < 4);
          msg.textContent = `Bot ${WORD[a]} on ${total(h.cards).soft ? 'soft ' : ''}${t} vs ${dealer[0].r}`;
          await wait(650);
          if (a === 'S') break;
          if (a === 'D') { h.bet *= 2; putP(h, draw()); await wait(450); break; }
          if (a === 'P') {
            const c2 = h.cards.pop();
            h.el.querySelector('.bj-cards').lastChild.remove();
            const nh = { cards: [c2], bet: BET, fromAces: c2.r === 'A' };
            h.fromAces = c2.r === 'A';
            handEl(nh);
            nh.el.querySelector('.bj-cards').appendChild(cardEl(c2));
            hs.splice(i + 1, 0, nh);
            putP(h, draw()); await wait(450);
            continue;
          }
          putP(h, draw()); await wait(450);
        }
        if (total(h.cards).t > 21) { h.el.classList.add('bust'); msg.textContent = 'Bot busts'; await wait(500); }
        h.el.classList.remove('active');
      }

      // dealer
      reveal(); await wait(600);
      const live = hs.some(h => total(h.cards).t <= 21);
      while (live && total(dealer).t < 17) {
        msg.textContent = 'Dealer draws';
        const c = draw(); dealer.push(c); dealerBox.appendChild(cardEl(c)); dealerTotal.textContent = total(dealer).t;
        await wait(550);
      }
      const dt = total(dealer).t;
      const out = hs.map(h => {
        const pt = total(h.cards).t;
        let r;
        if (pt > 21) r = -h.bet;
        else if (dt > 21 || pt > dt) r = h.bet;
        else if (pt < dt) r = -h.bet;
        else r = 0;
        bank += r; hands++;
        if (r > 0) rec.w++; else if (r < 0) rec.l++; else rec.p++;
        h.el.classList.add(r > 0 ? 'win' : r < 0 ? 'lose' : 'push');
        return r;
      });
      const net = out.reduce((a, b) => a + b, 0);
      msg.textContent = (dt > 21 ? 'Dealer busts · ' : '') + (net > 0 ? `Bot wins +$${net}` : net < 0 ? `Bot loses −$${-net}` : 'Push');
      showStats();
      await wait(1700);
    }

    root.querySelector('.bj-ctrl').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.a === 'pause') { paused = !paused; b.textContent = paused ? 'Play' : 'Pause'; }
      else { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; b.textContent = speed + '×'; }
    });

    shuffle(); showStats();
    (async function loop() { await wait(800); for (;;) { try { await play(); } catch (err) { console.error(err); await wait(2000); } } })();
  }
  return { mount, strategy, total };
})();
